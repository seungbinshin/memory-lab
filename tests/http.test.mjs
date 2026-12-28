// Ephemeral loopback only. The model transport is always a test double.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pilot } from '../server/http.mjs';
import { createJudge } from '../server/judge.mjs';
import { course } from '../tools/render.mjs';

const draft = 'DRAFT-ONLY 학습자 작성 문장';
const ref = {
  id: 'approved-1', text: 'RESTRICTED-BODY 강의 본문', title: '근거 제목 A',
  revision: 'r1', locator: '§7'
};
const other = { ...ref, id: 'approved-2', text: 'UNUSED-BODY 미인용', title: '근거 제목 B' };
const submit = { type: 'submit', answer: draft };
const mark = verdict => ({ verdict, matched: [], citations: [ref.id] });
const env = {
  LLM_ENDPOINT: 'https://model.example.invalid/v1/chat/completions',
  LLM_ALLOWED_HOST: 'model.example.invalid', LLM_MODEL: 'test', LLM_API_KEY: 'key-only-for-test'
};
function grants(principal = 'pilot-a') {
  return {
    identity: { principal, groups: ['approved'] }, pack: { version: 1 },
    refs: () => [ref, other], missing: () => []
  };
}

async function listen(t, options = {}) {
  const server = pilot(options.offline ? {} : {
    dbPath: ':memory:', access: grants(), judge: async () => mark('correct'), ...options
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const stop = async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
  };
  t.after(stop);
  const base = 'http://127.0.0.1:' + server.address().port;
  const headers = { 'x-memory-lab':'1' };
  const request = async (path, options, status) => {
    const res = await fetch(base + path, options);
    const text = await res.text();
    assert.equal(res.status, status, text.slice(0, 160));
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return path === '/' && status === 200 ? text : JSON.parse(text);
  };
  const state = (status = 200) => request('/api/state', { headers }, status);
  const post = (rev, action, status = 200, changes = {}) => request('/api/turn', {
    method:'POST', headers:{ ...headers, origin:base, 'content-type':'application/json', ...changes },
    body: JSON.stringify({rev, action})
  }, status);
  return { request, post, state, stop };
}

function hidden(value, strings = []) {
  const text = JSON.stringify(value);
  for (const token of [draft, ref.text, other.text, env.LLM_API_KEY, ...strings]) {
    assert.equal(text.includes(token), false, 'restricted field unexpectedly present');
  }
}

test('remote page and in-progress diagnosis hide source text, solutions and drafts with the real adapter', async t => {
  const current = course.skills[0].items[0];
  const answer = current.criteria.map((_, i) => '단서' + i).join(' ') + ' ' + draft;
  let sent;
  const judge = createJudge(env, async (_url, options) => {
    sent = JSON.parse(JSON.parse(options.body).messages[1].content);
    const content = JSON.stringify({
      verdict:'correct',
      matched: current.criteria.map((_, index) => ({index, quote:'단서' + index, source:ref.id})),
      citations:[{id:ref.id,quote:'강의 본문'}]
    });
    return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant', content}}]});
  });
  const api = await listen(t, {judge});
  const hiddenFields = [current.answer, current.probe, ...current.criteria, ref.title, ref.id];
  const page = await api.request('/', {}, 200);
  hidden(page, hiddenFields);
  const before = await api.state();
  assert.equal(before.self, false);
  assert.equal(before.active.q, current.q);
  hidden(before, hiddenFields);
  const after = await api.post(before.rev, {type:'submit',answer});
  assert.equal(after.rev, before.rev + 1);
  assert.equal(after.cursor, 1);
  assert.equal(after.active.id, 'cell');
  assert.equal(after.skills.width.diag, null);
  assert.equal(Object.hasOwn(after, 'batch'), false);
  assert.deepEqual(after, await api.state());
  hidden(after, hiddenFields);
  assert.equal(sent.learner, answer);
  assert.deepEqual(sent.criteria, current.criteria);
  assert.deepEqual(sent.evidence, [ref,other].map(({id,text}) => ({id,text})));
});

test('successful practice keeps solution, rubric and cited metadata hidden until explanation is requested', async t => {
  const questions = [];
  const api = await listen(t, {judge: async ({question}) => {
    questions.push(question);
    return mark(questions.length === 1 ? 'partial' : 'correct');
  }});
  const map = await api.post(0, {type:'skipDiagnosis'});
  const q = await api.post(map.rev, {type:'choose', id:'width'});
  const item = course.skills[0].items[q.active.i];
  const probe = await api.post(q.rev, submit);
  assert.equal(probe.phase, 'practice');
  assert.equal(probe.active.probe, item.probe);
  hidden(probe, [item.answer, ...item.criteria, ref.title, other.title]);
  const done = await api.post(probe.rev, submit);
  assert.deepEqual(questions, [item.q, item.probe]);
  assert.equal(done.phase, 'feedback');
  assert.equal(done.feedback.clean, false);
  hidden(done, [item.answer, ...item.criteria, ref.title, other.title]);
  const explained = await api.post(done.rev, {type:'explain'});
  assert.equal(explained.active.solution, item.answer);
  assert.deepEqual(explained.active.criteria, item.criteria);
  assert.deepEqual(explained.active.references, [{title:ref.title, scope:'r1 · §7'}]);
  hidden(explained, [other.title]);
});

test('clients cannot self-mark, supply grade or change authentication or evidence', async t => {
  let calls = 0;
  const api = await listen(t, {judge: async () => {calls++; return mark('correct');}});
  const before = await api.state();
  for (const action of [
    {type:'mark',matches:[0,1]}, {...submit,grade:mark('correct')}, {...submit,self:true},
    {...submit,principal:'admin'}, {...submit,evidence:[ref]}, {...submit,skillId:'row'},
    {...submit,answer:'  '}, {...submit,answer:'가'.repeat(4001)}, {type:'reveal'}, {type:'final'}, {type:'explain'}
  ]) await api.post(0, action, 400);
  await api.post(0, submit, 403, {origin:'https://elsewhere.example.invalid'});
  await api.post(0, submit, 403, {origin:''});
  await api.post(0, submit, 403, {'content-type':'text/plain'});
  await api.post(0, submit, 404, {'x-memory-lab':'0'});
  await api.request('/api/state', {}, 404);
  assert.equal(calls,0);
  assert.deepEqual(await api.state(), before);
});

test('unavailable model, abstention, or revoked access leaves the same revision and draft-free state', async t => {
  const access = grants();
  let deny = false, noRefs = false, calls = 0;
  access.missing = () => deny ? [{id:'width',i:0}] : [];
  access.refs = () => noRefs ? [] : [ref];
  const api = await listen(t, {access, judge: async () => {
    calls++;
    if (calls === 1) throw new Error(draft);
    if (calls === 2) return mark('unknown');
    deny = true;
    return mark('correct');
  }});
  const before = await api.state();
  noRefs = true;
  hidden(await api.post(0, submit, 403));
  noRefs = false;
  deny = true;
  hidden(await api.state(403));
  hidden(await api.post(0, submit, 403));
  assert.equal(calls,0);
  deny = false;
  hidden(await api.post(0, submit, 503));
  assert.deepEqual(await api.state(), before);
  hidden(await api.post(0, submit, 422));
  assert.deepEqual(await api.state(), before);
  hidden(await api.post(0, submit, 403));
  deny = false;
  assert.equal(calls,3);
  assert.deepEqual(await api.state(), before);
});

test('concurrent and stale duplicates cannot commit twice and reset keeps a monotonic revision', async t => {
  let calls = 0;
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const api = await listen(t, {judge: async () => {
    calls++;
    started.resolve();
    await release.promise;
    return mark('correct');
  }});
  const initial = await api.state();
  const primary = api.post(initial.rev, submit);
  await Promise.race([started.promise, primary.then(() => assert.fail('grader was bypassed'))]);
  try {
    await api.post(initial.rev, submit, 409);
  } finally {
    release.resolve();
  }
  const after = await primary;
  assert.equal(after.rev,1);
  await api.post(0, submit, 409);
  const reset = await api.post(after.rev, {type:'reset'});
  assert.deepEqual(reset, {...initial,rev:2});
  await api.post(1, submit, 409);
  assert.equal(calls,1);
});

test('SQLite restores a private session for the same identity and does not persist a raw answer', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-lab-http-'));
  const dbPath = join(dir,'pilot.db');
  try {
    const first = await listen(t,{dbPath});
    const progress = await first.post(0, submit);
    await first.stop();
    assert.equal(readFileSync(dbPath).includes(Buffer.from(draft)), false);
    const second = await listen(t,{dbPath});
    assert.deepEqual(await second.state(), progress);
    await second.stop();
    const different = await listen(t,{dbPath,access:grants('pilot-b')});
    const fresh = await different.state();
    assert.equal(fresh.rev,0);
    assert.equal(fresh.cursor,0);
    await different.stop();
  } finally {
    rmSync(dir, {recursive:true,force:true});
  }
});

