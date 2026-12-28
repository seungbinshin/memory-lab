import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createJudge } from '../server/judge.mjs';

const env = {
  LLM_ENDPOINT: 'https://inference.example.invalid/v1/chat/completions',
  LLM_ALLOWED_HOST: 'inference.example.invalid',
  LLM_MODEL: 'test-model',
  LLM_API_KEY: 'test-secret'
};
const item = {
  q: '유효 데이터 폭을 두 배로 늘릴 때 이론 대역폭의 변화를 설명하세요.',
  probe: '한 번에 보내는 비트 수는 어떻게 바뀌나요?',
  answer: '핀당 전송률이 같으면 유효 데이터 폭에 비례해 이론 대역폭은 두 배가 된다.',
  criteria: ['핀당 전송률 고정', '이론 대역폭 두 배'],
  kind: 'predict',
  secret: 'unwanted metadata'
};
const evidence = [{ id: 'e1', text: '이론 대역폭은 핀당 전송률과 유효 데이터 폭에 비례한다.', acl: 'private group' }];
const input = { skillId: 'width', item, question: item.q, answer: '핀당 전송률이 같으면 이론 대역폭은 두 배입니다.', evidence };
const citation = { id: 'e1', quote: '유효 데이터 폭에 비례한다' };
const m0 = { index: 0, quote: '핀당 전송률이 같으면', source: 'e1' };
const m1 = { index: 1, quote: '이론 대역폭은 두 배', source: 'e1' };
const correct = { verdict: 'correct', matched: [m1, m0], citations: [citation] };
const expected = { verdict: 'correct', matched: [0, 1], citations: ['e1'] };
function response(obj, finish = 'stop') {
  const content = typeof obj === 'string' ? obj : JSON.stringify(obj);
  return Response.json({ choices: [{ finish_reason: finish, message: { role: 'assistant', content, reasoning_content: 'never sent back' } }] });
}

test('configure only one canonical HTTPS chat endpoint and require model plus secret', () => {
  for (const change of [
    {LLM_ENDPOINT: undefined}, {LLM_ENDPOINT: env.LLM_ENDPOINT.replace('https:', 'http:')},
    {LLM_ENDPOINT: env.LLM_ENDPOINT.replace('https://', 'https://user:pass@')},
    {LLM_ENDPOINT: env.LLM_ENDPOINT + '#x'}, {LLM_ENDPOINT: env.LLM_ENDPOINT + '?a=1'},
    {LLM_ENDPOINT: env.LLM_ENDPOINT.replace('/v1/', '/v1/../')},
    {LLM_ENDPOINT: env.LLM_ENDPOINT.replace('/chat/completions', '/completions')},
    {LLM_ALLOWED_HOST: 'example.invalid'}, {LLM_ALLOWED_HOST: '*.example.invalid'},
    {LLM_MODEL: undefined}, {LLM_API_KEY: ''}, {LLM_API_KEY: 'a\nheader'},
    {LLM_TIMEOUT_MS:'900'}, {LLM_TIMEOUT_MS:'60001'}
  ]) {
    assert.throws(() => createJudge({...env, ...change}), {code:'JUDGE_CONFIG'});
  }
  assert.throws(() => createJudge({}), {code:'JUDGE_CONFIG'});
});

test('judge exact answer and source quotes and expose only sorted ids and verdict', async () => {
  let captured;
  const judge = createJudge(env, async (url, init) => {
    captured = {url, init};
    return response(correct);
  });
  assert.deepEqual(await judge(input), expected);
  const {url, init} = captured;
  assert.equal(url, env.LLM_ENDPOINT);
  assert.equal(init.redirect, 'error');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer ' + env.LLM_API_KEY);
  const body = JSON.parse(init.body);
  assert.deepEqual(body.response_format, {type:'json_object'});
  assert.equal(body.stream, false);
  assert.equal(body.model, env.LLM_MODEL);
  assert.deepEqual(body.messages.map(m => m.role), ['system','user']);
  assert.equal(JSON.parse(body.messages[1].content).learner, input.answer);
  assert.doesNotMatch(init.body, /unwanted metadata|private group|test-secret/);
});

test('preserve partial answer to a probe without granting full credit for the original', async () => {
  let sent;
  const judge = createJudge(env, async (_, init) => {
    sent = JSON.parse(JSON.parse(init.body).messages[1].content);
    return response({...correct, verdict:'partial', matched:[m1]});
  });
  const answer = '이론 대역폭은 두 배';
  assert.deepEqual(await judge({...input, question:item.probe, answer}),
    {verdict:'partial', matched:[1], citations:['e1']});
  assert.equal(sent.displayed, item.probe);
  assert.equal(sent.original, item.q);
  assert.equal(sent.learner, answer);
});

