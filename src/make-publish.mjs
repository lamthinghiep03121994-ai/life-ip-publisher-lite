// 根据发布素材.md 生成三平台工程。仅写入启用且有文案的平台。
import { config } from './feishu.mjs';
import { checkIds, checkProject, enabled } from './platforms.mjs';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, basename, dirname, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
import { pluginDir } from './plugin.mjs';
// 字段规则来自麦田发布助手（默认是商店版，跟着插件自动更新）
const { validate } = await import(pathToFileURL(join(pluginDir(), 'lib', 'bundle.js')).href);

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const require_ = opt('--require') || process.env.PUBLISH_REQUIRE_TAG || '';   // 每个平台必带的标签（比如账号名），可不填
const scheduleArg = opt('--schedule');
const offsetArg = opt('--offset');
const [mdPath, dir] = args;
if (!mdPath || !dir) { console.error('用法：node src/make-publish.mjs <发布素材.md> <工程目录> [--require 标签] [--schedule "YYYY-MM-DD HH:mm"] [--offset channels:30]'); process.exit(2); }

// 读取 config.json 中的平台错峰顺延配置（例如 { "channels": 30 }），命令行 --offset 优先级更高
const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const scheduleOffsets = {};
for (const [id, offset] of Object.entries(config.scheduleOffsets || {})) {
  if (Number.isFinite(Number(offset))) scheduleOffsets[id] = Number(offset);
}
if (offsetArg) {
  for (const part of offsetArg.split(',').map(s => s.trim()).filter(Boolean)) {
    const [k, v] = part.split(':');
    checkIds([k.trim()]);
    if (!v?.trim() || !Number.isInteger(Number(v))) throw new Error('错峰分钟数应为整数');
    scheduleOffsets[k.trim()] = Number(v);
  }
}
function shiftBjIso(iso, mins) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || !mins) return iso;
  return new Date(ms + mins * 60000 + 8 * 3600e3).toISOString().slice(0, 19) + '+08:00';
}

const md = readFileSync(mdPath, 'utf8').replace(/\r\n/g, '\n');
const clean = (s) => s.split('\n').map(l => l.replace(/\s+$/, '')).join('\n').trim();

