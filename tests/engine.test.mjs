import { test } from 'node:test';
import assert from 'node:assert/strict';
import course from '../data/courses.json' with {type:'json'};
import {
  IDS, DIAG, FINAL, validateCourse, initial, itemOf,
  dueIds, ready, suggestion, transition, present
} from '../src/engine.mjs';

const NOW = Date.UTC(2026, 0, 1);
const DAY = 86400000;
const draft = 'private learner draft';
const step = (state, action, context={}) =>
  transition(state, typeof action==='string' ? {type:action} : action, {course,now:NOW,...context});
const submit = (state,verdict='correct',now=NOW) =>
  step(state,{type:'submit',answer:draft},{now,grade:{verdict,citations:['source1']}});
const offline = (state,answer=draft) => step(state,{type:'submit',answer},{self:true});
const mark = (state,matches) => step(state,{type:'mark',matches},{self:true});
const all = state => itemOf(course,state.current).criteria.map((_,i)=>i);
const choose = (state,id='width',now=NOW) => step(state,{type:'choose',id},{now});
const map = (target=4) => step(initial(target),'skipDiagnosis');
const view = (state,self=false) => present(state,course,NOW,self);
const noTeaching = state => {
  const v=view(state);
  assert.equal('batch' in v,false);
  assert.equal('current' in v,false);
  assert.doesNotMatch(JSON.stringify(v),/private learner draft|"(answer|solution|probe|criteria|references)":/);
};

test('course has six ordered skills, distinct prompts, valid sources and all roles',()=>{
  assert.equal(validateCourse(course),course);
  assert.deepEqual(IDS,['width','stack','parallel','cell','row','timing']);
  const items=[...course.skills.flatMap(x=>x.items),course.integrative];
  assert.equal(new Set(items.map(x=>x.q)).size,43);
  assert.equal(course.integrative.kind,'integrative');
  assert.equal(course.skills.filter(x=>x.track==='HBM').length,3);
  assert.equal(course.skills.filter(x=>x.track==='Conventional DRAM').length,3);
  for(const change of [
    d=>d.skills[0].sources.push('missing'),
    d=>d.skills[0].items.pop(),
    d=>d.skills[1].items[2].kind='edge',
    d=>d.integrative.probe+='?',
    d=>d.skills[3].items[0].criteria=[]
  ]){
    const d=structuredClone(course);
    change(d);
    assert.throws(()=>validateCourse(d));
  }
});

test('diagnosis withholds marks and advice until all four questions are answered',()=>{
  let s=initial();
  assert.equal(DIAG.length,4);
  for(const [i,id] of DIAG.entries()){
    assert.equal(s.current.id,id);
    assert.equal(s.phase,'diagnosis');
    noTeaching(s);
    assert.equal(s.log.length,0);
    assert.ok(IDS.every(key=>s.skills[key].diag===null));
    const prev=s;
    s=submit(s,['correct','incorrect','partial','correct'][i]);
    assert.equal(prev.rev,i);
    assert.equal(s.rev,i+1);
    assert.ok(!JSON.stringify(s).includes(draft));
  }
  assert.equal(s.phase,'map');
  assert.ok(IDS.every(id=>s.skills[id].level===0));
  assert.deepEqual(s.skills.width.checks,[0]);
  assert.equal(s.skills.cell.diag,'incorrect');
  assert.equal(s.skills.stack.diag,null);
  assert.ok(['cell','row'].includes(suggestion(s,NOW)));
});

