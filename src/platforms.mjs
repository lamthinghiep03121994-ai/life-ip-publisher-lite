// 安装、界面、工程及驱动共享的三平台范围。配置只能从此范围中缩减。
export const NAMES = Object.freeze({ douyin: '抖音', xhs: '小红书', channels: '视频号' });
export const PLATFORMS = Object.freeze(Object.keys(NAMES));
export const LOGIN_PAGES = Object.freeze({
  douyin: 'https://creator.douyin.com/creator-micro/content/upload',
  xhs: 'https://creator.xiaohongshu.com/publish/publish?source=official&target=video',
  channels: 'https://channels.weixin.qq.com/platform/post/create',
});
export const supported = id => typeof id === 'string' && Object.hasOwn(NAMES, id);
export const enabled = (cfg, id) => supported(id) && !cfg.disabled?.includes(id);
export const active = cfg => PLATFORMS.filter(id => enabled(cfg, id));
export function checkIds(ids) {
  if (!Array.isArray(ids) || ids.some(id => !supported(id))) {
    throw new Error('三平台精简版仅支持抖音、小红书和视频号（douyin、xhs、channels）。');
  }
  return ids;
}
export function checkProject(project) {
  const ids = Object.keys(project?.platforms || {});
  if (!ids.length) throw new Error('工程缺少平台，请先准备至少一个平台的文案。');
  checkIds(ids);
  return project;
}
export function batches(cfg) {
  const left = new Set(active(cfg));
  const groups = [];
  for (const row of cfg.batches || []) {
    if (!Array.isArray(row)) continue;
    const group = row.filter(id => left.delete(id));
    if (group.length) groups.push(group);
  }
  if (left.size) groups.push([...left]);
  return groups;
}
