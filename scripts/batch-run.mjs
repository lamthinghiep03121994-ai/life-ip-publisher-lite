#!/usr/bin/env node
// 生活化IP三平台批量预填：
//   按顺序连续推送多条发布工程到专用 Chrome 待发布页，严守防重红线：
//   - 跳过所有启用平台已到位的工程（绝不重复上传）
//   - 任一工程出现异常或掉线，立即停下并报错（不盲目继续）
//   - 三个平台始终停在「待你点发布」，绝不代点最终发布按钮
//
// 用法：
//   node scripts/batch-run.mjs <工程目录1> <工程目录2> ...
//   node scripts/batch-run.mjs --date 2026-12-07 [--only douyin,channels] [--dry-run]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkIds, checkProject } from '../src/platforms.mjs';
import { config } from '../src/feishu.mjs';
import { getTasks, LOCKED, NAMES, STATE_CN } from '../src/db.mjs';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const hubEntry = join(rootDir, 'src', 'hub.mjs');

const rawArgs = process.argv.slice(2);
const dryRun = rawArgs.includes('--dry-run');
const takeOpt = (flag) => {
  const i = rawArgs.indexOf(flag);
  if (i < 0) return null;
  if (!rawArgs[i+1]?.trim() || rawArgs[i+1].startsWith('--') || rawArgs.lastIndexOf(flag) !== i) throw new Error('请为参数提供一个明确的值 ' + flag);
  const val = rawArgs[i + 1] || null;
  rawArgs.splice(i, val ? 2 : 1);
  return val;
};
const dateFilter = takeOpt('--date');
const onlyArg = takeOpt('--only');
if (rawArgs.some(a => a.startsWith('--') && a !== '--dry-run')) throw new Error('不支持的参数，请检查命令');
const dirsArg = rawArgs.filter(a => !a.startsWith('--')).map(p => resolve(p));

function discoverByDate(rootPath, ymd) {
  const matched = [];
  const walk = (d, depth = 0) => {
    if (depth > 3 || !existsSync(d)) return;
    const pjPath = join(d, 'publish.json');
    if (existsSync(pjPath)) {
      try {
        const pj = JSON.parse(readFileSync(pjPath, 'utf8'));
        if (pj.schedule && String(pj.schedule).startsWith(ymd)) {
          matched.push({ dir: d, pj });
        }
      } catch { /* 忽略损坏 JSON */ }
      return;
    }
    for (const name of readdirSync(d)) {
      if (name.startsWith('.')) continue;
      const sub = join(d, name);
      try { if (statSync(sub).isDirectory()) walk(sub, depth + 1); } catch {}
    }
  };
  walk(rootPath, 0);
  matched.sort((a, b) => String(a.pj.schedule || '').localeCompare(String(b.pj.schedule || '')));
  return matched;
}

const disabled = new Set(config.disabled || []);
const onlyList = onlyArg ? onlyArg.split(',').map(s => s.trim()) : null;

let queue = [];
if (dirsArg.length) {
  for (const d of dirsArg) {
    const pjPath = join(d, 'publish.json');
    if (!existsSync(pjPath)) {
      console.error(`❌ 工程目录里没有 publish.json：${d}`);
      process.exit(1);
    }
    queue.push({ dir: d, pj: JSON.parse(readFileSync(pjPath, 'utf8')) });
  }
} else if (dateFilter) {
  queue = discoverByDate(config.rootPath, dateFilter);
} else {
  console.error('用法：\n  node scripts/batch-run.mjs <工程目录1> <工程目录2> ...\n  node scripts/batch-run.mjs --date YYYY-MM-DD [--only douyin,channels] [--dry-run]');
  process.exit(2);
}

if (!queue.length) {
  console.log(dateFilter ? `ℹ️ 未在 ${config.rootPath} 中找到 ${dateFilter} 的排期工程。` : 'ℹ️ 待推队列为空。');
  process.exit(0);
}

if (onlyList) checkIds(onlyList);
for (const {pj} of queue) checkProject(pj);
function activePlatforms(pj) {
  return Object.keys(pj.platforms || {}).filter(id => {
    if (disabled.has(id) || pj.platforms[id]?.skip) return false;
    if (onlyList && !onlyList.includes(id)) return false;
    return true;
  });
}

function summarizeStatus(epId, plats) {
  const tasks = Object.fromEntries(getTasks(epId).map(t => [t.platform, t]));
  const pending = [];
  const parts = [];
  for (const id of plats) {
    const t = tasks[id];
    const st = t ? t.state : 'unplanned';
    if (!LOCKED.includes(st)) pending.push(id);
    parts.push(`${NAMES[id] || id}:${STATE_CN[st] || '未开始'}`);
  }
  return { pending, summary: parts.join(' / '), tasks };
}

console.log(`📋 生活化IP批量连推队列（共 ${queue.length} 条${dryRun ? ' · 预览模式' : ''}）：`);
for (let i = 0; i < queue.length; i++) {
  const { pj } = queue[i];
  const plats = activePlatforms(pj);
  const { pending, summary } = summarizeStatus(pj.id, plats);
  const sched = pj.schedule ? pj.schedule.replace('T', ' ').slice(0, 16) : '无定时';
  console.log(`  ${i + 1}. [${sched}] ${pj.id} → ${summary}${pending.length ? `（待推：${pending.join(',')}）` : '（已全部到位，将自动跳过）'}`);
}

if (dryRun) {
  console.log('\n✅ 预览结束（未执行上传）。去掉 --dry-run 即可正式连推。');
  process.exit(0);
}

const results = [];
for (let i = 0; i < queue.length; i++) {
  const { dir, pj } = queue[i];
  const plats = activePlatforms(pj);
  const { pending } = summarizeStatus(pj.id, plats);

  console.log(`\n══════════════════════════════════════════════════`);
  console.log(`🚀 [${i + 1}/${queue.length}] ${pj.id}（${pj.name}）`);

  if (!pending.length) {
    console.log('⏭️  所有启用平台均已到位，自动跳过（严守防重）。');
    results.push({ id: pj.id, outcome: 'skipped', detail: '已全部到位' });
    continue;
  }

  const cmdArgs = [hubEntry, 'run', dir];
  if (onlyList) cmdArgs.push('--only', onlyList.join(','));

  const res = spawnSync(process.execPath, cmdArgs, { stdio: 'inherit', cwd: rootDir });
  const after = summarizeStatus(pj.id, plats);
  const bad = after.pending;

  if (res.status !== 0 || bad.length) {
    const errMsg = bad.length
      ? `${bad.map(id => `${NAMES[id] || id}:${after.tasks[id]?.detail || after.tasks[id]?.state}`).join('；')}`
      : `hub.mjs 退出码 ${res.status}`;
    console.error(`\n🛑 第 ${i + 1} 条「${pj.id}」出现异常：${errMsg}`);
    console.error('   为避免重复上传或窗口混乱，批量队列已安全暂停。处理完毕后再次运行本命令会自动从断点续推。');
    results.push({ id: pj.id, outcome: 'failed', detail: errMsg });
    process.exit(1);
  }

  results.push({ id: pj.id, outcome: 'ok', detail: after.summary });
}

console.log('\n══════════════════════════════════════════════════');
console.log('🎉 批量连推全部完成！汇总如下：');
for (const r of results) {
  const icon = r.outcome === 'ok' ? '✅' : r.outcome === 'skipped' ? '⏭️' : '❌';
  console.log(`  ${icon} ${r.id}：${r.detail}`);
}
console.log('\n👉 请切换到专用 Chrome 浏览器，逐个标签页核对并点击「定时发布 / 发表」。');
