// Conservative source inventory for the existing hosted worker.
// Keys not discoverable through BUCKET.list must be explicitly identified.
export const REQUIRED_SOURCE_KEYS=Object.freeze(['planner/queue-v1']);
export function validateSourceInventory(keys){
 if(!Array.isArray(keys)||keys.some(k=>typeof k!=='string'||!k))throw new TypeError('Invalid source key inventory');
 const unique=new Set(keys);
 const missing=REQUIRED_SOURCE_KEYS.filter(k=>!unique.has(k));
 return {complete:missing.length===0,missing,uniqueCount:unique.size};
}