test('offline marking reveals only the current draft to its owner and erases it on marking',()=>{
  let s=initial();
  for(const [i,id] of DIAG.entries()){
    noTeaching(s);
    assert.equal(view(s,true).active.criteria,undefined);
    s=i===1 ? step(s,'unknown') : offline(s,draft+' '+id);
  }
  for(const id of DIAG.filter((_,i)=>i!==1)){
    assert.equal(s.phase,'mark');
    noTeaching(s);
    const v=view(s,true);
    assert.equal(v.active.answer,draft+' '+id);
    assert.deepEqual(v.active.criteria,itemOf(course,s.current).criteria);
    assert.equal(v.active.solution,undefined);
    assert.equal(JSON.stringify(v).split(draft).length,2);
    assert.throws(()=>step(s,{type:'mark',matches:all(s)}));
    s=mark(s,all(s));
    assert.equal(JSON.stringify(s).includes(draft+' '+id),false);
  }
  assert.equal(s.phase,'map');
  assert.equal(s.skills[DIAG[1]].diag,'incorrect');
  assert.equal(JSON.stringify(s).includes(draft),false);
  s=offline(choose(s));
  noTeaching(s);
  s=mark(s,[0]);
  assert.equal(s.phase,'practice');
  assert.equal(s.current.last,'partial');
  assert.equal(view(s,true).active.probe,itemOf(course,s.current).probes[1]);
  assert.ok(!JSON.stringify(s).includes(draft));
});

test('two independent items are required, including recall, without double counting repeats',()=>{
  let s=step(map(),{type:'settings',target:4,difficulty:'easy'});
  s=choose(s);
  assert.notEqual(s.current.i,2);
  const first=s.current.i;
  s=submit(s);
  assert.deepEqual(s.skills.width.checks,[first]);
  assert.equal(s.skills.width.level,0);
  s=step(s,'next');
  assert.equal(s.current.i,2);
  // Replaying a previously credited item must not provide a second check.
  const repeat=structuredClone(s);
  repeat.current.i=first;
  const afterRepeat=submit(repeat);
  assert.deepEqual(afterRepeat.skills.width.checks,[first]);
  assert.equal(afterRepeat.skills.width.level,0);
  assert.equal(afterRepeat.feedback.credited,false);
  const noRecall=structuredClone(s);
  noRecall.current.i=3;
  assert.equal(submit(noRecall).skills.width.level,0);
  s=submit(s);
  assert.equal(s.skills.width.level,1);
  assert.deepEqual(s.skills.width.checks,[]);
  assert.equal(s.feedback.delta,1);
});

test('partial answer narrows the question; assisted success earns no independent check',()=>{
  const a=choose(map());
  const b=submit(a,'partial');
  assert.equal(b.phase,'practice');
  assert.equal(b.done,0);
  assert.equal(b.current.assisted,true);
  assert.equal(view(b).active.probe,itemOf(course,a.current).probe);
  assert.equal(view(b).active.solution,undefined);
  assert.throws(()=>choose(b,'stack'));
  const c=submit(b);
  assert.equal(c.phase,'feedback');
  assert.equal(c.feedback.clean,false);
  assert.deepEqual(c.skills.width.checks,[]);
  assert.equal(c.skills.width.misses,1);
  const refs=[
    {id:'source1',title:'Allowed',revision:'r1',locator:'p. 5',text:'secret excerpt'},
    {id:'source2',title:'Other',revision:'r2',locator:'p. 6'}
  ];
  assert.equal(view(c).active.solution,undefined);
  const explained=step(c,'explain');
  assert.equal(explained.skills.width.blocked,true);
  const v=present(explained,course,NOW,false,refs);
  assert.deepEqual(v.active.references,[{title:'Allowed',scope:'r1 · p. 5'}]);
  assert.doesNotMatch(JSON.stringify(v),/secret excerpt|private learner draft|Other/);
});

test('revealing or failing twice gives a new angle without immediate credit',()=>{
  const first=choose(map());
  for(const f of [step(first,'reveal'),submit(submit(first,'incorrect'),'incorrect')]){
    assert.equal(f.phase,'feedback');
    assert.equal(view(f).active.solution,itemOf(course,first.current).answer);
    assert.equal(f.skills.width.blocked,true);
    const retry=step(f,'next');
    assert.equal(retry.current.mode,'retest');
    assert.equal(retry.current.id,'width');
    assert.notEqual(retry.current.i,first.current.i);
    const result=submit(retry);
    assert.deepEqual(result.skills.width.checks,[]);
    assert.equal(result.feedback.clean,false);
    assert.equal(result.skills.width.blocked,false);
  }
});

