import fs from 'node:fs';
import { CFG } from './feishu.mjs';
import { db } from './db.mjs';
import { accountTargets } from './account-targets.mjs';
import { syncAccountTraffic } from './account-traffic.mjs';
import { collectDouyinVideos } from './account-douyin.mjs';
import { collectXhsVideos } from './account-xhs.mjs';
import * as drv from './driver.mjs';

const collectors = { douyin: collectDouyinVideos, xhs: collectXhsVideos };
export const currentAccountTargets = () => accountTargets(JSON.parse(fs.readFileSync(CFG, 'utf8')));


export async function collectTraffic(skip = []) {
  const targets = currentAccountTargets().filter(t => !skip.includes(t.id));
  if (!targets.length) return [];
  const results = await syncAccountTraffic({ db, targets, currentTargets: currentAccountTargets,
    read: target => drv.withTrafficBrowser(target, collectors[target.platform]) });
  return results.map(r => ({ ...r, name: targets.find(t => t.id === r.id).name }));
}
