#!/usr/bin/env node
// 麦田封面风格引擎（双用途）：
//   1. 输出结构化 AI 生图提示词（--prompt-only），保证 A～F 风格高度统一
//   2. 本机网页级 HTML+CSS 无头 Chrome 渲染（零额外依赖、2 秒出高清图），用作极速模式或 AI 限流自动兜底
//
// 用法：
//   node scripts/render-cover.mjs --list-styles
//   node scripts/render-cover.mjs --prompt-only --style A --ratio 3x4 --badge "生活化IP" --top "AI输出全是空话" --bottom "因为少做这一步"
//   node scripts/render-cover.mjs --image frame.jpg --out cover-3x4.jpg --style A --ratio 3x4 --badge "生活化IP" --top "AI输出全是空话" --bottom "因为少做这一步"
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const stylesFile = join(__dir, 'cover-styles.json');
const stylesData = JSON.parse(readFileSync(stylesFile, 'utf8'));

const args = process.argv.slice(2);
const hasFlag = (f) => args.includes(f);
const getOpt = (k, def = '') => {
  const i = args.indexOf(k);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def;
};

if (hasFlag('--list-styles')) {
  console.log('🎨 生活化IP内置封面风格菜单（scripts/cover-styles.json）：\n');
  for (const [id, st] of Object.entries(stylesData.styles)) {
    console.log(`  [${id}] ${st.name}`);
    console.log(`      视觉：${st.tagline}`);
    console.log(`      适用：${st.bestFor}\n`);
  }
  process.exit(0);
}

const styleId = (getOpt('--style', stylesData.defaultStyle || 'A')).toUpperCase();
const style = stylesData.styles[styleId];
if (!style) {
  console.error(`❌ 未知的封面风格 "${styleId}"，可选：${Object.keys(stylesData.styles).join(' / ')}`);
  process.exit(1);
}

const ratio = getOpt('--ratio', '3x4').toLowerCase();
const ratioMap = {
  '3x4': { w: 1080, h: 1440, label: '3:4 竖版' },
  '4x3': { w: 1440, h: 1080, label: '4:3 横版' },
  '16x9': { w: 1920, h: 1080, label: '16:9 横版' },
};
const dim = ratioMap[ratio];
if (!dim) {
  console.error(`❌ 不支持的比例 "${ratio}"，可选：3x4 / 4x3 / 16x9`);
  process.exit(1);
}

const badge = getOpt('--badge', '生活化IP');
const titleTop = getOpt('--top', '');
const titleBottom = getOpt('--bottom', '');
const subtitle = getOpt('--sub', '');
const extraNote = getOpt('--note', '');

if (!titleTop && !titleBottom) {
  console.error('用法：node scripts/render-cover.mjs --image <底图> --out <输出路径> --style A --ratio 3x4 --badge "标签" --top "主标题第一行" --bottom "主标题第二行"');
  console.error('   或：node scripts/render-cover.mjs --prompt-only --style A --ratio 3x4 --badge "标签" --top "..." --bottom "..."');
  process.exit(2);
}

// 模式 1：只生成高质量 AI 生图提示词
if (hasFlag('--prompt-only')) {
  const safeZone = stylesData.safeZones[ratio] || stylesData.safeZones['3x4'];
  const prompt = style.aiPromptTemplate
    .replaceAll('{{aspectRatio}}', dim.label)
    .replaceAll('{{badge}}', badge)
    .replaceAll('{{titleTop}}', titleTop)
    .replaceAll('{{titleBottom}}', titleBottom)
    .replaceAll('{{safeZone}}', safeZone)
    .replaceAll('{{extraNote}}', extraNote ? `\n- 补充要求：${extraNote}` : '');
  console.log(prompt);
  process.exit(0);
}

// 模式 2：本机无头 Chrome HTML+CSS 高清渲染
const imagePath = getOpt('--image', '');
const outPath = getOpt('--out', '');
if (!imagePath || !outPath) {
  console.error('❌ 本机渲染模式需要同时提供 --image <底图路径> 和 --out <输出文件路径>');
  process.exit(2);
}
const absImage = resolve(imagePath);
const absOut = resolve(outPath);
if (!existsSync(absImage)) {
  console.error(`❌ 找不到参考底图：${absImage}`);
  process.exit(1);
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  throw new Error('未找到本地 Chrome 浏览器，请确认已安装 Google Chrome 或设置 CHROME_PATH');
}

