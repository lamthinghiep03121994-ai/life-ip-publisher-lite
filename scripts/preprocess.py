#!/usr/bin/env python3
"""
生活化IP本地视频批量预处理脚本（Apple Silicon GPU 加速）
功能：
  1. SHA-256 精确查重（默认仅报告，加 --delete-dupes 才删除重复原文件）
  2. 解析视频分辨率、横竖屏方向、时长、体积（不依赖系统安装 ffprobe）
  3. 自动抽取 3 张清晰关键帧（供封面参考与 AI 精绘）
  4. 调用 mlx-whisper 本地离线极速转简体中文口播稿（带章节时间戳 + 纯文本）
  5. 输出轻量化 preprocess-summary.md + preprocess-report.json（AI 只读几 KB 文字稿，彻底告别主对话卡顿）
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

VIDEO_EXTS = {".mp4", ".mov", ".m4v", ".mkv", ".webm"}
DEFAULT_MODEL = "mlx-community/whisper-large-v3-turbo"


def ensure_ffmpeg() -> str:
    """定位可用的 ffmpeg，并将其所在目录加入 PATH 供 mlx_whisper 调用。"""
    venv_ffmpeg = Path(sys.executable).parent / "ffmpeg"
    if venv_ffmpeg.exists() and os.access(venv_ffmpeg, os.X_OK):
        os.environ["PATH"] = f"{venv_ffmpeg.parent}:{os.environ.get('PATH', '')}"
        return str(venv_ffmpeg)

    try:
        import imageio_ffmpeg  # type: ignore

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.exists(exe):
            try:
                venv_ffmpeg.unlink(missing_ok=True)
                venv_ffmpeg.symlink_to(exe)
                os.environ["PATH"] = f"{venv_ffmpeg.parent}:{os.environ.get('PATH', '')}"
                return str(venv_ffmpeg)
            except OSError:
                os.environ["PATH"] = f"{Path(exe).parent}:{os.environ.get('PATH', '')}"
                return exe
    except Exception:
        pass

    sys_ffmpeg = shutil.which("ffmpeg")
    if sys_ffmpeg:
        return sys_ffmpeg

    raise RuntimeError("未找到 ffmpeg，请先运行 bash scripts/setup-asr.sh 安装环境")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def probe_video(ffmpeg_bin: str, video_path: Path) -> dict:
    """通过 ffmpeg -i 解析视频时长、分辨率和旋转信息，不依赖 ffprobe。"""
    proc = subprocess.run(
        [ffmpeg_bin, "-hide_banner", "-i", str(video_path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        errors="replace",
    )
    info = proc.stderr

    duration_sec = 0.0
    m_dur = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", info)
    if m_dur:
        h, m, s = int(m_dur.group(1)), int(m_dur.group(2)), float(m_dur.group(3))
        duration_sec = round(h * 3600 + m * 60 + s, 2)

    width, height = 0, 0
    for line in info.splitlines():
        if "Video:" in line:
            m_res = re.search(r",\s*(\d{2,5})x(\d{2,5})(?:\s|,|\[)", line)
            if m_res:
                width, height = int(m_res.group(1)), int(m_res.group(2))
                break

    # 检测手机竖拍视频的 displaymatrix 旋转元数据（90 / -90 / 270 度需要交换宽高）
    m_rot = re.search(r"rotation of\s+(-?\d+(?:\.\d+)?)\s+degrees", info)
    if not m_rot:
        m_rot = re.search(r"rotate\s*:\s*(-?\d+)", info)
    if m_rot and width and height:
        deg = abs(int(round(float(m_rot.group(1))))) % 360
        if deg in (90, 270):
            width, height = height, width

    orientation = "vertical" if height > width else "horizontal"
    size_mb = round(video_path.stat().st_size / (1024 * 1024), 2)
    return {
        "width": width,
        "height": height,
        "orientation": orientation,
        "durationSec": duration_sec,
        "sizeMB": size_mb,
    }


def extract_keyframes(ffmpeg_bin: str, video_path: Path, duration_sec: float, out_dir: Path) -> list[str]:
    """抽取 3 张清晰关键帧（避开 0 秒黑屏），保存为高质量 JPG。"""
    out_dir.mkdir(parents=True, exist_ok=True)
    if duration_sec <= 0:
        timestamps = [0.5]
    elif duration_sec < 4:
        timestamps = [round(duration_sec * 0.25, 2), round(duration_sec * 0.6, 2)]
    else:
        timestamps = [
            min(1.5, round(duration_sec * 0.1, 2)),
            round(duration_sec * 0.28, 2),
            round(duration_sec * 0.55, 2),
        ]

    saved = []
    for idx, ts in enumerate(timestamps, start=1):
        out_file = out_dir / f"frame-{idx}.jpg"
        cmd = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            f"{ts:.2f}",
            "-i",
            str(video_path),
            "-frames:v",
            "1",
            "-q:v",
            "2",
            str(out_file),
        ]
        subprocess.run(cmd, check=False)
        if out_file.exists() and out_file.stat().st_size > 0:
            saved.append(str(out_file.resolve()))
    return saved


def fmt_ts(sec: float) -> str:
    sec = max(0, int(round(sec)))
    return f"{sec // 60:02d}:{sec % 60:02d}"


def collect_videos(inputs: list[str]) -> list[Path]:
    found: list[Path] = []
    for raw in inputs:
        p = Path(raw).expanduser().resolve()
        if not p.exists():
            raise FileNotFoundError(f"找不到路径：{p}")
        if p.is_file():
            if p.suffix.lower() in VIDEO_EXTS:
                found.append(p)
        elif p.is_dir():
            for child in sorted(p.iterdir(), key=lambda x: x.name):
                if child.is_file() and child.suffix.lower() in VIDEO_EXTS and not child.name.startswith("."):
                    found.append(child)
    return found


def transcribe_video(video_path: Path, model_name: str) -> dict:
    """使用 mlx-whisper 进行简体中文离线转写。"""
    import mlx_whisper  # type: ignore

    t0 = time.time()
    result = mlx_whisper.transcribe(
        str(video_path),
        path_or_hf_repo=model_name,
        language="zh",
        initial_prompt="以下是简体中文短视频口播内容，请准确使用简体中文及标点符号输出。",
        condition_on_previous_text=False,
        verbose=False,
    )
    elapsed = round(time.time() - t0, 2)
    text = (result.get("text") or "").strip()
    segments = []
    for seg in result.get("segments") or []:
        seg_text = (seg.get("text") or "").strip()
        if seg_text:
            segments.append(
                {
                    "start": round(float(seg.get("start", 0.0)), 2),
                    "end": round(float(seg.get("end", 0.0)), 2),
                    "time": fmt_ts(float(seg.get("start", 0.0))),
                    "text": seg_text,
                }
            )
    return {"text": text, "segments": segments, "asrElapsedSec": elapsed}


def render_summary_md(report: dict) -> str:
    lines = [
        f"# 视频批量预处理报告（{report['createdAt']}）",
        "",
        f"- 扫描视频总数：**{report['totalFiles']}** 个",
        f"- 有效去重后：**{len(report['videos'])}** 条（重复 **{len(report['duplicates'])}** 条）",
        f"- 转写模型：`{report['model']}`，总耗时：**{report['totalElapsedSec']} 秒**",
        f"- 报告目录：`{report['outputDir']}`",
        "",
    ]

    if report["duplicates"]:
        lines.append("## ⚠️ 检测到的重复视频")
        lines.append("")
        for d in report["duplicates"]:
            status = "已删除" if d.get("deleted") else "未删除（保留原文件）"
            lines.append(f"- `{d['fileName']}` 与 `{d['duplicateOfName']}` 完全一致（{status}）")
        lines.append("")

    lines.append("## 🎬 有效视频清单与口播稿")
    lines.append("")
    for idx, v in enumerate(report["videos"], start=1):
        orient_cn = "竖屏（仅需 3:4 封面）" if v["orientation"] == "vertical" else "横屏（需 4:3/16:9 封面）"
        lines.append(f"### {idx:02d}. {v['fileName']}")
        lines.append("")
        lines.append(f"- **原始路径**：`{v['path']}`")
        lines.append(
            f"- **参数**：`{v['width']}×{v['height']}` · {orient_cn} · 时长 `{v['durationSec']}s` · 体积 `{v['sizeMB']}MB`"
        )
        if v.get("keyframes"):
            lines.append(f"- **默认参考帧**：`{v['keyframes'][0]}`（共 {len(v['keyframes'])} 张）")
        if v.get("asrElapsedSec") is not None:
            lines.append(f"- **转写耗时**：`{v['asrElapsedSec']}s`")
        lines.append("")
        lines.append("**完整口播稿：**")
        lines.append("")
        lines.append(v.get("transcript") or "（无语音或已跳过转写）")
        lines.append("")
        if v.get("segments"):
            lines.append("<details><summary>时间轴分段</summary>")
            lines.append("")
            for seg in v["segments"]:
                lines.append(f"- `[{seg['time']}]` {seg['text']}")
            lines.append("")
            lines.append("</details>")
            lines.append("")
        lines.append("---")
        lines.append("")

    return "\n".join(lines).strip() + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="生活化IP本地视频批量去重、抽帧与 Apple Silicon 极速转文字")
    parser.add_argument("inputs", nargs="+", help="视频文件或文件夹路径")
    parser.add_argument("--out", help="输出目录（默认写入 data/preprocess/<时间戳>）")
    parser.add_argument("--model", default=os.environ.get("MAITIAN_ASR_MODEL", DEFAULT_MODEL), help="mlx-whisper 模型名或本地路径")
    parser.add_argument("--delete-dupes", action="store_true", help="自动删除 SHA-256 完全重复的冗余视频文件")
    parser.add_argument("--skip-asr", action="store_true", help="仅查重与抽帧，跳过语音转文字")
    args = parser.parse_args()

    t_all = time.time()
    ffmpeg_bin = ensure_ffmpeg()
    files = collect_videos(args.inputs)
    if not files:
        print("❌ 未在指定路径中找到视频文件（支持 mp4/mov/m4v/mkv/webm）", file=sys.stderr)
        return 1

    root_dir = Path(__file__).resolve().parent.parent
    if args.out:
        out_dir = Path(args.out).expanduser().resolve()
    else:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        tag = re.sub(r"[^\w\u4e00-\u9fff-]+", "_", Path(args.inputs[0]).stem)[:24] or "batch"
        out_dir = root_dir / "data" / "preprocess" / f"{stamp}-{tag}"
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"🔍 共发现 {len(files)} 个视频文件，开始 SHA-256 查重与元信息扫描...", flush=True)

    seen_hashes: dict[str, Path] = {}
    unique_files: list[tuple[Path, str]] = []
    duplicates: list[dict] = []

    for f in files:
        digest = sha256_file(f)
        if digest in seen_hashes:
            orig = seen_hashes[digest]
            deleted = False
            if args.delete_dupes:
                f.unlink()
                deleted = True
            duplicates.append(
                {
                    "path": str(f),
                    "fileName": f.name,
                    "duplicateOf": str(orig),
                    "duplicateOfName": orig.name,
                    "sha256": digest,
                    "deleted": deleted,
                }
            )
            print(f"   ⚠️ 发现重复：{f.name} == {orig.name}" + ("（已删除）" if deleted else ""), flush=True)
        else:
            seen_hashes[digest] = f
            unique_files.append((f, digest))

    videos_report: list[dict] = []
    for idx, (vf, digest) in enumerate(unique_files, start=1):
        print(f"🎬 [{idx}/{len(unique_files)}] 处理：{vf.name}", flush=True)
        meta = probe_video(ffmpeg_bin, vf)
        frame_dir = out_dir / "frames" / f"{idx:02d}-{vf.stem[:32]}"
        keyframes = extract_keyframes(ffmpeg_bin, vf, meta["durationSec"], frame_dir)

        asr_data = {"text": "", "segments": [], "asrElapsedSec": None}
        if not args.skip_asr:
            print(f"   🎙️  正在离线转文字（{args.model}）...", flush=True)
            asr_data = transcribe_video(vf, args.model)
            preview = asr_data["text"][:45].replace("\n", " ")
            print(f"   ✅ 转写完成（{asr_data['asrElapsedSec']}s）：{preview}...", flush=True)

        videos_report.append(
            {
                "index": idx,
                "path": str(vf),
                "fileName": vf.name,
                "stem": vf.stem,
                "sha256": digest,
                **meta,
                "keyframes": keyframes,
                "bestFrame": keyframes[0] if keyframes else None,
                "transcript": asr_data["text"],
                "segments": asr_data["segments"],
                "asrElapsedSec": asr_data["asrElapsedSec"],
            }
        )

    total_elapsed = round(time.time() - t_all, 2)
    report = {
        "createdAt": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "outputDir": str(out_dir),
        "model": args.model if not args.skip_asr else "skipped",
        "totalFiles": len(files),
        "totalElapsedSec": total_elapsed,
        "duplicates": duplicates,
        "videos": videos_report,
    }

    report_json = out_dir / "preprocess-report.json"
    summary_md = out_dir / "preprocess-summary.md"
    report_json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    summary_md.write_text(render_summary_md(report), encoding="utf-8")

    print("")
    print(f"🎉 预处理完成！共 {len(videos_report)} 条有效视频，总耗时 {total_elapsed}s")
    print(f"📄 口播摘要（给 AI 阅读）：{summary_md}")
    print(f"📦 结构化数据：{report_json}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
