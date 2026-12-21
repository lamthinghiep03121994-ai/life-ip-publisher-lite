// 桌面入口。先验证本机服务，复用已启动的进程；日志和快捷方式中不保存口令。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import net from 'node:net';

const {values: flags}=parseArgs({options:{check:{type:'boolean'},'no-browser':{type:'boolean'}}});
const root=fileURLToPath(new URL('../',import.meta.url));
const cfg=path.join(root,'config.json');
if (!fs.existsSync(cfg)) throw new Error('请先运行 node scripts/setup.mjs');
const {web,edition}=JSON.parse(fs.readFileSync(cfg,'utf8'));
if (edition !== 'lite') throw new Error('当前配置不属于精简版，请使用独立目录安装');
if (!web?.key || !Number.isInteger(web.port) || web.port<1 || web.port>65535) throw new Error('请检查 config.json 中的 web 配置。');
const url=new URL('http://127.0.0.1:'+web.port+'/');
const request = (p,headers={}) => fetch(new URL(p,url), {headers,redirect:'manual',signal:AbortSignal.timeout(2500)});
const busy = () => new Promise((resolve,reject) => {
  const s=net.connect({host:'127.0.0.1',port:web.port});
  s.once('connect',()=>{s.destroy();resolve(true)});
  s.once('error',e=>e.code==='ECONNREFUSED'?resolve(false):reject(e));
});
if (!await busy()) {
  if (flags.check) throw new Error('工作台尚未启动。');
  const data=path.join(root,'data');
  fs.mkdirSync(data,{recursive:true,mode:0o700});
  const log=fs.openSync(path.join(data,'daemon.log'),'a',0o600);
  const env={...process.env};
  for (const key of ['MAITIAN_CONFIG','MAITIAN_DB','MAITIAN_TUNNEL','HUB_NO_WEB','HUB_DRIVER']) delete env[key];
  const proc=spawn(process.execPath,['src/hub.mjs','daemon'],{
    cwd:root,env,windowsHide:true,detached:true,stdio:['ignore',log,log]
  });
  fs.closeSync(log);
  proc.unref();
  for (let i=0; i<75 && !await busy(); i++) {
    if (proc.exitCode!==null) break;
    await delay(200);
  }
  if (!await busy()) throw new Error('未能启动工作台，请在本机检查 data/daemon.log。');
}
const page=await request('/');
const loginRedirect=web.login==='feishu' && page.status===302 && page.headers.get('location')==='/login';
if (!loginRedirect && (page.status!==401 || !(await page.text()).includes('三平台精简版'))) {
  throw new Error('该端口上的服务与本机工作台不匹配。请检查端口或现有登录设置。');
}
const res=await request('/api/overview',{cookie:'lifeip_lite_key='+web.key});
const overview=res.status===200 ? await res.json() : null;
if (overview?.edition!=='lite' || !Array.isArray(overview.episodes)) {
  throw new Error('看板验证失败。请检查当前端口是否被另一套工作台占用。');
}
console.log('看板已就绪，端口',web.port);
if (!flags.check && !flags['no-browser']) {
  url.searchParams.set('key',web.key);
  const [exe,...args]=process.platform==='win32'?['rundll32.exe','url.dll,FileProtocolHandler']:
    [process.platform==='darwin'?'open':'xdg-open'];
  const r=spawnSync(exe,[...args,url.href],{stdio:'ignore'});
  if (r.status!==0) throw new Error('浏览器未能打开，请检查默认浏览器。');
}