function escapeHtml(s) {
  return String(s || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function calcFontSize(line, isWide) {
  const len = [...line].length;
  if (isWide) {
    if (len <= 6) return 108;
    if (len <= 8) return 94;
    if (len <= 10) return 80;
    return 68;
  }
  if (len <= 6) return 112;
  if (len <= 8) return 96;
  if (len <= 10) return 82;
  return 68;
}

const r = style.render;
const isWide = dim.w > dim.h;
const imgMime = extname(absImage).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
const imgDataUrl = `data:${imgMime};base64,${readFileSync(absImage).toString('base64')}`;

const topSize = calcFontSize(titleTop, isWide);
const bottomSize = calcFontSize(titleBottom || titleTop, isWide);
const align = isWide ? 'left' : (r.align || 'left');
const gradient = isWide ? r.gradientWide : r.gradient3x4;

// 横版时人物放右侧 52%，文字在左侧 54% 渐变区；竖版时人物全画幅（偏上聚焦面部），文字在下 1/3 安全区
const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${dim.w}px;
    height: ${dim.h}px;
    overflow: hidden;
    background: #0d0d10;
    font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    position: relative;
    width: ${dim.w}px;
    height: ${dim.h}px;
    overflow: hidden;
  }
  .bg-blur {
    position: absolute;
    inset: -30px;
    background: url("${imgDataUrl}") center / cover no-repeat;
    filter: blur(28px) brightness(0.45) saturate(1.1);
    transform: scale(1.08);
    display: ${isWide ? 'block' : 'none'};
  }
  .photo {
    position: absolute;
    ${isWide
      ? 'top: 0; right: 0; width: 58%; height: 100%; object-fit: cover; object-position: center 18%;'
      : 'inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 20%;'}
    filter: ${r.photoFilter || 'none'};
  }
  .overlay {
    position: absolute;
    inset: 0;
    background: ${gradient};
  }
  .badge-wrap {
    position: absolute;
    top: ${isWide ? 64 : 68}px;
    ${align === 'center' ? 'left: 50%; transform: translateX(-50%);' : `left: ${isWide ? 76 : 64}px;`}
    z-index: 5;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 14px 30px;
    border-radius: 999px;
    background: ${r.badgeBg};
    border: 2px solid ${r.badgeBorder};
    color: ${r.badgeColor};
    font-size: ${isWide ? 34 : 34}px;
    font-weight: 700;
    letter-spacing: 0.08em;
    backdrop-filter: blur(12px);
    box-shadow: 0 10px 28px rgba(0,0,0,0.28);
  }
  .badge-dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: ${r.accent};
    box-shadow: 0 0 12px ${r.accent};
  }
  .text-zone {
    position: absolute;
    z-index: 6;
    ${isWide
      ? 'left: 76px; top: 50%; transform: translateY(-42%); width: 54%;'
      : `left: 64px; right: ${align === 'center' ? '64px' : '118px'}; bottom: 185px;`}
    text-align: ${align};
    ${r.cardMode && !isWide ? `
      left: 48px;
      right: 48px;
      bottom: 148px;
      background: ${r.cardBg};
      padding: 46px 48px 44px;
      border-radius: 34px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.28);
    ` : ''}
  }
  .accent-bar {
    display: ${r.accentBar ? 'block' : 'none'};
    width: 84px;
    height: 8px;
    border-radius: 4px;
    background: ${r.accent};
    margin: ${align === 'center' ? '0 auto 28px' : '0 0 28px'};
  }
  .line-top {
    font-size: ${topSize}px;
    font-weight: 900;
    line-height: 1.18;
    letter-spacing: 0.02em;
    color: ${r.topColor};
    ${r.cardMode ? '' : 'text-shadow: 0 8px 26px rgba(0,0,0,0.68), 0 2px 6px rgba(0,0,0,0.85);'}
    ${r.theme === 'high-impact' ? '-webkit-text-stroke: 2px rgba(0,0,0,0.75);' : ''}
    margin-bottom: 18px;
  }
  .line-bottom-wrap {
    display: ${titleBottom ? 'block' : 'none'};
  }
  .line-bottom {
    display: ${r.bottomHighlightBg ? 'inline-block' : 'block'};
    font-size: ${bottomSize}px;
    font-weight: 900;
    line-height: 1.18;
    letter-spacing: 0.02em;
    color: ${r.bottomColor};
    ${r.bottomHighlightBg ? `
      background: ${r.bottomHighlightBg};
      padding: 10px 26px 14px;
      border-radius: 16px;
      box-shadow: 0 12px 30px rgba(0,0,0,0.45);
    ` : (r.cardMode ? '' : 'text-shadow: 0 10px 30px rgba(0,0,0,0.75), 0 2px 8px rgba(0,0,0,0.9);')}
  }
  .subtitle {
    display: ${subtitle ? 'block' : 'none'};
    margin-top: 24px;
    font-size: 36px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: ${r.cardMode ? 'rgba(24,24,27,0.72)' : 'rgba(255,255,255,0.86)'};
    ${r.cardMode ? '' : 'text-shadow: 0 4px 16px rgba(0,0,0,0.75);'}
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="bg-blur"></div>
    <img class="photo" src="${imgDataUrl}" alt="" />
    <div class="overlay"></div>
    ${badge ? `<div class="badge-wrap"><div class="badge"><span class="badge-dot"></span><span>${escapeHtml(badge)}</span></div></div>` : ''}
    <div class="text-zone">
      <div class="accent-bar"></div>
      ${titleTop ? `<div class="line-top">${escapeHtml(titleTop)}</div>` : ''}
      ${titleBottom ? `<div class="line-bottom-wrap"><div class="line-bottom">${escapeHtml(titleBottom)}</div></div>` : ''}
      ${subtitle ? `<div class="subtitle">${escapeHtml(subtitle)}</div>` : ''}
    </div>
  </div>
</body>
</html>`;

mkdirSync(dirname(absOut), { recursive: true });
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const tmpHtml = join(tmpdir(), `maitian-cover-${stamp}.html`);
const tmpPng = join(tmpdir(), `maitian-cover-${stamp}.png`);
writeFileSync(tmpHtml, html, 'utf8');

try {
  const chrome = findChrome();
  execFileSync(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--window-size=${dim.w},${dim.h}`,
    '--force-device-scale-factor=1',
    `--screenshot=${tmpPng}`,
    `file://${tmpHtml}`,
  ], { stdio: 'pipe', timeout: 20000 });

  const ext = extname(absOut).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') {
    execFileSync('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '92', tmpPng, '--out', absOut], { stdio: 'pipe' });
  } else {
    writeFileSync(absOut, readFileSync(tmpPng));
  }
  console.log(`✅ 封面已渲染 [${styleId}·${style.name} / ${dim.w}×${dim.h}] → ${absOut}`);
} finally {
  try { unlinkSync(tmpHtml); } catch {}
  try { unlinkSync(tmpPng); } catch {}
}
