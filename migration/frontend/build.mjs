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
// Faithful vector recreation of the owner's original lime circular After Dark mark.
const icon='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="105" fill="#15181e"/><path d="M256 73 A183 183 0 1 0 256 439 L256 348 A92 92 0 1 1 256 164Z" fill="#c7f478"/><path d="M256 73 A183 183 0 0 1 256 439 L256 348 A92 92 0 0 0 256 164Z" fill="#343e28"/><circle cx="256" cy="256" r="67" fill="#15181e"/></svg>';
const santaHat='<g transform="translate(18 -20) rotate(10 280 126)"><path d="M182 154 Q202 34 319 34 Q373 35 405 103 Q369 88 343 119 L320 170Z" fill="#d92d40" stroke="#9d1b2e" stroke-width="6"/><path d="M175 146 Q250 125 331 147 Q351 157 340 181 Q331 198 309 195 L193 193 Q160 188 166 164Z" fill="#fffaf2"/><circle cx="407" cy="106" r="32" fill="#fffaf2"/></g>';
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
 // Emit real HTML pages as well as rewrites so direct links work on static hosts.
 for(const route of ['signin','create-account','app','welcome','entry','privacy']){
  const dir=path.join(output,route);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'index.html'),html);
 }
}
fs.writeFileSync(path.join(output,'migration-status.json'),JSON.stringify({release:'migration-vercel-staging',frontend:'existing-customer-react',backend:'not-connected',productionUnchanged:true}));
console.log('After Dark existing customer React frontend built for Vercel staging.');
