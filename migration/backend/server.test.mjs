import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';

test('staging API never claims publishing is ready', async t => {
  const port=10000+Math.floor(Math.random()*30000);
  const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('.',import.meta.url),env:{...process.env,PORT:String(port)},stdio:'ignore'});
  t.after(()=>child.kill());
  let response;
  for(let i=0;i<40;i++){
    try {response=await fetch('http://127.0.0.1:'+port+'/health');break;}catch{await new Promise(r=>setTimeout(r,100));}
  }
  assert.equal(response?.status,200);
  const health=await response.json();
  assert.equal(health.service,'after-dark-api-staging');
  assert.ok(Object.hasOwn(health,'revision'));
  assert.equal(typeof health.started,'string');
  const ready=await fetch('http://127.0.0.1:'+port+'/api/v1/ready');
  assert.equal(ready.status,503);
  const readiness=await ready.json();
  assert.equal(readiness.capabilities.authentication,false);
  assert.equal(readiness.capabilities.scheduler,false);
  assert.equal(readiness.capabilities.facebook,false);
  assert.equal(readiness.capabilities.instagram,false);
  assert.equal(readiness.capabilities.youtube,false);
  const archive=await fetch('http://127.0.0.1:'+port+'/api/v1/admin/migration');
  assert.equal(archive.status,401);
  const forged=await fetch('http://127.0.0.1:'+port+'/api/v1/admin/migration',{headers:{'oai-authenticated-user-email':'owner@example.com','X-Role':'admin'}});
  assert.equal(forged.status,401);
  const social=await fetch('http://127.0.0.1:'+port+'/api/v1/social/status');
  assert.equal(social.status,401);
  const start=await fetch('http://127.0.0.1:'+port+'/api/v1/social/start/youtube',{method:'POST'});
  assert.equal(start.status,401);
  const disabled=await fetch('http://127.0.0.1:'+port+'/api/customer/waitlist');
  assert.equal(disabled.status,503);
  const blocked=await fetch('http://127.0.0.1:'+port+'/api/v1/capabilities',{headers:{Origin:'https://evil.example'}});
  assert.equal(blocked.headers.get('access-control-allow-origin'),null);
  const allowed=await fetch('http://127.0.0.1:'+port+'/api/v1/capabilities',{headers:{Origin:'https://afterdark-virid-seven.vercel.app'}});
  assert.equal(allowed.headers.get('access-control-allow-origin'),'https://afterdark-virid-seven.vercel.app');
  const branchOrigin='https://afterdark-git-migration-vercel-render-torettos-projects.vercel.app';
  const branchAllowed=await fetch('http://127.0.0.1:'+port+'/api/v1/capabilities',{headers:{Origin:branchOrigin}});
  assert.equal(branchAllowed.headers.get('access-control-allow-origin'),branchOrigin);
});
