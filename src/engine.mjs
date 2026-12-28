// State transitions are shared by the offline client and the trusted Node process.
// Only the private offline version may accept self-assessed marks.
export const VERSION = '1.0';
export const IDS = ['width','stack','parallel','cell','row','timing'];
export const DIAG = ['width','cell','row','parallel'];
export const FINAL = ['cell','width','row','parallel','timing','stack','mixed'];
const DAY = 86400000;
const ensure = condition => { if (!condition) throw new Error('INVALID_ACTION'); };
export const itemOf = (data, key) => key.id === 'mixed' ? data.integrative :
  data.skills.find(x => x.id === key.id).items[key.i];

export const probeOf = (item,c) => item.probes?.[c.gap] || item.probe;

export function validateCourse(data) {
  ensure(data.skills.map(x=>x.id).join() === IDS.join());
  const label=(value,limit)=>typeof value==='string' && value.trim() && value.length<=limit;
  ensure(data.sources.every(x=>label(x.id,80) && label(x.title,300) && label(x.scope,1500)));
  const sources = new Set(data.sources.map(x=>x.id));
  ensure(sources.size === data.sources.length);
  for (const s of data.skills) {
    ensure(label(s.title,120) && label(s.track,80) && label(s.goal,600));
    ensure(s.sources.length && s.sources.every(id => sources.has(id)) && s.items.length === 7);
    ensure(s.items.map(y=>y.kind).join() === 'predict,scaffold,recall,apply,edge,transfer,final');
    ensure(new Set(s.items.map(y=>y.q)).size === 7);
  }
  ensure(data.integrative.kind==='integrative');
  for (const q of [...data.skills.flatMap(s=>s.items),data.integrative]) {
    ensure(label(q.answer,4000) && q.criteria.every(x=>label(x,600)));
    ensure(q.criteria.length >= 2 && q.criteria.length <= 6);
    if(q.probes) ensure(Array.isArray(q.probes) && q.probes.length===q.criteria.length);
    ensure([q.q,q.probe,...(q.probes||[])].every(x => label(x,2000) && x.split('?').length === 2 && x.endsWith('?')));
  }
  return data;
}

