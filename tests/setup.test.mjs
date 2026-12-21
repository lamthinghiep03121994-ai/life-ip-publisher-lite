import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import net from 'node:net';
import {once} from 'node:events';

const source=fileURLToPath(new URL('../',import.meta.url));
function fixture(t) {
  const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'lifeip-')));
  t.after(()=>fs.rmSync(tmp,{force:true,recursive:true}));
  const root=path.join(tmp,"老师's test 项目");
  const home=path.join(tmp,'用户');
  const codexHome=path.join(home,'.codex');
  fs.mkdirSync(path.join(root,'scripts'),{recursive:true});
  for (const f of ['scripts/setup.mjs','config.example.json','skills']) {
    fs.cpSync(path.join(source,f),path.join(root,f),{recursive:true});
  }
  const run=(...args) => {
    const res=spawnSync(process.execPath,['scripts/setup.mjs',...args],{
      cwd:root,encoding:'utf8',env:{...process.env,HOME:home,USERPROFILE:home,CODEX_HOME:codexHome}
    });
    assert.equal(res.status,0,res.stderr);
    return res.stdout+res.stderr;
  };
  return {root,home,codexHome,run,config:path.join(root,'config.json')};
}

test('新装只监听本机，端口避让且默认手动确认，不在输出中显示口令',async t=>{
  const server=net.createServer();
  try {server.listen(8799,'127.0.0.1');await once(server,'listening');}
  catch(e) {if(e.code!=='EADDRINUSE') throw e;}
  t.after(()=>server.close());
  const {run,config,home,root}=fixture(t);
  const out=run();
  const cfg=JSON.parse(fs.readFileSync(config,'utf8'));
  assert.equal(cfg.name,'生活化IP · 三平台精简版');
  assert.equal(cfg.plugin,'store');
  assert.equal(cfg.web.host,'127.0.0.1');
  assert.notEqual(cfg.web.port,8799);
  assert.match(cfg.web.key,/^[a-f0-9]{48}$/);
  assert.ok(!out.includes(cfg.web.key));
  assert.deepEqual(cfg.auto,[]);
  assert.ok(cfg.batches.flat().every(id=>cfg.manual.includes(id)));
  assert.equal(cfg.chromeProfile,path.join(root,'chrome-profile'));
  assert.ok(cfg.rootPath.startsWith(home));
  assert.ok(!cfg.site && !cfg.feishuWebhook);
  if(process.platform!=='win32') assert.equal(fs.statSync(config).mode & 0o777,0o600);
});

test('重复安装保留个人配置、技能和桌面文件，技能指向解压目录',t=>{
  const {root,home,config,codexHome,run}=fixture(t);
  const flags=['--skills'];
  if(process.platform==='darwin') flags.push('--desktop');
  run(...flags);
  const skill=path.join(codexHome,'skills','life-ip-lite','SKILL.md');
  assert.ok(fs.readFileSync(skill,'utf8').includes(JSON.stringify(root)));
  assert.deepEqual(JSON.parse(fs.readFileSync(config,'utf8')).manual, ['douyin', 'xhs', 'channels']);
  const before=fs.readFileSync(config,'utf8');
  fs.writeFileSync(skill,'用户修改');
  if(process.platform==='darwin') {
    const shortcut=path.join(home,'Desktop','生活化IP发布工作台（三平台精简版）.command');
    assert.ok(!fs.readFileSync(shortcut,'utf8').includes(JSON.parse(before).web.key));
    assert.equal(spawnSync('/bin/zsh',['-n',shortcut]).status,0);
    fs.writeFileSync(shortcut,'已有入口');
  }
  run(...flags);
  assert.equal(fs.readFileSync(config,'utf8'),before);
  assert.equal(fs.readFileSync(skill,'utf8'),'用户修改');
  if(process.platform==='darwin') assert.equal(fs.readFileSync(path.join(home,'Desktop','生活化IP发布工作台（三平台精简版）.command'),'utf8'),'已有入口');
});
