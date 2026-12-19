import assert from 'node:assert/strict';
import {createNetworkEngine} from '../network.mjs';

const e=await createNetworkEngine();
for(const [a,want] of [['create','funded'],['submit','submitted'],['reject','rejected']]){
  assert.equal((await e.act(a)).status,want);
}
await assert.rejects(e.act('approve'),/unavailable/);
for(const [a,want] of [['submit','submitted'],['verify','verified'],['approve','paid']]){
  assert.equal((await e.act(a)).status,want);
}
await assert.rejects(e.act('approve'),/unavailable/);
const state=e.getState();
assert.equal(state.transactions.length,6);
assert(state.transactions.every(x=>/^[a-f0-9]{64}$/i.test(x.hash)));
console.log(JSON.stringify(state,null,2));
