import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const logos=require('@iconify-json/logos/icons.json');
const brandNames={facebook:'facebook',instagram:'instagram-icon',whatsapp:'whatsapp-icon',tiktok:'tiktok-icon',youtube:'youtube-icon',x:'x','meta-ads':'meta-icon','google-ads':'google-ads'};
const brandAssets=Object.fromEntries(Object.entries(brandNames).map(([id,name])=>{
  const icon=logos.icons[name];if(!icon)throw Error('Missing brand asset '+name);
  const body=id==='instagram'?'<defs><linearGradient id="ig-brand" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#FCAF45"/><stop offset=".40" stop-color="#FD1D1D"/><stop offset=".72" stop-color="#C13584"/><stop offset="1" stop-color="#833AB4"/></linearGradient></defs>'+icon.body.replaceAll('#0a0a08','url(#ig-brand)'):icon.body;
  return ['/brand/'+id+'.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${icon.width||logos.width||16} ${icon.height||logos.height||16}">${body}</svg>`];
}));

const customerRoot = 'dist/customer';
const assets = Object.fromEntries(
  fs.readdirSync(path.join(customerRoot, 'customer-assets')).map(file => [
    '/customer-assets/' + file,
    {
      body: fs.readFileSync(path.join(customerRoot, 'customer-assets', file), 'utf8'),
      type: file.endsWith('.css') ? 'text/css' : 'text/javascript',
    },
  ])
);
const modules = ['pwa', 'publish', 'facebook', 'audit', 'visibility', 'retention', 'admin', 'customer', 'chatgpt', 'mcp', 'whatsapp', 'meta-campaign', 'meta-auth', 'youtube', 'x', 'app'];
const declarations = [
  'const VIDEO_ASSETS=' + JSON.stringify(Object.fromEntries(fs.readdirSync('assets/videos').filter(f=>f.endsWith('.mp4')).map(f=>['/videos/'+f,fs.readFileSync('assets/videos/'+f).toString('base64')]))) + ';',
  'const CAMPAIGN_ASSETS=' + JSON.stringify(Object.fromEntries(fs.readdirSync('assets/campaign-20261126').filter(f=>/^0[1-5]\.jpg$/.test(f)).map(f=>['/campaign/2026-11-26/'+f,fs.readFileSync('assets/campaign-20261126/'+f).toString('base64')]))) + ';',
  'const BRAND_ASSETS=' + JSON.stringify(brandAssets) + ';',
  'const CONNECTIONS_PAGE=' + JSON.stringify(fs.readFileSync('assets/connections.html','utf8').replace('<!-- CONNECTION_PANEL -->',fs.readFileSync('assets/connection-panel.html','utf8'))) + ';',
  'const SUPPORT_PAGE=' + JSON.stringify(fs.readFileSync('assets/support.html','utf8')) + ';',
  'const LAUNCH_PRICES=' + JSON.stringify(JSON.parse(fs.readFileSync('customer/launch-prices.json', 'utf8'))) + ';',
  'const PAGE=' + JSON.stringify(fs.readFileSync('owner.html', 'utf8').replace('<!-- CONNECTION_PANEL -->',fs.readFileSync('assets/connection-panel.html','utf8'))) + ';',
  'const CUSTOMER_PAGE=' + JSON.stringify(fs.readFileSync(path.join(customerRoot, 'index.html'), 'utf8')) + ';',
  'const CUSTOMER_ASSETS=' + JSON.stringify(assets) + ';',
];
fs.writeFileSync(
  'dist/server/index.js',
  [...declarations, ...modules.map(name => fs.readFileSync('worker/' + name + '.js', 'utf8'))].join('\n')
);
