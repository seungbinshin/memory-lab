import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {privateCourse} from './course.mjs';
import {loadPack} from './pack.mjs';
import {pilot} from './http.mjs';
import {createJudge} from './judge.mjs';
const env=process.env;
const mode=env.LAB_MODE??'offline';
const port=Number(env.LAB_PORT||4310);
process.umask(0o077);
try {
  if(!['offline','llm'].includes(mode) || !Number.isInteger(port) || port<1024 || port>65535)
    throw new Error('CONFIG');
  const course=privateCourse(env);
  let config;
  if(mode==='llm') {
    const access=loadPack(env,course);
    if(access.missing(Date.now()).length) throw new Error('EVIDENCE');
    const judge=createJudge(env);
    const dir=new URL('../private/',import.meta.url);
    mkdirSync(dir,{recursive:true,mode:0o700});
    config={access,judge,course,dbPath:fileURLToPath(new URL('progress.db',dir))};
  }
  const server=pilot(config);
  server.on('error',()=>{console.error('Loopback listener failed.');process.exitCode=1;});
  server.listen(port,'127.0.0.1',()=>console.log(mode+' • http://127.0.0.1:'+port));
} catch {
  console.error('Startup refused. Check mode, LLM config, local DB and npm run coverage:pack.');
  process.exitCode=1;
}
