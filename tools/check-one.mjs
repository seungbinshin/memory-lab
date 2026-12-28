// Offline by default. Probe one authorized mapping without starting the web app or saving progress.
import {privateCourse} from '../server/course.mjs';
import {loadPack} from '../server/pack.mjs';
import {createJudge} from '../server/judge.mjs';
import {itemOf} from '../src/engine.mjs';

async function main() {
  const [id,index,flag,...extra]=process.argv.slice(2);
  if(!id || !/^[0-6]$/.test(index) || (flag!==undefined && flag!=='--live') || extra.length) throw Error();
  const course=privateCourse(process.env);
  const ctx=loadPack(process.env,course);
  const key={id,i:Number(index)};
  const evidence=ctx.refs(key,Date.now());
  if(!evidence.length) throw Error();
  const item=itemOf(course,key);
  if(!flag) return {mode:'dry',evidence:evidence.length,criteria:item.criteria.length,evaluated:0};
  if(process.env.LAB_MODE!=='llm' || process.stdin.isTTY) throw Error();
  const chunks=[];
  let size=0;
  for await(const chunk of process.stdin) {
    size+=chunk.length;
    if(size>16384) throw Error();
    chunks.push(chunk);
  }
  const answer=Buffer.concat(chunks).toString('utf8').trim();
  if(!answer || answer.length>4000 || !ctx.refs(key,Date.now()).length) throw Error();
  const result=await createJudge()({skillId:id,question:item.q,item,evidence,answer});
  if(!ctx.refs(key,Date.now()).length) throw Error();
  return {mode:'live',verdict:result.verdict,matched:result.matched,citationCount:result.citations.length};
}
try {console.log(JSON.stringify(await main()));}
catch {console.error('Single-item check refused or failed. No state was changed.');process.exitCode=1;}
