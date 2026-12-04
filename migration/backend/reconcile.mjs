import {createHash} from 'node:crypto';

// Read-only reconciliation: never overwrite a live source or activate publishing.
export function fingerprint(value){
  const bytes=typeof value==='string'?value:JSON.stringify(value);
  return createHash('sha256').update(bytes).digest('hex');
}
async function allKeys(store,{prefix,limit}){
  const objects=[];
  let cursor;
  const seen=new Set();
  do {
    const page=await store.list({prefix,limit,cursor});
    objects.push(...page.objects);
    if(!page.truncated)break;
    if(!page.cursor||seen.has(page.cursor))throw new Error('Reconciliation incomplete: invalid pagination cursor');
    seen.add(page.cursor);cursor=page.cursor;
  } while(true);
  return {objects};
}
export async function compareStores(source,destination,{prefix='',limit=1000}={}){
  const [left,right]=await Promise.all([allKeys(source,{prefix,limit}),allKeys(destination,{prefix,limit})]);
  const a=new Set(left.objects.map(x=>x.key)),b=new Set(right.objects.map(x=>x.key));
  const missing=[...a].filter(k=>!b.has(k)).sort();
  const extra=[...b].filter(k=>!a.has(k)).sort();
  const different=[];
  for(const key of [...a].filter(k=>b.has(k)).sort()){
    const [s,d]=await Promise.all([source.get(key),destination.get(key)]);
    if(!s||!d){different.push(key);continue;}
    const [x,y]=await Promise.all([s.text(),d.text()]);
    if(fingerprint(x)!==fingerprint(y))different.push(key);
  }
  return {matching:missing.length===0&&extra.length===0&&different.length===0,sourceCount:a.size,destinationCount:b.size,missing,extra,different};
}
