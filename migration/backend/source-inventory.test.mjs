import test from 'node:test';
import assert from 'node:assert/strict';
import {REQUIRED_SOURCE_KEYS,validateSourceInventory} from './source-inventory.mjs';
test('requires original queue in inventory',()=>{assert.deepEqual(REQUIRED_SOURCE_KEYS,['planner/queue-v1']);assert.deepEqual(validateSourceInventory([]).missing,['planner/queue-v1']);});
test('accepts complete inventory and deduplicates keys',()=>{const r=validateSourceInventory(['planner/queue-v1','planner/queue-v1']);assert.equal(r.complete,true);assert.equal(r.uniqueCount,1);});
