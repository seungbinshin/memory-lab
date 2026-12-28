import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {initial,present,transition,itemOf,probeOf} from '../src/engine.mjs';
import {render,course as publicCourse} from '../tools/render.mjs';

const allowed={
  submit:['answer'],choose:['id'],settings:['difficulty','target'],
  next:[],reset:[],skipDiagnosis:[],unknown:[],final:[],reveal:[],explain:[]
};
function checkBody(body) {
  const {rev,action}=body||{};
  if(!Number.isSafeInteger(rev)||!action||typeof action.type!=='string'||!Object.hasOwn(allowed,action.type)) return false;
  const keys=allowed[action.type];
  return Object.keys(body).length===2 && Object.keys(action).length===keys.length+1 &&
    keys.every(k=>Object.hasOwn(action,k));
}
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function pilot({judge,access,dbPath,clock=Date.now,course=publicCourse}={}) {
  const local=!judge && !access;
  if (!local && (!judge || !access || !dbPath)) throw new Error('PILOT_CONFIG');
  const html=render(local,!!access?.demo);
  const db=local?null:new DatabaseSync(dbPath);
  const owner=local?null:digest([access.identity,access.pack,course]);
  db?.exec('CREATE TABLE IF NOT EXISTS progress(owner TEXT PRIMARY KEY, rev INTEGER NOT NULL, state TEXT NOT NULL) STRICT');
  db?.prepare('INSERT OR IGNORE INTO progress VALUES(?,0,?)').run(owner,JSON.stringify(initial()));
  const read=()=>JSON.parse(db.prepare('SELECT state FROM progress WHERE owner=?').get(owner).state);
  let busy=false;
  const server=createServer(async(req,res)=>{
    const send=(status,obj,htmlPage=false)=>{
      res.writeHead(status,{
        'Content-Type':htmlPage?'text/html; charset=utf-8':'application/json; charset=utf-8',
        'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src "+(local?"'none'":"'self'")+"; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
      });
      res.end(htmlPage?obj:JSON.stringify(obj));
    };
    const fail=(status,error)=>send(status,{error});
    const host='127.0.0.1:'+server.address().port;
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host)) return fail(403,'DENIED');
    if(req.method==='GET' && req.url==='/') return send(200,html,true);
    if(local || req.headers['x-memory-lab']!=='1') return fail(404,'MISSING');
    const view=(s,now)=>present(s,course,now,false,s.current?access.refs(s.current,now):[]);
    if(access.missing(clock()).length) return fail(403,'EVIDENCE');
    if(req.method==='GET' && req.url==='/api/state') return send(200,view(read(),clock()));
    if(req.url!=='/api/turn' || req.method!=='POST') return fail(404,'MISSING');
    if(req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json') return fail(403,'DENIED');
    if(busy) return fail(409,'STALE');
    busy=true;
    try {
      let size=0;const bytes=[];
      for await(const chunk of req) {
        size+=chunk.length;
        if(size>32768) return fail(413,'INPUT');
        bytes.push(chunk);
      }
      const body=JSON.parse(Buffer.concat(bytes).toString('utf8'));
      if(!checkBody(body)) return fail(400,'INPUT');
      const s=read(), a=body.action;
      if(s.rev!==body.rev) return fail(409,'STALE');
      let grade;
      if(a.type==='submit') {
        if(!['diagnosis','practice','final'].includes(s.phase) || typeof a.answer!=='string' ||
          !a.answer.trim() || a.answer.length>4000) return fail(400,'INPUT');
        const c=s.current, item=itemOf(course,c), evidence=access.refs(c,clock());
        if(!evidence.length) return fail(403,'EVIDENCE');
        try {
          grade=await judge({item,answer:a.answer.trim(),question:c.tries?probeOf(item,c):item.q,
            evidence:evidence.map(({id,text})=>({id,text})),skillId:c.id});
        } catch {return fail(503,'MODEL');}
        if(grade.verdict==='unknown') return fail(422,'UNSURE');
      }
      const now=clock();
      if(access.missing(now).length) return fail(403,'EVIDENCE');
      const next=transition(s,a,{course,now,grade});
      const output=view(next,now);
      const updated=db.prepare('UPDATE progress SET state=?,rev=? WHERE owner=? AND rev=?')
        .run(JSON.stringify(next),next.rev,owner,s.rev);
      if(updated.changes!==1) return fail(409,'STALE');
      return send(200,output);
    } catch(err) {
      if(err instanceof SyntaxError || err.message==='INVALID_ACTION') return fail(400,'INPUT');
      return fail(500,'SERVER');
    } finally {busy=false;}
  });
  server.requestTimeout=15000;
  server.on('close',()=>db?.close());
  return server;
}
