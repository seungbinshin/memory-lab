import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEvidence } from '../server/evidence.mjs';

const sample = new URL('../examples/evidence.example.json', import.meta.url);
const pack = () => JSON.parse(readFileSync(sample, 'utf8'));
const query = {
  principal: 'student-01', groups: ['pilot'], now: Date.parse('2027-01-01T00:00:00.000Z'),
  skillId: 'width', itemIndex: 0,
};

function addSource(data, name) {
  const doc = structuredClone(data.sources[0]);
  doc.id = name;
  doc.chunks[0].id = name + '-1';
  data.sources.push(doc);
  data.bindings[0].refs.push({
    sourceId: name, revision: doc.revision, chunkId: doc.chunks[0].id
  });
  return doc;
}

test('returns a copy with only the five allowed fields and exact question match', () => {
  const data = pack();
  const doc = data.sources[0];
  const expected = { ...doc.chunks[0], title: doc.title, revision: doc.revision };
  const resolve = createEvidence(data);
  const result = resolve(query);
  assert.deepEqual(result, [expected]);
  result[0].text = 'mutated';
  doc.chunks[0].text = 'mutated';
  doc.groups.push('unapproved');
  data.bindings[0].refs[0].sourceId = 'mutated';
  assert.deepEqual(resolve(query), [expected]);
  assert.deepEqual(resolve({ ...query, groups: ['unapproved'] }), []);
  for (const mismatch of [
    { skillId: 'stack' }, { skillId: 'mixed' }, { itemIndex: 1 }, { skillId: 'Width' },
    { itemIndex: '0' }, { skillId: '__proto__' }, { itemIndex: -1 }, { itemIndex: 0.2 },
  ]) assert.deepEqual(resolve({ ...query, ...mismatch }), []);
});

test('every request requires a trusted identity, explicit group and clock', () => {
  const resolve = createEvidence(pack());
  for (const input of [
    { principal: '' }, { principal: ' ' }, { principal: undefined }, { principal: ['x'] },
    { groups: [] }, { groups: ['Pilot'] }, { groups: ['*'] }, { groups: 'pilot' },
    { groups: undefined }, { groups: [null, 'pilot'] }, { groups: Array(257).fill('pilot') },
    { now: NaN }, { now: undefined }, { now: '2027-01-01' }, { now: Date.now() / 1000 | 0 },
  ]) assert.deepEqual(resolve({ ...query, ...input }), []);
  assert.deepEqual(resolve(), []);
  assert.deepEqual(resolve(null), []);
  assert.equal(resolve({ ...query, groups: ['other', 'pilot'] }).length, 1);
});

test('source validity is a half-open interval measured in UTC milliseconds', () => {
  const data = pack();
  const resolve = createEvidence(data);
  const start = Date.parse(data.sources[0].validFrom);
  const end = Date.parse(data.sources[0].validUntil);
  for (const [now, count] of [[start - 1, 0], [start, 1], [end - 1, 1], [end, 0]]) {
    assert.equal(resolve({ ...query, now }).length, count);
  }
});

test('a revoked, pending or conflicting source or mapping suppresses the entire context', () => {
  for (const status of ['revoked', 'pending', 'conflict']) {
    for (const field of ['sources', 'bindings']) {
      const data = pack();
      data[field][0].status = status;
      assert.deepEqual(createEvidence(data)(query), []);
    }
  }
});

test('all references, generations, permissions and revisions must match before release', () => {
  const data = pack();
  const extra = addSource(data, 'lecture');
  extra.groups = ['lecture-read'];
  assert.deepEqual(createEvidence(data)(query), []);
  const allAccess = { ...query, groups: ['pilot', 'lecture-read'] };
  assert.deepEqual(createEvidence(data)(allAccess).map(x => x.id), ['width-basic-1', 'lecture-1']);
  for (const change of [
    d => { d.sources[1].generation = 'hbm3'; },
    d => { d.sources[1].status = 'revoked'; },
    d => { d.sources[1].validUntil = '2026-12-31T00:00:00.000Z'; },
    d => { d.sources[1].revision = 'new'; },
    d => { d.sources.splice(1); },
    d => { d.bindings[0].refs[1].chunkId = 'not-found'; },
    d => { d.sources[1].chunks[0].id = 'another'; },
  ]) {
    const broken = structuredClone(data);
    change(broken);
    assert.deepEqual(createEvidence(broken)(allAccess), []);
  }
});

