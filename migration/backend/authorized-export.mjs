// Read-only export from an authorized BUCKET binding. Intended for a
// controlled, authenticated maintenance execution, never a public HTTP route.
// Do not log, publish, or transmit the returned payload.
import {makeExport} from './export-bucket.mjs';
export async function exportAuthorizedBucket(bucket,{keys,includePrefixes=[]}={}){
 if(!bucket||typeof bucket.get!=='function')throw new TypeError('Authorized bucket binding required');
 if(!Array.isArray(keys)||keys.length===0||keys.some(k=>typeof k!=='string'||!k))throw new Error('Explicit nonempty key inventory required');
 const unique=[...new Set(keys)];
 const objects=[];
 for(const key of unique){
   if(includePrefixes.length&&!includePrefixes.some(prefix=>key.startsWith(prefix)))throw new Error('Key outside approved export scope');
   const object=await bucket.get(key);
   if(!object)throw new Error('Missing source key: '+key);
   objects.push({key,payload:await object.text()});
 }
 return makeExport(objects);
}
