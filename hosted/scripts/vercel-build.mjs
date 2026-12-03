import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'..');
const out=path.join(root,'dist','vercel');
const run=(command,args)=>{
  const result=spawnSync(command,args,{cwd:root,stdio:'inherit'});
  if(result.status!==0)throw new Error(`${command} failed with status ${result.status}`);
};
run(process.execPath,['scripts/pwa.mjs']);
run(path.join(root,'node_modules','.bin','vite'),['build','customer','--outDir',out,'--emptyOutDir']);
const assets=['action-dialog.css','action-dialog.js','connection-settings.css','connection-settings.js'];
for(const name of assets){
  const source=path.join(root,'assets',name);
  if(fs.existsSync(source))fs.copyFileSync(source,path.join(out,name));
}
for(const name of ['icon.svg','icon-192.png','icon-512.png']){
  const source=path.join(root,name);
  if(fs.existsSync(source))fs.copyFileSync(source,path.join(out,name));
}
const serviceWorker = `self.addEventListener('install', event => self.skipWaiting());\nself.addEventListener('activate', event => event.waitUntil(self.clients.claim()));\nself.addEventListener('fetch', event => { if (event.request.mode === 'navigate') event.respondWith(fetch(event.request).catch(() => new Response('Offline', {status:503}))); });`;\nfs.writeFileSync(path.join(out,'sw.js'), serviceWorker);\nfs.writeFileSync(path.join(out,'manifest.webmanifest'),JSON.stringify({
  id:'/',name:'After Dark',short_name:'After Dark',start_url:'/',scope:'/',
  display:'standalone',background_color:'#11151e',theme_color:'#11151e',
  icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'}]
}));
if(!fs.existsSync(path.join(out,'index.html')))throw new Error('Customer UI index.html missing');
console.log('Built After Dark frontend for Vercel. API hosting is a separate migration step.');