function key(id,i,mode) { return {id,i,mode,assisted:false,tries:0}; }
export function initial(target=4) {
  return {version:VERSION,rev:0,target,phase:'diagnosis',cursor:0,
    current:key(DIAG[0],0,'diagnosis'),skills:Object.fromEntries(IDS.map(id=>[id,{
      level:0,checks:[],history:[],due:0,after:0,diag:null,misses:0,blocked:false
    }])), batch:[],feedback:null,done:0,log:[],finalMisses:[],difficulty:'auto'};
}
export function dueIds(s,now) {
  return IDS.filter(id=>{
    const k=s.skills[id];
    return k.level>0 && ((k.due && k.due<=now) || (k.after && k.after<=s.done));
  }).sort((a,b)=>s.skills[a].due-s.skills[b].due);
}
export const ready = s => IDS.every(id=>s.skills[id].level>=s.target);
export function suggestion(s,now) {
  const priority = id => s.skills[id].level*10 + (s.skills[id].diag==='correct'?3:s.skills[id].diag?0:1);
  return dueIds(s,now)[0] || [...IDS].sort((a,b)=>priority(a)-priority(b))[0];
}
function practice(s,id,now,retest=false) {
  ensure(IDS.includes(id));
  const k=s.skills[id];
  const review=!retest && dueIds(s,now).includes(id);
  const base=review?[2,5,3,4,1]:(s.difficulty==='easy' || (s.difficulty==='auto' && !k.level && k.diag!=='correct'))?[1,2,3,5,4]:
    s.difficulty==='hard' || k.level>=3?[4,5,2,3,1]:[2,1,3,5,4];
  // Rotate cases. Avoid the three most recent prompts unless a check specifically needs one.
  const available=base.filter(i=>!k.checks.includes(i) && i!==k.history.at(-1));
  const fresh=available.filter(i=>!k.history.slice(-3).includes(i));
  let i=fresh[0] ?? available[0] ?? base.find(x=>x!==k.history.at(-1));
  if (k.level===4 && !k.checks.includes(4) && available.includes(4)) i=4;
  if (k.checks.length && !k.checks.includes(2) && available.includes(2)) i=2;
  s.current=key(id,i,review?'review':retest?'retest':'practice');
  s.phase='practice';
  s.feedback=null;
}
function schedule(s,k,now) {
  k.due=now + [1,1,3,7,14,30][k.level]*DAY;
  k.after=s.done+6;
}
function record(s,c,verdict,now) {
  s.log.unshift({id:c.id,i:c.i,mode:c.mode,verdict,at:now,assisted:c.assisted});
  s.log.length=Math.min(96,s.log.length);
}
function finishBatch(s,now) {
  const final=s.batch[0].mode==='final';
  for (const row of s.batch) {
    record(s,row,row.verdict,now);
    const k=s.skills[row.id];
    if (!final) {
      k.diag=row.verdict;
      if(row.verdict==='correct') k.checks=[0];
    } else if (row.verdict!=='correct') {
      s.finalMisses.push(row.id);
      const ids=row.id==='mixed'?['width','parallel','row']:[row.id];
      for(const id of ids) {
        const skill=s.skills[id];
        skill.level=Math.min(skill.level,s.target-1);
        skill.checks=[]; skill.misses++; skill.blocked=true;
        skill.due=skill.after=0;
      }
    }
  }
  if (final && !s.finalMisses.length) s.phase='complete';
  else s.phase='map';
  s.cursor=0; s.batch=[]; s.current=null;
}
function advanceBatch(s,c,verdict,now,answer) {
  const final=c.mode==='final', order=final?FINAL:DIAG;
  // Temporary raw drafts are confined to an offline, unmarked batch.
  s.batch.push({...c,verdict,...(verdict==='pending'?{answer}:{})});
  s.cursor++;
  if(s.cursor<order.length) {
    const id=order[s.cursor];
    s.current=key(id,final && id!=='mixed'?6:0,c.mode);
  } else {
    s.cursor=s.batch.findIndex(row=>row.verdict==='pending');
    if(s.cursor<0) finishBatch(s,now);
    else {s.phase='mark';s.current=s.batch[s.cursor];}
  }
}
function resolvePractice(s,verdict,now,refs,matched=[]) {
  const c=s.current,k=s.skills[c.id],prev=k.level;
  const ok=verdict==='correct', clean=ok && !c.assisted && !k.blocked;
  const isReview=c.mode==='review';
  if(!ok && verdict!=='reveal' && c.tries===0) {
    c.tries=1; c.assisted=true;
    c.last=verdict;
    // For a partially correct answer, aim at the first criterion still missing.
    if(verdict==='partial' && matched.length) {
      let gap=0;
      while(matched.includes(gap)) gap++;
      c.gap=gap;
    }
    if (isReview) {
      k.level=Math.max(0,k.level-1);k.checks=[];k.due=k.after=0;
      c.lowered=true;
    }
    return;
  }
  s.done++;
  k.history=[...k.history,c.i].slice(-5);
  if(!ok || c.tries) k.misses++;
  if(isReview && !ok && !c.lowered) {
    k.level=Math.max(0,k.level-1); k.checks=[];k.due=k.after=0;
  } else if(isReview && ok && !c.lowered) schedule(s,k,now);
  // A revealed solution or a failed attempt cannot supply independent recall.
  // The first case after a reveal is a non-credit transfer test.
  k.blocked=!ok;
  const credited=clean && k.level<5 && !k.checks.includes(c.i);
  if(credited) {
    k.checks.push(c.i);
    if(k.checks.length>=2 && k.checks.includes(2) && (k.level!==4 || k.checks.includes(4))) {
      k.level++; k.checks=[]; schedule(s,k,now);
    }
  }
  record(s,c,verdict,now);
  s.phase='feedback';
  s.feedback={verdict,clean,credited,show:!ok,delta:c.lowered?-1:k.level-prev,refs};
}

