/*
 * A deterministic, deliberately small regression fixture. This does not run
 * or fetch third-party code. Use the same assertion for both versions.
 */
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
export const before = number => number + ' °F';
export const after = number => number + ' °C';
export function check(formatter) {
  for (const reading of [25, -3, 0]) {
    assert.equal(formatter(reading), reading + ' °C');
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const flag=process.argv[2];
  if(!['before','after'].includes(flag)) {
    console.error('Usage: node fixtures/celsius.mjs before|after');
    process.exitCode=2;
  } else {
    try {check(flag==='before'?before:after); console.log('PASS: correct Celsius label.');}
    catch {console.error('FAIL: Celsius label did not match.');process.exitCode=1;}
  }
}
