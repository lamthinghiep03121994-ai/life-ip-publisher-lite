import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { PLATFORMS, LOGIN_PAGES, active, batches, checkIds, checkProject } from '../src/platforms.mjs';

const expected = ['douyin','xhs','channels'];
const src = fileURLToPath(new URL('../', import.meta.url));
test('精简版只有三个发布目标，未知配置、重复批次和停用项不能增加目标', () => {
  assert.deepEqual(PLATFORMS, expected);
  assert.deepEqual(Object.keys(LOGIN_PAGES), expected);
  const cfg = { disabled:['xhs'], batches:[['douyin','other','douyin'], ['xhs'], ['douyin']] };
  assert.deepEqual(active(cfg), ['douyin','channels']);
  assert.deepEqual(batches(cfg), [['douyin'],['channels']]);
  for (const key of ['unknown','constructor','__proto__','douyin@second','']) {
    assert.throws(()=>checkIds(['xhs',key]));
    assert.throws(()=>checkProject({platforms:{xhs:{}, [key]:{}}}));
  }
  assert.throws(()=>checkProject({platforms:{}}));
});

// 子进程只运行临时副本。驱动和字段校验均为桩，不调用真实 Chrome、扩展或平台。
function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lifeip-lite-'));
  t.after(()=>fs.rmSync(tmp, {recursive:true, force:true}));
  const file=(...a)=>path.join(tmp,...a);
  for (const name of ['src','scripts','package.json','config.example.json'])
    fs.cpSync(path.join(src,name), file(name), {recursive:true});
  const cfg=JSON.parse(fs.readFileSync(file('config.example.json'),'utf8'));
  Object.assign(cfg,{rootPath:file('projects'),chromeProfile:file('chrome'),plugin:'local',pluginDir:file('stub'),auto:expected});
  const save=()=>fs.writeFileSync(file('config.json'),JSON.stringify(cfg));
  save();
  const dir=file('projects','小店 01'), md=path.join(dir,'发布素材.md'), project=path.join(dir,'publish.json');
  fs.mkdirSync(dir,{recursive:true});
  fs.mkdirSync(file('stub','lib'),{recursive:true});
  fs.writeFileSync(file('stub','lib','publish.js'),'');
  fs.writeFileSync(file('stub','lib','bundle.js'),`
    export const validate=()=>({errors:[],warnings:[]}),len=()=>0;
    export const PLATFORMS=Object.fromEntries(['douyin','xhs','channels'].map(id=>[id,{name:id,fields:{}}]));
  `);
  fs.writeFileSync(file('src','driver.mjs'),`
    import fs from 'node:fs';
    const record=x=>fs.appendFileSync('calls.jsonl',JSON.stringify(x)+'\\n');
    export const mode='direct', ensure=async()=>{}, busy=async()=>false, close=()=>{},
      checkLogin=async ids=>Object.fromEntries(ids.map(id=>[id,{ok:true}])),
      openForLogin=async urls=>record({urls}), evaluate=async(_,expr)=>{
        if (expr.includes('/web/api/media/user/info/')) return 123;
        if (expr.includes('/api/galaxy/creator/data/')) return {total:456,list:[]};
        if (expr.includes('wujie-app')) return '关注者总数 | 789 | 2026/01/10 | ';
        return [];
      }, withTab=async (url,fn)=>fn(1), click=async()=>{}, screenshot=async()=>Buffer.from(''),
      sleep=async()=>{}, runBatch=async (p,ids,cb)=>{
        record({ids,schedule:p.data.schedule,keys:Object.keys(p.data.platforms)});
        for(const id of ids) cb({id,status:'待你发布',logs:[],tabId:1});
      }, links=async(p,ids)=>Object.fromEntries(ids.map(id=>[id,{status:'已发布',time:'2030-10-01 18:10'}]));
  `);
  fs.writeFileSync(md,`# 小店
> 序号：1
> 定时发布：2030-10-01 18:00

## 抖音
**标题：**
小店的早晨
**正文：**
开张啦

## 小红书
**标题：**
今天开张
**正文：**
小店的第一天

## 视频号
**短标题：**
小店的一天开始啦
**描述：**
开门前的半小时

## 其他
**标题：**
忽略本段
`);
  const env={...process.env,HOME:tmp,USERPROFILE:tmp,MAITIAN_DB:file('test.db'),MAITIAN_CONFIG:file('config.json')};
  delete env.MAITIAN_TUNNEL;
  const invoke=(args,ok=true)=>{
    const p=spawnSync(process.execPath,args,{cwd:tmp,env,encoding:'utf8',timeout:12000});
    if(ok) assert.equal(p.status,0,p.stderr);
    else assert.equal(p.status,1,p.stderr);
    return p.stdout+p.stderr;
  };
  return {dir,md,cfg,save,project,invoke,read:()=>JSON.parse(fs.readFileSync(project,'utf8')),
    calls:()=>fs.existsSync(file('calls.jsonl'))?fs.readFileSync(file('calls.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s)):[],
    make:(...args)=>invoke(['src/make-publish.mjs',md,dir,...args]),
    hub:(...args)=>invoke(['src/hub.mjs',...args])};
}

test('预览不上传，分组错峰只顺延一次，全程等待人工确认，重复执行跳过',t=>{
  const f=fixture(t);
  f.make();
  const p=f.read();
  assert.deepEqual(Object.keys(p.platforms),expected);
  assert.equal(p.platforms.channels.shortTitle,'小店的一天开始啦');
  assert.match(f.hub('plan',f.dir),/已登记/);
  assert.match(f.invoke(['scripts/batch-run.mjs','--dry-run',f.dir]),/未执行上传/);
  assert.deepEqual(f.calls(),[]);
  f.hub('run',f.dir);
  assert.equal(f.hub('status',p.id).match(/待你点发布/g)?.length,3);
  assert.match(f.hub('run',f.dir),/已到位/);
  assert.deepEqual(f.calls(),[
    {ids:['douyin','xhs'],keys:['douyin','xhs'],schedule:'2030-10-01T18:00:00+08:00'},
    {ids:['channels'],keys:['channels'],schedule:'2030-10-01T18:30:00+08:00'}
  ]);
  assert.match(f.invoke(['src/hub.mjs','submit',p.id],false),/手动确认/);
  f.hub('sync',p.id,'--only','xhs');
  assert.equal(f.read().platforms.xhs.published_at,'2030-10-01 18:10:00');
  assert.equal(f.read().platforms.douyin.published_at,undefined);
});

test('只打开三平台登录页，停用后不生成、不登录，显式同一时间优先',t=>{
  const f=fixture(t);
  f.hub('login');
  assert.deepEqual(f.calls()[0].urls,Object.values(LOGIN_PAGES));
  assert.equal(f.hub('doctor').match(/已登录/g)?.length,3);
  const followers=f.hub('followers');
  for (const n of [123,456,789]) assert.ok(followers.includes(String(n)),followers);
  f.cfg.disabled=['douyin'];
  f.save();
  f.hub('login');
  assert.deepEqual(f.calls()[1].urls,[LOGIN_PAGES.xhs,LOGIN_PAGES.channels]);
  f.make('--offset','channels:0');
  assert.deepEqual(Object.keys(f.read().platforms),['xhs','channels']);
  f.hub('run',f.dir,'--only','channels');
  assert.deepEqual(f.calls()[2],{ids:['channels'],keys:['channels'],schedule:'2030-10-01T18:00:00+08:00'});
});

test('混入其他平台的旧工程、命令行和批量任务在访问驱动前被拦截',t=>{
  const f=fixture(t);
  f.make();
  const p=f.read();
  p.platforms.other={};
  fs.writeFileSync(f.project,JSON.stringify(p));
  for(const args of [['run',f.dir],['plan',f.dir],['login','--only','douyin,other'],['mark',p.id,'other','published']])
    assert.match(f.invoke(['src/hub.mjs',...args],false),/仅支持/);
  assert.match(f.invoke(['scripts/batch-run.mjs',f.dir],false),/仅支持/);
  assert.match(f.invoke(['src/make-publish.mjs',f.md,f.dir,'--offset','other:15'],false),/仅支持/);
  assert.deepEqual(f.calls(),[]);
  assert.match(f.hub('status'),/没有记录/);
});
