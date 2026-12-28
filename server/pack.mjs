import {readFileSync,statSync} from 'node:fs';
import {IDS,VERSION} from '../src/engine.mjs';
import {createEvidence} from './evidence.mjs';
import {demoPack} from './public-pack.mjs';
export function loadPack(env,course) {
  const path=env.LAB_EVIDENCE;
  if(!path || !env.LAB_USER || !env.LAB_GROUPS) throw new Error('PILOT_CONFIG');
  const demo=path==='demo';
  if(!demo && (!statSync(path).isFile() || statSync(path).size>4500000)) throw new Error('PACK_SIZE');
  const pack=demo?demoPack(course):JSON.parse(readFileSync(path,'utf8'));
  if(pack.courseVersion!==VERSION) throw new Error('WRONG_COURSE');
  const lookup=createEvidence(pack);
  const identity={principal:env.LAB_USER,groups:env.LAB_GROUPS.split(',').map(x=>x.trim())};
  const refs=(c,now)=>lookup({...identity,now,skillId:c.id,itemIndex:c.i});
  const keys=[...IDS.flatMap(id=>Array.from({length:7},(_,i)=>({id,i}))),{id:'mixed',i:0}];
  const missing=now=>keys.filter(c=>!refs(c,now).length);
  return {demo,refs,missing,pack,identity};
}
