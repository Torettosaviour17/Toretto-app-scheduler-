import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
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
fs.writeFileSync(path.join(out,'icon.svg'),'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><image width="512" height="512" href="data:image/png;base64,'+fs.readFileSync(path.join(out,'icon-512.png')).toString('base64')+'"/></svg>');
// Materialize the same platform logos served by the original Sites worker.
const require=createRequire(import.meta.url),logos=require('@iconify-json/logos/icons.json');
const brandNames={facebook:'facebook',instagram:'instagram-icon',whatsapp:'whatsapp-icon',tiktok:'tiktok-icon',youtube:'youtube-icon',x:'x','meta-ads':'meta-icon','google-ads':'google-ads',google:'google-icon',chatgpt:'openai'};
fs.mkdirSync(path.join(out,'brand'),{recursive:true});
for(const [id,name] of Object.entries(brandNames)){
 const icon=logos.icons[name];if(!icon)throw Error('Missing brand asset '+name);
 const body=id==='instagram'?'<defs><linearGradient id="ig-brand" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#FCAF45"/><stop offset=".40" stop-color="#FD1D1D"/><stop offset=".72" stop-color="#C13584"/><stop offset="1" stop-color="#833AB4"/></linearGradient></defs>'+icon.body.replaceAll('#0a0a08','url(#ig-brand)'):icon.body;
 fs.writeFileSync(path.join(out,'brand',id+'.svg'),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${icon.width||logos.width||16} ${icon.height||logos.height||16}">${body}</svg>`);
}
const iconVersion=createHash('sha256').update(fs.readFileSync(path.join(out,'icon-512.png'))).digest('hex').slice(0,12);
fs.writeFileSync(path.join(out,'manifest.webmanifest'),JSON.stringify({
  id:'/',name:'After Dark',short_name:'After Dark',start_url:'/app',scope:'/',
  display:'standalone',background_color:'#11151e',theme_color:'#11151e',
  icons:[{src:'/icon-192.png?v='+iconVersion,sizes:'192x192',type:'image/png'},{src:'/icon-512.png?v='+iconVersion,sizes:'512x512',type:'image/png'}]
}));
const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(dir,entry.name)):[path.join(dir,entry.name)]);
const files=walk(out).sort();
const version=createHash('sha256');for(const file of files)version.update(fs.readFileSync(file));
const assetsToCache=files.map(file=>'/'+path.relative(out,file).split(path.sep).join('/')).filter(name=>!name.endsWith('.map'));
const worker=fs.readFileSync(path.join(root,'scripts','vercel-offline-worker.js'),'utf8');
fs.writeFileSync(path.join(out,'sw.js'),`const CACHE = ${JSON.stringify('after-dark-shell-'+version.digest('hex').slice(0,16))};\nconst ASSETS = ${JSON.stringify(assetsToCache)};\n${worker}`);
if(!fs.existsSync(path.join(out,'index.html')))throw new Error('Customer UI index.html missing');
console.log('Built After Dark frontend for Vercel. API hosting is a separate migration step.');