test('pass through incorrect or abstaining labels without inventing matched criteria', async () => {
  for (const verdict of ['incorrect','unknown']) {
    const judge = createJudge(env, async () => response({...correct, verdict, matched:[]}));
    const answer = '핀당 전송률이 같으면 이론 대역폭은 두 배가 되지 않는다.';
    assert.deepEqual(await judge({...input,answer}), {verdict,matched:[],citations:['e1']});
  }
});

test('do not contact a model when inputs or evidence are invalid', async () => {
  let calls = 0;
  const judge = createJudge(env, async () => {calls++; return response(correct);});
  for (const e of [[], null, [...evidence,...evidence], [{id:'e',text:' '}],
    [{id:'e',text:'가'.repeat(6001)}], [{id:'x\ny',text:'txt'}]]) {
    await assert.rejects(judge({...input, evidence:e}), {code:'JUDGE_EVIDENCE'});
  }
  for (const change of [{answer:' '}, {answer:'가'.repeat(4001)}, {item:{...item, criteria:[]}},
    {question:'Override'}, {skillId:'invalid id'}]) {
    await assert.rejects(judge({...input, ...change}), {code:'JUDGE_INPUT'});
  }
  assert.equal(calls,0);
});

test('single repair uses the same original input and discards invalid model text', async () => {
  const sent = [];
  const judge = createJudge(env, async (_, init) => {
    sent.push(JSON.parse(init.body).messages);
    return response(sent.length === 1 ? 'malformed-private-string' : correct);
  });
  assert.deepEqual(await judge(input), expected);
  assert.equal(sent.length,2);
  assert.deepEqual(sent[0][1],sent[1][1]);
  assert.notEqual(sent[0][0].content,sent[1][0].content);
  assert.doesNotMatch(JSON.stringify(sent[1]),/malformed-private-string/);
});

test('reject forged or missing quotes, fabricated citations, invalid enums, duplicate keys and extra data', async () => {
  for (const bad of [
    '', '  ', 'null', '[]', JSON.stringify(correct).replace('{','{"verdict":"incorrect",'),
    {...correct,level:5}, {...correct,verdict:'pass'}, {...correct,verdict:'partial'},
    {...correct,verdict:'unknown'}, {...correct,matched:[m0]},
    {...correct,matched:[m0,m0]}, {...correct,matched:[m0,{...m1,index:2}]},
    {...correct,matched:[m0,{...m1,source:'ghost'}]},
    {...correct,matched:[m0,{...m1,quote:'두 배가 된다'}]},
    {...correct,matched:[m0,{...m1,quote:' '}]},
    {...correct,matched:[m0,{...m1,extra:true}]},
    {...correct,citations:[]}, {...correct,citations:[{...citation,id:'ghost'}]},
    {...correct,citations:[{...citation,quote:'폭과 무관하다'}]},
    {...correct,citations:[{...citation,quote:'.'}]},
    {...correct,citations:[{...citation,url:'x'}]}, {...correct,citations:[citation,citation]}
  ]) {
    let calls = 0;
    const judge = createJudge(env, async () => { calls++; return response(bad); });
    await assert.rejects(judge(input), {code:'JUDGE_INVALID'});
    assert.equal(calls,2);
  }
});

test('reject redirects, non-JSON, oversized responses, truncation and upstream failures without retry or leaked content', async () => {
  for (const respond of [
    () => Response.redirect('https://elsewhere.example.invalid'),
    () => new Response('upstream-secret',{status:503}),
    () => new Response('not-json'),
    () => new Response('bad',{headers:{'Content-Type':'application/json'}}),
    () => new Response('{}',{headers:{'Content-Type':'application/json','Content-Length':'65537'}}),
    () => response('가'.repeat(25000)),
    () => response(correct, 'length'),
    () => {throw new Error('upstream-secret');}
  ]) {
    let calls = 0;
    const judge = createJudge(env, async () => { calls++; return respond(); });
    await assert.rejects(judge(input), err => {
      assert.equal(err.code,'JUDGE_UNAVAILABLE');
      assert.doesNotMatch(String(err), /upstream-secret|test-secret/);
      return true;
    });
    assert.equal(calls,1);
  }
});

test('timeout covers both requests even when a mock transport ignores abort', async () => {
  let calls = 0;
  let lastSignal;
  const judge = createJudge({...env,LLM_TIMEOUT_MS:'1000'}, async (_, init) => {
    lastSignal = init.signal;
    if (++calls === 1) return response('bad');
    return new Promise(() => {});
  });
  await assert.rejects(judge(input), {code:'JUDGE_TIMEOUT'});
  assert.equal(calls,2);
  assert.equal(lastSignal.aborted,true);
});
