// Build the existing After Dark customer frontend, not a placeholder page.
// The current ChatGPT Sites deployment remains untouched.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'../../hosted');
const output=path.resolve(import.meta.dirname,'dist');
const run=(cmd,args,cwd)=>{const p=spawnSync(cmd,args,{cwd,stdio:'inherit',shell:process.platform==='win32'});if(p.status!==0)throw Error(cmd+' failed: '+p.status)};
run(path.join(root,'node_modules/.bin/vite'),['build','customer','--outDir',output,'--emptyOutDir'],root);
const copy=(from,to)=>fs.cpSync(from,to,{recursive:true});
const publicDir=path.join(root,'customer/public');
if(fs.existsSync(publicDir))copy(publicDir,output);
fs.writeFileSync(path.join(output,'sw.js'), `self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));`);
fs.writeFileSync(path.join(output,'migration-status.json'),JSON.stringify({release:'migration-vercel-staging',frontend:'existing-customer-react',backend:'not-connected',productionUnchanged:true}));
console.log('After Dark existing customer React frontend built for Vercel staging.');