test('a review becomes due by date or interleaving and a miss lowers the level only once',()=>{
  const s=submit(step(submit(choose(map())),'next'));
  assert.equal(s.skills.width.level,1);
  assert.deepEqual(dueIds(s,NOW+DAY-1),[]);
  assert.deepEqual(dueIds(s,NOW+DAY),['width']);
  const later=structuredClone(s);
  later.done+=6;
  assert.deepEqual(dueIds(later,NOW),['width']);
  assert.equal(step(later,'next').current.mode,'review');
  const now=NOW+DAY;
  const review=step(s,'next',{now});
  assert.equal(review.current.mode,'review');
  const correct=submit(review,'correct',now);
  assert.equal(correct.skills.width.due,now+DAY);
  const failed=submit(review,'incorrect',now);
  assert.equal(failed.skills.width.level,0);
  assert.equal(failed.current.lowered,true);
  const retried=submit(failed,'partial',now);
  assert.equal(retried.feedback.delta,-1);
  assert.equal(retried.skills.width.level,0);
  assert.equal(step(retried,'next',{now}).current.mode,'retest');
  assert.deepEqual(retried.skills.width.checks,[]);
});

test('level five requires an unaided edge-case explanation and recall',()=>{
  const s=map(5);
  s.skills.width.level=4;
  s.skills.width.checks=[3];
  const recall=choose(s);
  assert.equal(recall.current.i,2);
  const res=submit(recall);
  assert.equal(res.skills.width.level,4);
  const edge=step(res,'next');
  assert.equal(edge.current.i,4);
  const assisted=submit(submit(edge,'partial'));
  assert.equal(assisted.skills.width.level,4);
  const clean=submit(edge);
  assert.equal(clean.skills.width.level,5);
});

test('rotation stays playable after every other candidate has been credited',()=>{
  for(const [level,blocked] of [[0,2],[4,4]]){
    const enrolled=map(5);
    enrolled.skills.width.level=level;
    let s=choose(enrolled);
    let last;
    for(let i=0;i<16;i++){
      assert.ok(itemOf(course,s.current),'no available item at level '+level+', turn '+i);
      assert.notEqual(s.current.i,last);
      last=s.current.i;
      if(last===blocked) s=submit(s,'partial');
      s=submit(s);
      assert.equal(s.skills.width.level,level);
      s=step(s,'next');
    }
    for(let i=0;i<8 && s.skills.width.level===level;i++){
      s=submit(s);
      if(s.skills.width.level===level) s=step(s,'next');
    }
    assert.equal(s.skills.width.level,level+1);
  }
});

function reachExam(state,self=false){
  let s=state;
  let reviews=0;
  for(let i=0;i<400;i++){
    if(s.phase==='map'){
      if(ready(s) && !dueIds(s,NOW).length){
        assert.ok(reviews>0 || state.phase==='map');
        return step(s,'final');
      }
      s=choose(s,suggestion(s,NOW));
    } else if(s.phase==='feedback'){
      s=step(s,'next');
    } else if(s.phase==='mark'){
      assert.ok(self);
      s=mark(s,all(s));
    } else {
      assert.ok(['diagnosis','practice'].includes(s.phase));
      assert.ok(itemOf(course,s.current));
      if(s.current.mode==='review') reviews++;
      s=self ? offline(s) : submit(s);
    }
  }
  assert.fail('Exam not reached in 400 actions');
}

function exam(s,missed=null,self=false){
  assert.equal(s.phase,'final');
  assert.equal(FINAL.length,7);
  assert.deepEqual(new Set(FINAL),new Set([...IDS,'mixed']));
  const oldLog=structuredClone(s.log);
  for(const id of FINAL){
    assert.equal(s.current.id,id);
    assert.equal(s.current.mode,'final');
    assert.equal(itemOf(course,s.current).kind,id==='mixed'?'integrative':'final');
    assert.deepEqual(s.log,oldLog);
    noTeaching(s);
    assert.throws(()=>step(s,'reveal'));
    s=self ? offline(s) : submit(s,id===missed?'partial':'correct');
  }
  if(self) for (const id of FINAL){
    noTeaching(s);
    s=mark(s,id===missed?[0]:all(s));
  }
  assert.equal(JSON.stringify(s).includes(draft),false);
  return s;
}