test('offline pilot has no grading API and partial server configuration fails closed', async t => {
  assert.throws(() => pilot({access:grants(),dbPath:':memory:'}),/PILOT_CONFIG/);
  assert.throws(() => pilot({judge:async () => mark('correct')}),/PILOT_CONFIG/);
  const api = await listen(t,{offline:true});
  await api.state(404);
  await api.post(0, submit, 404);
});

test('the follow-up sent to the judge is the approved question for the missing criterion',async t=>{
  let sent=[];
  const judge=createJudge(env,async (_url,options)=>{
    const data=JSON.parse(JSON.parse(options.body).messages[1].content);
    sent.push(data.displayed);
    const content=JSON.stringify({
      verdict:'partial',matched:[{index:0,quote:'단서',source:ref.id}],
      citations:[{id:ref.id,quote:'강의 본문'}]
    });
    return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content}}]});
  });
  const api=await listen(t,{judge});
  const map=await api.post(0,{type:'skipDiagnosis'});
  const q=await api.post(map.rev,{type:'choose',id:'width'});
  const item=course.skills[0].items[q.active.i];
  const a=await api.post(q.rev,{type:'submit',answer:'단서'});
  assert.equal(a.active.probe,item.probes[1]);
  assert.equal(a.active.solution,undefined);
  const b=await api.post(a.rev,{type:'submit',answer:'단서'});
  assert.deepEqual(sent,[item.q,item.probes[1]]);
  assert.equal(b.phase,'feedback');
  assert.equal(b.active.solution,item.answer);
  assert.equal(b.feedback.refs,undefined);
  assert.equal(b.skills.width.level,0);
});
