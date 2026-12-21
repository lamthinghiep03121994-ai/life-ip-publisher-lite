import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('本机接口隔离登录凭据、拦截无效平台，停用后保留至少一个目标',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lifeip-web-'));
  process.env.MAITIAN_CONFIG=path.join(tmp,'config.json');
  process.env.MAITIAN_DB=path.join(tmp,'test.db');
  fs.writeFileSync(process.env.MAITIAN_CONFIG,JSON.stringify({
    edition:'lite',rootPath:tmp,chromePort:1,web:{port:0,key:'test-only'}
  }));
  const {db}=await import('../src/db.mjs');
  const {startWeb}=await import('../src/web.mjs');
  const server=startWeb();
  t.after(async()=>{
    await new Promise(r=>server.close(r));
    db.close();
    fs.rmSync(tmp,{recursive:true,force:true});
  });
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/api/';
  const headers={cookie:'lifeip_lite_key=test-only','content-type':'application/json'};
  const read=async route=>{ const r=await fetch(base+route,{headers}); const j=await r.json(); assert.equal(r.status,200,j.error); return j; };
  const post=async (route,data)=>(await fetch(base+route,{headers,method:'POST',body:JSON.stringify(data)})).status;
  assert.equal((await fetch(base+'overview',{headers:{cookie:'maitian_key=test-only'}})).status,401);
  assert.deepEqual((await read('overview')).health.platforms.map(p=>p.id),['douyin','xhs','channels']);
  const toggle=(platform,on)=>post('platform-toggle',{platform,on});
  assert.equal(await toggle('other',true),400);
  assert.equal(await post('action',{type:'login',platform:'other'}),400);
  assert.equal(await post('action',{type:'submit',platform:'xhs'}),400);
  assert.equal(await toggle('douyin',false),200);
  assert.equal(await post('action',{type:'login',platform:'douyin'}),400);
  assert.deepEqual((await read('account-traffic')).accounts.map(p=>p.id),['xhs']);
  assert.equal(await toggle('xhs',false),200);
  assert.equal(await toggle('channels',false),400);
  assert.equal(await toggle('douyin',true),200);
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.MAITIAN_CONFIG,'utf8')).disabled,['xhs']);
});
