import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initial,transition,present,itemOf,validateCourse} from '../src/engine.mjs';
import {course,render} from '../tools/render.mjs';
import {privateCourse} from '../server/course.mjs';
import {pilot} from '../server/http.mjs';
import {loadPack} from '../server/pack.mjs';
import {once} from 'node:events';
const now=Date.UTC(2027,0,1);
const ctx={now,course};
test('60 signed-off prompts target only the missing criterion in every practice item',()=>{
  const questions=new Set();
  for(const skill of course.skills) for(const i of [1,2,3,4,5]) {
    const s=transition(initial(),{type:'skipDiagnosis'},ctx);
    const q=transition(s,{type:'choose',id:skill.id},ctx);
    q.current.i=i;
    const item=itemOf(course,q.current);
    for(const missing of [0,1]) {
      const res=transition(q,{type:'submit',answer:'test'},{...ctx,grade:{verdict:'partial',matched:[1-missing]}});
      const v=present(res,course,now,false);
      assert.equal(v.active.probe,item.probes[missing]);
      assert.equal(v.active.solution,undefined);
      assert.equal(v.active.criteria,undefined);
      questions.add(v.active.probe);
    }
  }
  assert.equal(questions.size,60);
});
test('offline and server HTML exclude private bank, demos decline private bank, selected API returns only the current prompt',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'memory-private-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'course.json');
  const altered=structuredClone(course);
  altered.skills[0].items[0].q='PRIVATE-QUESTION?';
  altered.skills[0].items[0].answer='PRIVATE-ANSWER';
  writeFileSync(path,JSON.stringify(altered));
  for(const [mode,pack] of [['offline','demo'],['llm','demo'],['llm','']]){
    assert.throws(()=>privateCourse({LAB_MODE:mode,LAB_COURSE:path,LAB_EVIDENCE:pack}));
  }
  const selected=privateCourse({LAB_MODE:'llm',LAB_COURSE:path,LAB_EVIDENCE:'private'});
  assert.equal(selected.skills[0].items[0].q,'PRIVATE-QUESTION?');
  assert.doesNotMatch(render(true)+render(false),/PRIVATE-/);
  const server=pilot({course:selected,dbPath:':memory:',clock:()=>now,
    access:{identity:{},pack:{},missing:()=>[],refs:()=>[]},judge:()=>assert.fail()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  assert.doesNotMatch(await (await fetch(base)).text(),/PRIVATE-/);
  const json=await (await fetch(base+'/api/state',{headers:{'x-memory-lab':'1'}})).text();
  assert.match(json,/PRIVATE-QUESTION/);
  assert.doesNotMatch(json,/PRIVATE-ANSWER/);
});
test('full demo pack and single published example have distinct privileges',()=>{
  const env={LAB_GROUPS:'pilot',LAB_USER:'test',LAB_EVIDENCE:'demo'};
  assert.equal(loadPack(env,course).missing(now).length,0);
  assert.equal(loadPack({...env,LAB_EVIDENCE:new URL('../examples/evidence.example.json',import.meta.url)},course).missing(now).length,42);
  const broken=structuredClone(course);
  broken.skills[0].items[1].probes.pop();
  assert.throws(()=>validateCourse(broken));
});
