import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const run=(command,args=[],pack='examples/evidence.example.json')=>spawnSync(process.execPath,[command,...args],{
  cwd:new URL('../',import.meta.url),encoding:'utf8',env:{...('SystemRoot' in process.env?{SystemRoot:process.env.SystemRoot}:{}),
    LAB_USER:'allowed',LAB_GROUPS:'pilot',LAB_EVIDENCE:pack}
});
test('single-question dry run works with just one mapping, fails closed elsewhere and never prints text',()=>{
  const args=['width','0'];
  const pass=run('tools/check-one.mjs',args);
  assert.equal(pass.status,0);
  assert.deepEqual(JSON.parse(pass.stdout),{mode:'dry',evidence:1,criteria:2,evaluated:0});
  assert.equal(run('tools/check-one.mjs',['cell','0']).status,1);
  assert.equal(run('tools/check-one.mjs',[...args,'--live']).status,1);
  assert.equal(run('tools/check-one.mjs',[...args,'--force']).status,1);
});
test('course preflight distinguishes complete, incomplete and malformed configuration',()=>{
  assert.equal(run('tools/coverage.mjs',[],'demo').status,0);
  assert.equal(run('tools/coverage.mjs').status,1);
  assert.equal(run('tools/coverage.mjs',[],'').status,2);
});
