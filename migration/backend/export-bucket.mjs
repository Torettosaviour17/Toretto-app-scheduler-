// Offline, read-only export adapter. The export must be obtained through an
// explicitly authorized channel; this module never accesses live credentials.
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
export function exportBucket(document){
 if(!document||document.format!=='after-dark-bucket-v1'||!Array.isArray(document.objects))throw new Error('Invalid export format');
 const data=new Map();
 for(const row of document.objects){
   if(!row||typeof row.key!=='string'||!row.key||typeof row.payload!=='string'||!(/^[a-f0-9]{64}$/.test(row.sha256))||hash(row.payload)!==row.sha256)throw new Error('Export integrity check failed');
   if(data.has(row.key))throw new Error('Duplicate export key');
   data.set(row.key,row.payload);
 }
 return {
   async list({prefix='',limit=1000,cursor}={}){const keys=[...data.keys()].filter(k=>k.startsWith(prefix)&&k>(cursor||'')).sort();const size=Math.min(1000,Math.max(1,Number(limit)||1000));return {objects:keys.slice(0,size).map(key=>({key})),truncated:keys.length>size,cursor:keys.length>size?keys[size-1]:undefined};},
   async get(key){return data.has(key)?{text:async()=>data.get(key)}:null;}
 };
}
export function makeExport(records){
 return {format:'after-dark-bucket-v1',objects:records.map(({key,payload})=>({key,payload,sha256:hash(payload)}))};
}
