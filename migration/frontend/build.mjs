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
// The Sites worker serves these assets dynamically in production. Vercel is
// static hosting, so materialize equivalent local files at build time.
const icon='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#11151e"/><circle cx="256" cy="256" r="156" fill="#c7f478"/><path d="M256 100a156 156 0 0 1 0 312z" fill="#343e28"/><circle cx="256" cy="256" r="54" fill="#11151e"/></svg>';
// Staging-only seasonal branding: distinct from the live Sites app.
const santaHat='<g transform="rotate(-13 246 133)"><path d="M108 166 Q154 34 291 30 Q349 28 389 84 Q333 68 302 116 L288 171Z" fill="#dc293d" stroke="#921d2c" stroke-width="7"/><path d="M104 150 Q200 132 307 151 Q324 155 321 181 Q319 203 294 204 L119 203 Q91 197 91 176 Q91 157 104 150Z" fill="#fffaf2"/><circle cx="388" cy="85" r="35" fill="#fffaf2"/></g>';
const christmasIcon=icon.replace('</svg>',santaHat+'</svg>');
fs.writeFileSync(path.join(output,'icon.svg'),christmasIcon);
fs.writeFileSync(path.join(output,'icon-christmas.svg'),christmasIcon);
// The former Sites build referenced PNG icons that are not present in this repository.
// Use the generated SVG consistently instead of leaving broken image references.
const iconsDir=path.join(output,'brand');fs.mkdirSync(iconsDir,{recursive:true});
const brands={
 facebook:['#1877F2','<path fill="white" d="M19 6h-3c-2 0-3 1-3 3v3h5l-.8 5H13v13H8V17H4v-5h4V9c0-5 3-8 8-8h3z"/>'],
 instagram:['#C13584','<rect x="6" y="6" width="20" height="20" rx="6" fill="none" stroke="white" stroke-width="3"/><circle cx="16" cy="16" r="5" fill="none" stroke="white" stroke-width="3"/><circle cx="23" cy="9" r="2" fill="white"/>'],
 youtube:['#FF0033','<rect x="3" y="7" width="26" height="18" rx="6" fill="white"/><path d="m14 11 8 5-8 5z" fill="#FF0033"/>'],
 x:['#111111','<path d="M6 5 26 27M24 5 7 27" stroke="white" stroke-width="3" fill="none"/>'],
 whatsapp:['#25D366','<path d="M8 25 5 29l2-8a12 12 0 1 1 5 5z" fill="none" stroke="white" stroke-width="3"/><path d="M12 11q0 9 10 11" fill="none" stroke="white" stroke-width="3"/>'],
 tiktok:['#111111','<path d="M19 4v15a6 6 0 1 1-6-6m6-9q2 7 8 7" fill="none" stroke="white" stroke-width="4"/>'],
 'meta-ads':['#0866FF','<path d="M5 21c3-12 6-12 11 0 5-12 8-12 11 0" fill="none" stroke="white" stroke-width="3"/>'],
 'google-ads':['#4285F4','<path d="m9 24 10-18M17 24 9 10" stroke="white" stroke-width="5"/><circle cx="9" cy="24" r="4" fill="#34A853"/>']
};
for(const [name,[color,shape]] of Object.entries(brands))fs.writeFileSync(path.join(iconsDir,name+'.svg'),'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="'+color+'"/>'+shape+'</svg>');
fs.writeFileSync(path.join(output,'manifest.webmanifest'),JSON.stringify({id:'/after-dark-migration-staging',name:'After Dark Staging',short_name:'After Dark Test',start_url:'/?app=staging',scope:'/',display:'standalone',background_color:'#11151e',theme_color:'#11151e',icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any maskable'}]}));
for(const asset of ['action-dialog.css','action-dialog.js','connection-settings.css','connection-settings.js']){const src=path.join(root,'assets',asset);if(fs.existsSync(src))fs.copyFileSync(src,path.join(output,asset));}
fs.writeFileSync(path.join(output,'sw.js'), `self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));`);
// Vercel staging cannot inherit the ChatGPT Sites identity gateway.
// Avoid advertising an unusable sign-in flow until OIDC is implemented.
const indexFile=path.join(output,'index.html');
if(fs.existsSync(indexFile)){
 const html=fs.readFileSync(indexFile,'utf8').replace('<title>After Dark</title>','<title>After Dark Christmas Staging</title>').replace(/<link rel="apple-touch-icon"[^>]*>/,'<link rel="apple-touch-icon" href="/icon-christmas.svg">');
 fs.writeFileSync(indexFile,html);
}
fs.writeFileSync(path.join(output,'migration-status.json'),JSON.stringify({release:'migration-vercel-staging',frontend:'existing-customer-react',backend:'not-connected',productionUnchanged:true}));
console.log('After Dark existing customer React frontend built for Vercel staging.');