test('supports each of the 43 course keys and never infers an alternate item', () => {
  const data = pack();
  const base = data.bindings[0];
  data.bindings = [];
  for (const skillId of ['width', 'stack', 'parallel', 'cell', 'row', 'timing', 'mixed']) {
    for (let itemIndex = 0; itemIndex < (skillId === 'mixed' ? 1 : 7); itemIndex++) {
      data.bindings.push({ ...base, skillId, itemIndex });
    }
  }
  const resolve = createEvidence(data);
  assert.equal(data.bindings.length, 43);
  for (const { skillId, itemIndex } of data.bindings) {
    assert.equal(resolve({ ...query, skillId, itemIndex }).length, 1);
  }
  assert.deepEqual(resolve({ ...query, skillId: 'mixed', itemIndex: 1 }), []);
});

test('malformed schema, duplicate identifiers and oversized input fail at initialization', () => {
  for (const mutate of [
    d => { d.courseVersion = '0.9'; }, d => { delete d.courseVersion; },
    d => { d.sources = []; }, d => { d.bindings = []; },
    d => { d.sources.push({ ...d.sources[0], revision: 'B' }); },
    d => { d.sources[0].groups = ['*']; }, d => { d.sources[0].groups = []; },
    d => { d.sources[0].deny = ['student-01']; },
    d => { d.sources[0].validUntil = '2029-02-29T12:00:00.000Z'; },
    d => { d.sources[0].validUntil = d.sources[0].validFrom; },
    d => { d.sources[0].status = 'allowed'; },
    d => { d.sources[0].chunks[0].text = '비'.repeat(1201); },
    d => { d.sources[0].chunks[0].text = 'a\u200bhidden'; },
    d => { d.sources[0].chunks[0].locator = ' '; },
    d => { addSource(d, 'second').chunks[0].id = 'width-basic-1'; },
    d => { d.bindings.push(d.bindings[0]); },
    d => { d.bindings[0].refs.push(d.bindings[0].refs[0]); },
    d => { d.bindings[0].itemIndex = 7; }, d => { d.bindings[0].skillId = 'unknown'; },
    d => { d.bindings[0].skillId = 'mixed'; d.bindings[0].itemIndex = 1; },
    d => { for (const key of ['a', 'b', 'c']) addSource(d, key); },
  ]) {
    const data = pack();
    mutate(data);
    assert.throws(() => createEvidence(data), { name: 'TypeError', message: 'INVALID_EVIDENCE_PACK' });
  }
});

test('explicit demo pack uses all 43 public teaching notes, never an independent citation', async () => {
  const { demoPack } = await import('../server/public-pack.mjs');
  const course = JSON.parse(readFileSync(new URL('../data/courses.json', import.meta.url), 'utf8'));
  const demo = demoPack(course);
  const resolve = createEvidence(demo);
  assert.equal(demo.bindings.length, 43);
  const ids = new Set();
  for (const skill of [...course.skills, { id: 'mixed', title: '종합', items: [course.integrative] }]) {
    for (const [itemIndex, item] of skill.items.entries()) {
      const request = { ...query, skillId: skill.id, itemIndex };
      const [evidence] = resolve(request);
      assert.equal(evidence.text, item.answer);
      assert.ok(evidence.title.startsWith('연습용 해설'));
      assert.ok(evidence.title.includes(skill.title));
      assert.ok(evidence.locator.includes(skill.id + '/' + itemIndex));
      ids.add(evidence.id);
      assert.deepEqual(resolve({ ...request, groups: ['outside'] }), []);
      assert.deepEqual(resolve({ ...request, now: Date.UTC(2030, 0, 1) }), []);
    }
  }
  assert.equal(ids.size, 43);
  assert.throws(() => demoPack({ ...course, skills: course.skills.slice(1) }), /INVALID_DEMO_COURSE/);
  assert.throws(() => demoPack({ ...course, integrative: undefined }), /INVALID_DEMO_COURSE/);
});
