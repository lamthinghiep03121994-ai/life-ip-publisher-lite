import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { normalizeSchedules, notifyScheduleChange } from './schedules.mjs';
import { config, CFG } from './feishu.mjs';
// ---------- 飞书 ----------
export function applyFeishuPatch(config, { webhook = '', login = false } = {}) {
  const hook = String(webhook || '').trim();
  // 飞书验证码登录靠 webhook 发码：没有 webhook 还开着登录，远程就再也登不进来
  if (login && !hook) throw new Error('开启飞书验证码登录前先填 webhook');
  config.feishuWebhook = hook;
  if (login) config.web = { ...(config.web || {}), login: 'feishu' };
  else if (config.web) delete config.web.login;
  return { webhook: config.feishuWebhook, login: !!(config.web && config.web.login === 'feishu') };
}

// 写回 config.json；失败抛错（调用方负责回滚内存）
export function saveConfig(config) {
  fs.copyFileSync(CFG, CFG + '.bak');
  fs.writeFileSync(CFG, JSON.stringify(config, null, 2) + '\n');
}

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function updateSettings(change, backup = false) {
  // 在写入前读取磁盘，保留所有其他设置；同步写入和换名避免同一进程
  // 的并发请求交错，也避免写入失败留下半个 JSON。
  const cfgPath = fs.realpathSync(CFG);
  const disk = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const patch = change(disk);
  const updated = { ...disk, ...patch };
  const tmpDir = fs.mkdtempSync(path.join(path.dirname(cfgPath), '.maitian-settings-'));
  const tmpFile = path.join(tmpDir, 'config.json');
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(updated, null, 2) + '\n', { mode: fs.statSync(cfgPath).mode & 0o777 });
    if (backup) fs.copyFileSync(cfgPath, cfgPath + '.bak');
    fs.renameSync(tmpFile, cfgPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  Object.assign(config, patch);
  return updated;
}

export function saveSchedules(body) {
  if (!isObject(body?.schedules)) throw Object.assign(new Error('请填写自动调度时间'), { status: 400 });
  let next;
  try { next = normalizeSchedules(body.schedules); }
  catch (err) { throw Object.assign(err, { status: 400 }); }
  updateSettings(disk => {
    if (body.expectedSchedules !== undefined && !isDeepStrictEqual(normalizeSchedules(disk.schedules), body.expectedSchedules)) {
      throw Object.assign(new Error('调度时间已变化，请取消后重新修改'), { status: 409 });
    }
    return { schedules: next };
  }, true);
  notifyScheduleChange();
  return next;
}
