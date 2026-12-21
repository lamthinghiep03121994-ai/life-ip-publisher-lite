// 从当前源码目录初始化本机工作台。不会登录、上传、注册系统服务或替换已有设置。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const {values: flags} = parseArgs({options: {
  skills: {type: 'boolean'}, desktop: {type: 'boolean'}, help: {type: 'boolean'}
}});
if (flags.help) {
  console.log('node scripts/setup.mjs [--skills] [--desktop]\n创建本地配置。可选安装 Codex 技能、添加桌面入口。');
  process.exit(0);
}
try { await import('node:sqlite'); }
catch { console.error('请安装带有 node:sqlite 的 Node.js，建议使用 Node.js 24。'); process.exit(1); }
const root = fileURLToPath(new URL('../', import.meta.url));
const home = os.homedir();
const configFile = path.join(root, 'config.json');
const mkdir = dir => fs.mkdirSync(dir, {recursive:true, mode:0o700});
const exists = file => !!fs.lstatSync(file, {throwIfNoEntry:false});
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));

// 为全新安装选取可用端口，避开已有的麦田和本机其他服务。
async function freePort(start) {
  for (let port=start; port<start+100; port++) {
    const ok = await new Promise((resolve,reject) => {
      const server = net.createServer();
      server.once('error', e => ['EADDRINUSE','EACCES'].includes(e.code) ? resolve(false) : reject(e));
      server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
    });
    if (ok) return port;
  }
  throw new Error('找不到可用端口，请检查正在运行的服务。');
}

if (!exists(configFile)) {
  const example = read(path.join(root, 'config.example.json'));
  const batches = [['douyin','xhs'],['channels']];
  const config = {
    name:'生活化IP · 三平台精简版', edition:'lite', driver:'direct', plugin:'store',
    batches, auto:[], manual:batches.flat(), disabled:[], keepAlive:[],
    chromeProfile:path.join(root,'chrome-profile'), chromePort:await freePort(9345),
    rootPath:path.join(home, process.platform==='win32'?'Videos':'Movies','生活化IP三平台发布工程'),
    scheduleOffsets:example.scheduleOffsets, schedules:example.schedules, sampleHours:6,
    brand:{...example.brand, badge:'生活化IP', requiredTag:''},
    web:{port:await freePort(8799), host:'127.0.0.1', key:crypto.randomBytes(24).toString('hex')}
  };
  mkdir(config.rootPath);
  fs.writeFileSync(configFile, JSON.stringify(config,null,2)+'\n', {flag:'wx',mode:0o600});
  console.log('已生成本机配置，默认手动确认发布。项目目录',config.rootPath);
} else {
  console.log('已有 config.json，已保留。');
}
const cfg=read(configFile);
if (cfg.edition !== 'lite') throw new Error('发现其他版本配置，已保留原文件。请将三平台精简版放在独立目录中。');
if (!cfg.web?.key || !Number.isInteger(cfg.web.port)) throw new Error('已有配置缺少 web.key 或 web.port，请在本机检查。');
mkdir(path.join(root,'data'));
console.log('看板端口',cfg.web.port);
if (flags.skills) {
  const base=path.resolve(process.env.CODEX_HOME || path.join(home,'.codex'),'skills');
  mkdir(base);
  for (const name of ['life-ip-lite']) {
    const target=path.join(base,name);
    if (exists(target)) { console.log('保留已有技能',target); continue; }
    const source=path.join(root,'skills',name,'SKILL.md');
    const template=fs.readFileSync(source,'utf8');
    const skill=template.replace(/^(---\r?\n[\s\S]*?\r?\n---\r?\n)/, head =>
      head+'\n> 本机生活化IP项目目录为 '+JSON.stringify(path.resolve(root))+'。先进入该目录再运行命令，保密配置和口令。\n');
    fs.mkdirSync(target,{mode:0o700});
    fs.writeFileSync(path.join(target,'SKILL.md'),skill,{flag:'wx',mode:0o600});
    console.log('已添加技能',name);
  }
}
if (flags.desktop) {
  const name='生活化IP发布工作台（三平台精简版）';
  const opener=path.join(root,'scripts','open.mjs');
  if (process.platform==='darwin') {
    const desktop=path.join(home,'Desktop');
    const file=path.join(desktop,name+'.command');
    const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
    mkdir(desktop);
    if (exists(file)) console.log('保留已有桌面入口',file);
    else {
      fs.writeFileSync(file,'#!/bin/zsh\nexec '+quote(process.execPath)+' '+quote(opener)+'\n',{flag:'wx',mode:0o700});
      console.log('已创建桌面入口',file);
    }
  } else if (process.platform==='win32') {
    const script = [
      "$dest = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) ($env:LIFE_TITLE+'.lnk')",
      "if (Test-Path -LiteralPath $dest) { Write-Output 'Shortcut already exists'; exit 0 }",
      "$link = (New-Object -ComObject WScript.Shell).CreateShortcut($dest)",
      '$link.TargetPath = $env:LIFE_NODE',
      '$link.Arguments = [string][char]34 + $env:LIFE_OPEN + [char]34',
      '$link.WorkingDirectory = $env:LIFE_ROOT',
      '$link.Save()'
    ].join('\n');
    execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],
      {stdio:'inherit',env:{...process.env,LIFE_TITLE:name,LIFE_NODE:process.execPath,LIFE_OPEN:opener,LIFE_ROOT:root}});
  } else console.log('当前系统请使用命令行启动。');
}
console.log('运行 node scripts/open.mjs 启动并打开看板。');
