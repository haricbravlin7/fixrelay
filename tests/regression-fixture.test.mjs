import assert from 'node:assert/strict';
import {test} from 'node:test';
import {before,after,check} from '../fixtures/celsius.mjs';
test('the identical assertion fails before the fix and passes after',()=>{
  assert.throws(()=>check(before),{code:'ERR_ASSERTION'});
  assert.doesNotThrow(()=>check(after));
});