test('complete both targets through normal transitions with live grading and offline marking',()=>{
  for(const target of [4,5]) for(const self of [false,true]){
    const start=reachExam(initial(target),self);
    assert.ok(IDS.every(id=>start.skills[id].level>=target));
    const done=exam(start,null,self);
    assert.equal(done.phase,'complete');
    assert.deepEqual(done.finalMisses,[]);
    assert.ok(done.log.length<=96);
  }
});

test('a failed single-skill or mixed final reopens practice and permits a later pass',()=>{
  const start=reachExam(initial());
  for(const missed of ['row','mixed']){
    const failed=exam(start,missed);
    assert.equal(failed.phase,'map');
    assert.deepEqual(failed.finalMisses,[missed]);
    assert.equal(ready(failed),false);
    assert.throws(()=>step(failed,'final'));
    if(missed==='row') assert.equal(failed.skills.row.level,3);
    assert.equal(exam(reachExam(failed)).phase,'complete');
  }
});

test('reject malformed actions, invalid marks, stale course versions and invalid phase transitions',()=>{
  const s=initial();
  for(const action of ['other','reveal','next','final',{type:'submit',answer:' '},
    {type:'submit',answer:'x'.repeat(4001)},{type:'choose',id:'row'}]){
    assert.throws(()=>step(s,action,{self:true}));
  }
  assert.throws(()=>step(s,{type:'submit',answer:'x'},{grade:{verdict:'unknown'}}));
  assert.throws(()=>step({...s,version:'old'},'unknown'));
  assert.throws(()=>step(s,'unknown',{now:NaN}));
  assert.throws(()=>step(map(),'final'));
  assert.throws(()=>step(map(),{type:'settings',target:6,difficulty:'auto'}));
  assert.throws(()=>choose(map(),'missing'));
  const pending=offline(choose(map()));
  for(const matches of [[-1],[0,0],[0.1],['0'],[99],null]) {
    assert.throws(()=>mark(pending,matches));
  }
  const reset=step(pending,'reset');
  assert.equal(reset.phase,'diagnosis');
  assert.equal(reset.rev,pending.rev+1);
  assert.ok(!JSON.stringify(reset).includes(draft));
});

test('review intervals increase by level and an overdue review takes priority over graduation',()=>{
  for(const [level,days] of [[1,1],[2,3],[3,7],[4,14],[5,30]]){
    const s=map(5);
    const k=s.skills.stack;
    k.level=level-1;
    k.checks=[4];
    const promoted=submit(choose(s,'stack'));
    assert.equal(promoted.skills.stack.level,level);
    assert.equal(promoted.skills.stack.due,NOW+days*DAY);
    assert.equal(promoted.skills.stack.after,promoted.done+6);
  }
  const s=map();
  for(const x of Object.values(s.skills)) x.level=4;
  s.skills.timing.due=NOW;
  assert.ok(ready(s));
  assert.equal(suggestion(s,NOW),'timing');
  assert.throws(()=>step(s,'final'));
  const reviewed=submit(choose(s,'timing'));
  assert.equal(step(reviewed,'final').phase,'final');
});

test('changing the goal after completion preserves earned levels and reopens only unfinished work',()=>{
  const done=exam(reachExam(initial(4)));
  const higher=step(done,{type:'settings',target:5,difficulty:'hard'});
  assert.deepEqual(higher.skills,done.skills);
  assert.equal(higher.phase,ready(higher)?'complete':'map');
  assert.throws(()=>step(higher,{type:'settings',target:4,difficulty:'unsupported'}));
});
