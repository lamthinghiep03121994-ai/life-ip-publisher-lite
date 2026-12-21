#!/usr/bin/env bash
# 一键安装本地语音转文字环境（适配 Apple Silicon M 系列芯片，无需 Homebrew）
# 用法：bash scripts/setup-asr.sh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENV_DIR="$ROOT_DIR/.venv"

echo "👉 生活化IP本地极速转文字环境安装"
echo "   工作台目录：$ROOT_DIR"

if ! command -v python3 >/dev/null 2>&1; then
  echo "❌ 未找到 python3，请先安装 Python 3.10+"
  exit 1
fi

ARCH="$(uname -m)"
if [[ "$ARCH" != "arm64" ]]; then
  echo "⚠️ 当前芯片架构为 $ARCH（非 Apple Silicon），mlx-whisper 仅支持 Apple M 系列芯片。"
  echo "   若为 Intel Mac / Linux，可改为安装 faster-whisper。"
  exit 1
fi

if [[ ! -d "$VENV_DIR" ]]; then
  echo "📦 创建独立 Python 虚拟环境：$VENV_DIR"
  python3 -m venv "$VENV_DIR"
fi

echo "📦 安装 mlx-whisper 与内置 ffmpeg..."
"$VENV_DIR/bin/pip" install --upgrade pip >/dev/null
"$VENV_DIR/bin/pip" install mlx-whisper imageio-ffmpeg

# 把 imageio-ffmpeg 自带的独立 ffmpeg 软链到 .venv/bin/ffmpeg，无需系统安装 Homebrew/ffmpeg
FFMPEG_BIN="$("$VENV_DIR/bin/python" -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())")"
if [[ -n "$FFMPEG_BIN" && -x "$FFMPEG_BIN" ]]; then
  ln -sf "$FFMPEG_BIN" "$VENV_DIR/bin/ffmpeg"
  echo "✅ 已配置内置 ffmpeg：$VENV_DIR/bin/ffmpeg"
fi

echo "✅ 本地转文字环境安装完成！"
echo "   测试命令：node scripts/preprocess.mjs <视频文件或目录>"
