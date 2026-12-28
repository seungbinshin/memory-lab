import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {casesFor, summarize} from '../tools/calibrate.mjs';
import course from '../data/courses.json' with {type:'json'};
import cases from '../examples/calibration.json' with {type:'json'};

test('dry CLI validates the public fixtures without reading model or private course configuration', () => {
  const file = fileURLToPath(new URL('../tools/calibrate.mjs',import.meta.url));
  const run = spawnSync(process.execPath, [file], {encoding:'utf8',
    env:{LAB_MODE:'llm', LAB_COURSE:'missing-private-course', LAB_EVIDENCE:'missing-private-pack'}});
  assert.equal(run.status,0);
  assert.equal(run.stderr,'');
  assert.deepEqual(JSON.parse(run.stdout), {
    mode:'dry',samples:24,expected:{correct:8,partial:8,incorrect:8},evaluated:0
  });
});

test('public labels cover all topics and reject stale prompts, duplicate criteria, and mismatched labels', () => {
  const rows = casesFor(course, cases);
  assert.equal(new Set(rows.map(row => row.key.id)).size,7);
  for (const change of [
    g => { g.question += ' 변경'; },
    g => { g.answers[0].matched = [0,0]; },
    g => { g.answers[1].expected = 'correct'; },
    g => { g.answers[1].text = g.answers[0].text; }
  ]) {
    const updated = structuredClone(cases);
    change(updated.groups[0]);
    assert.throws(() => casesFor(course, updated),/CALIBRATION_REFUSED/);
  }
});

test('aggregate counters distinguish false passes, abstentions, errors and exact criterion matches', () => {
  const rows = casesFor(course, cases);
  const result = summarize([
    {row:rows[0],predicted:'correct',matched:[0,1]},
    {row:rows[1],predicted:'correct',matched:[0,1]},
    {row:rows[2],predicted:'correct',matched:[0,1]},
    {row:rows[3],predicted:'unknown',matched:[]},
    {row:rows[4],predicted:'error'},
    {row:rows[5],predicted:'incorrect',matched:[]},
    {row:rows[1],predicted:'partial',matched:[1]}
  ]);
  assert.equal(result.falsePass,2);
  assert.equal(result.unknown,1);
  assert.equal(result.errors,1);
  assert.equal(result.exactMatches,2);
  assert.equal(result.matrix.partial.correct,1);
  assert.equal(result.matrix.incorrect.correct,1);
  assert.equal(result.matrix.partial.partial,1);
  assert.ok(!JSON.stringify(result).includes(rows[0].answer));
});