// 按「## 一、xxx」切节，节名去掉序号
const sections = {};
md.split(/\n(?=## )/).forEach(chunk => {
  const m = chunk.match(/^## (?:[一二三四五六七八九十〇]+、)?(.+)\n/);
  if (m) sections[m[1].trim()] = chunk.slice(m[0].length).replace(/\n---\s*$/, '').trim();
});
const sec = (name) => {
  const k = Object.keys(sections).find(x => x.startsWith(name));
  return k ? sections[k] : null;
};
// 取 **标签：** 后到下一个 **xx：** 之前的内容
function field(text, label) {
  const re = new RegExp(`\\*\\*${label}：\\*\\*[^\\n]*\\n([\\s\\S]*?)(?=\\n\\*\\*[^*\\n]+：\\*\\*|$)`);
  const m = text.match(re);
  return m ? clean(m[1]) : null;
}
const hashTags = (line) => (line.match(/#[^\s#]+/g) || []).map(t => t.slice(1));
// 正文最后一行如果全是 #话题，拆出来
function splitTopics(body) {
  const lines = body.split('\n');
  const last = lines[lines.length - 1].trim();
  if (last && last.split(/\s+/).every(w => w.startsWith('#'))) return { body: clean(lines.slice(0, -1).join('\n')), topics: hashTags(last) };
  return { body, topics: [] };
}

const header = (k) => { const m = md.match(new RegExp(`^> ${k}：\\s*(.+?)\\s*$`, 'm')); return m ? m[1] : null; };
const title = (md.match(/^# (.+)$/m) || [])[1] || basename(dir);
const episode = +(header('序号') || 0) || undefined;

let schedule = scheduleArg || header('定时发布');
if (schedule && !/T/.test(schedule)) {
  const mTime = schedule.match(/(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/);
  schedule = mTime ? `${mTime[1]}T${mTime[2]}:00+08:00` : schedule.trim().replace(' ', 'T') + ':00+08:00';
}

// 工程目录里的文件
const files = [];
const walk = (d) => readdirSync(d).forEach(n => { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : files.push(relative(dir, p).split(sep).join('/')); });
walk(dir);
const video = files.includes('成片.mp4') ? '成片.mp4' : null;
const covers = {};
for (const [k, names] of [
  ['3x4', ['cover-3x4.png', 'cover-3x4.jpg', 'cover-3x4.jpeg']],
  ['4x3', ['cover-4x3.png', 'cover-4x3.jpg', 'cover-4x3.jpeg']],
  ['16x9', ['cover-16x9.jpg', 'cover-16x9.png', 'cover-16x9.jpeg']],
]) {
  const hit = names.find(n => files.includes(`封面/${n}`));
  if (hit) covers[k] = `封面/${hit}`;
}
const has = (k) => !!covers[k];
const pick = (...ks) => ks.filter(has);

// 读取成片时长与横竖屏方向：优先 ffprobe，其次 .venv/bin/ffmpeg 或系统 ffmpeg
let durationSec;
let isVertical = false;
if (video) {
  const videoAbs = join(dir, video);
  try {
    const outProbe = execFileSync('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'format=duration:stream=width,height:stream_side_data=rotation',
      '-of', 'json', videoAbs,
    ], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const parsed = JSON.parse(outProbe);
    const dur = Number(parsed?.format?.duration);
    if (Number.isFinite(dur) && dur > 0) durationSec = Math.round(dur);
    const st = parsed?.streams?.[0];
    if (st?.width && st?.height) {
      let w = Number(st.width), h = Number(st.height);
      const rot = Math.abs(Math.round(Number(st.side_data_list?.find(x => x.rotation !== undefined)?.rotation || 0))) % 360;
      if (rot === 90 || rot === 270) [w, h] = [h, w];
      isVertical = h > w;
    }
  } catch {
    // 没装 ffprobe 时回退到内置 .venv/bin/ffmpeg 或 PATH 中的 ffmpeg
    const ffmpegCandidates = [join(rootDir, '.venv', 'bin', 'ffmpeg'), 'ffmpeg'];
    for (const bin of ffmpegCandidates) {
      try {
        let info = '';
        try { execFileSync(bin, ['-hide_banner', '-i', videoAbs], { stdio: ['ignore', 'pipe', 'pipe'] }); }
        catch (e) { info = String(e.stderr || ''); }
        if (!info) continue;
        const mDur = info.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (mDur) durationSec = Math.round(+mDur[1] * 3600 + +mDur[2] * 60 + +mDur[3]);
        const vLine = info.split('\n').find(l => l.includes('Video:')) || '';
        const mRes = vLine.match(/,\s*(\d{2,5})x(\d{2,5})(?:\s|,|\[)/);
        if (mRes) {
          let w = +mRes[1], h = +mRes[2];
          const mRot = info.match(/rotation of\s+(-?\d+(?:\.\d+)?)\s+degrees/i) || info.match(/rotate\s*:\s*(-?\d+)/i);
          if (mRot) {
            const rot = Math.abs(Math.round(Number(mRot[1]))) % 360;
            if (rot === 90 || rot === 270) [w, h] = [h, w];
          }
          isVertical = h > w;
        }
        break;
      } catch { /* 继续尝试下一个候选命令 */ }
    }
  }
}

const platforms = {};
let s;
// 竖屏视频在抖音与视频号只需 3:4 竖版封面（视频号竖屏页不存在 4:3 横版分享卡片，只传 3x4 可兼容免费商店版插件）
if ((s = sec('抖音'))) { const b = splitTopics(field(s, '正文') || ''); platforms.douyin = { covers: isVertical && has('3x4') ? ['3x4'] : pick('4x3', '3x4'), title: field(s, '标题'), body: b.body, topics: b.topics }; }
if ((s = sec('小红书'))) { const b = splitTopics(field(s, '正文') || ''); platforms.xhs = { covers: pick('3x4'), title: field(s, '标题'), body: b.body, topics: b.topics }; }
if ((s = sec('视频号'))) { const b = splitTopics(field(s, '描述') || ''); platforms.channels = { covers: isVertical && has('3x4') ? ['3x4'] : pick('4x3', '3x4'), shortTitle: field(s, '短标题'), body: b.body, topics: b.topics }; }

for (const id of Object.keys(platforms)) if (!enabled(config, id)) delete platforms[id];
checkProject({platforms});
// 为配置了错峰顺延的平台写入专属定时（例如 channels 顺延 30 分钟）
if (schedule) {
  for (const [id, p] of Object.entries(platforms)) {
    const off = Number(scheduleOffsets[id] || 0);
    if (Object.hasOwn(scheduleOffsets, id)) p.schedule = shiftBjIso(schedule, off);
  }
}

const out = {
  version: 1,
  id: basename(dir),
  ...(episode ? { episode } : {}),
  name: title,
  source: mdPath.replace(/^.*?\/doc\//, ''),
  ...(files.includes('发布素材.md') ? { source_backup: '发布素材.md' } : {}),
  video,
  ...(durationSec ? { durationSec } : {}),
  ...(files.includes('字幕.srt') ? { subtitle: '字幕.srt' } : {}),
  requiredTags: require_ ? [require_] : [],
  ...(schedule ? { schedule } : {}),
  covers,
  platforms,
};

// 重新生成时保留手动加的 skip（比如某平台已经发过）
const target = join(dir, 'publish.json');
if (existsSync(target)) {
  const old = checkProject(JSON.parse(readFileSync(target, 'utf8')));
  for (const [k, p] of Object.entries(old.platforms || {})) if (p.skip && out.platforms[k]) out.platforms[k].skip = p.skip;
}
writeFileSync(target, JSON.stringify(out, null, 2) + '\n');

const { errors, warnings } = validate(out, new Set(files));
console.log(`已写入 ${target}`);
const staggerNote = Object.entries(platforms).filter(([, p]) => p.schedule && p.schedule !== schedule).map(([k, p]) => `${k}=${p.schedule.replace('T', ' ').slice(0, 16)}`).join('，');
console.log(`平台：${Object.keys(platforms).join('、')}；画面：${isVertical ? '竖屏' : '横屏'}；封面：${Object.keys(covers).join(' / ')}；定时：${schedule || '无'}${staggerNote ? `（错峰：${staggerNote}）` : ''}`);
warnings.forEach(w => console.log(`⚠️  ${w}`));
errors.forEach(e => console.log(`❌ ${e}`));
console.log(errors.length ? `校验未通过：${errors.length} 个问题` : '✅ 校验通过');
process.exit(errors.length ? 1 : 0);
