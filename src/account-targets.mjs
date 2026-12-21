import { active, NAMES } from './platforms.mjs';

// 账号作品列表目前只在两个平台可用。视频号在发布工程里逐条统计。
export function accountTargets(cfg) {
  return active(cfg).filter(id => id !== 'channels').map(id => ({
    id, platform:id, name:NAMES[id], chromePort:cfg.chromePort, chromeProfile:cfg.chromeProfile
  }));
}
