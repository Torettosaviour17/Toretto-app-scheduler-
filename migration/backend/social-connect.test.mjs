import test from 'node:test';
import assert from 'node:assert/strict';
import {socialConnections} from './social-connect.mjs';
test('YouTube consent uses state, PKCE, verified account and encrypted storage',async()=>{
 const records=new Map();let rev=0;
 const bucket={async get(k){const r=records.get(k);return r?{etag:r.rev,json:async()=>JSON.parse(r.value)}:null;},async put(k,v,o={}){const r=records.get(k);if(o.onlyIf?.etagDoesNotMatch==='*'&&r||o.onlyIf?.etagMatches&&r?.rev!==o.onlyIf.etagMatches)return null;records.set(k,{rev:String(++rev),value:typeof v==='string'?v:JSON.stringify(v)});return {etag:String(rev)};}};
 const env={SOCIAL_VAULT_KEY:Buffer.alloc(32,1).toString('base64'),GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',YOUTUBE_EXPECTED_CHANNEL_ID:'expected'};
 const send=async(url)=>Response.json(url.includes('/token')?{access_token:'test-access',refresh_token:'test-refresh',expires_in:3600}:{items:[{id:'different'},{id:'expected',snippet:{title:'Test channel'}}]});
 const service=socialConnections({bucket,env,send});const url=new URL(await service.start('youtube','test-user'));
 assert.equal(url.hostname,'accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
 await service.complete('youtube',url.searchParams.get('state'),'test-code');
 assert.equal((await service.status('test-user')).youtube.connection.accounts[0].id,'expected');
 assert.ok(!records.get('social-private/test-user/youtube').value.includes('test-refresh'));
 assert.deepEqual((await service.status('test-user')).youtube.missingConfiguration,[]);
 assert.ok((await service.status('test-user')).meta.missingConfiguration.includes('META_APP_ID'));
 await assert.rejects(service.complete('youtube',url.searchParams.get('state'),'test-code'),/invalid_state/);
 await assert.rejects(service.start('meta','test-user'),/provider_configuration_required/);
});
