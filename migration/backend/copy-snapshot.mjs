// Explicit, offline migration helper. Never publishes posts or deletes source records.
// Call only with an authorized source bucket and a staging destination bucket.
import {fingerprint,compareStores} from './reconcile.mjs';
export async function copySnapshot(source,destination,{prefix='',limit=1000,dryRun=true}={}){
  if(!source||!destination||typeof source.list!=='function'||typeof source.get!=='function'||typeof destination.get!=='function'||typeof destination.put!=='function')throw new TypeError('Source and destination bucket adapters required');
  const seen=new Set(),report={dryRun,scanned:0,identical:0,copied:0,planned:0,conflicts:[],errors:[]};
  let cursor;
  const cursors=new Set();
  do {
    const page=await source.list({prefix,limit,cursor});
    for(const {key} of page.objects){
      if(seen.has(key))throw new Error('Source pagination returned a duplicate key');
      seen.add(key);report.scanned++;
      const item=await source.get(key);
      if(!item){report.errors.push({key,reason:'source_disappeared'});continue;}
      const text=await item.text();
      const existing=await destination.get(key);
      if(existing){
        if(fingerprint(await existing.text())===fingerprint(text)){report.identical++;continue;}
        report.conflicts.push(key);continue; // Never overwrite staging changes
      }
      if(dryRun){report.planned++;continue;}
      const written=await destination.put(key,text,{onlyIf:{etagDoesNotMatch:'*'}});
      if(!written){report.conflicts.push(key);continue;}
      report.copied++;
    }
    if(!page.truncated)break;
    if(!page.cursor||cursors.has(page.cursor))throw new Error('Source pagination cursor invalid or repeated');
    cursors.add(page.cursor);
    cursor=page.cursor;
  }while(true);
  return report;
}
export {compareStores};