export function transition(state,act,ctx) {
  const {course,now,self=false,grade}=ctx;
  const s=structuredClone(state);
  ensure(s.version===VERSION && Number.isSafeInteger(now));
  const c=s.current;
  const batch=['diagnosis','final'].includes(s.phase);
  const free=['practice','feedback','map','complete'].includes(s.phase);
  const answer=typeof act.answer==='string'?act.answer.trim():'';
  const verdict=grade?.verdict;
  const valid=['correct','partial','incorrect'].includes(verdict);
  s.rev++;
  switch(act.type) {
    case 'reset': return {...initial(),rev:s.rev};
    case 'settings':
      ensure(free && [4,5].includes(act.target) && ['auto','easy','hard'].includes(act.difficulty));
      s.target=act.target;s.difficulty=act.difficulty;
      if(s.phase==='complete' && !ready(s)) s.phase='map';
      break;
    case 'skipDiagnosis':
      ensure(s.phase==='diagnosis');
      s.phase='map';s.current=null;s.cursor=0;s.batch=[];break;
    case 'choose':
      ensure(free && !(s.phase==='practice' && c.tries));
      practice(s,act.id,now);break;
    case 'final':
      ensure(free && ready(s) && !dueIds(s,now).length && !(s.phase==='practice' && c.tries) && s.phase!=='complete');
      s.phase='final';s.batch=[];s.finalMisses=[];s.cursor=0;s.feedback=null;
      s.current=key(FINAL[0],6,'final');break;
    case 'next': {
      ensure(s.phase==='feedback');
      const retry=s.feedback.verdict!=='correct';
      if (ready(s) && !dueIds(s,now).length && !retry) {s.phase='map';s.current=null;s.feedback=null;}
      else practice(s,retry?c.id:dueIds(s,now)[0] ||
        (s.skills[c.id].level>=s.target?suggestion(s,now):c.id),now,retry);
      break;
    }
    case 'explain':
      ensure(s.phase==='feedback');s.feedback.show=true;
      s.skills[c.id].blocked=true;break;
    case 'reveal':
      ensure(s.phase==='practice');c.assisted=true;resolvePractice(s,'reveal',now,[]);break;
    case 'unknown':
      ensure(batch || s.phase==='practice');
      if(batch) advanceBatch(s,c,'incorrect',now);
      else resolvePractice(s,'incorrect',now,[]);
      break;
    case 'submit':
      ensure((batch || s.phase==='practice') && answer && answer.length<=4000 && (self||valid));
      if(batch) advanceBatch(s,c,self?'pending':verdict,now,answer);
      else if(self) {s.phase='mark';s.batch=[{...c,answer,verdict:'pending'}];s.cursor=0;}
      else resolvePractice(s,verdict,now,grade.citations,grade.matched);
      break;
    case 'mark': {
      ensure(self && s.phase==='mark');
      const row=s.batch[s.cursor],n=itemOf(course,row).criteria.length;
      ensure(Array.isArray(act.matches) && new Set(act.matches).size===act.matches.length &&
        act.matches.every(x=>Number.isInteger(x) && x>=0 && x<n));
      const result=act.matches.length===n?'correct':act.matches.length?'partial':'incorrect';
      if(['diagnosis','final'].includes(row.mode)) {
        row.verdict=result; delete row.answer;
        s.cursor=s.batch.findIndex(x=>x.verdict==='pending');
        if(s.cursor<0) finishBatch(s,now);
        else s.current=s.batch[s.cursor];
      } else {s.batch=[];s.phase='practice';resolvePractice(s,result,now,[],act.matches);}
      break;
    }
    default: throw new Error('INVALID_ACTION');
  }
  return s;
}

// Only this projection crosses the HTTP boundary. Never include the course or private batch.
export function present(state,course,now,self,refs=[]) {
  const {batch,current,...rest}=state;
  const q=current && itemOf(course,current);
  const focus=current && (current.id==='mixed'?IDS: [current.id]);
  const result={...rest,self,
    log:state.log.map(row=>({...row,q:itemOf(course,row).q})),due:dueIds(state,now),ready:ready(state),
    recommended:suggestion(state,now),diagnostics:DIAG,exam:FINAL,
    topics:course.skills.map(({id,title,track,goal})=>({id,title,track,goal})),
    active:current?{id:current.id,i:current.i,mode:current.mode,q:q.q,kind:q.kind,
      ...(current.tries?{probe:probeOf(q,current),last:current.last,lowered:current.lowered}:{}),
      ...(state.phase==='mark' && self?{answer:batch[state.cursor].answer,criteria:q.criteria}:{}),
      ...(state.phase==='feedback' && state.feedback.show?{solution:q.answer,criteria:q.criteria,
        references:self?course.sources.filter(r=>course.skills.some(s=>focus.includes(s.id)&&s.sources.includes(r.id))):
        refs.filter(r=>!state.feedback.refs.length || state.feedback.refs.includes(r.id))
          .map(({title,revision,locator})=>({title,scope:revision+' · '+locator}))}:{})
    }:null};
  if (result.feedback) {
    const {refs:privateRefs,...safe}=result.feedback;
    result.feedback=safe;
  }
  return result;
}
