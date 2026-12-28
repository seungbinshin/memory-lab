const $=s=>document.querySelector(s);
const esc=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const nameOf=id=>id==='mixed'?'통합 응용':view.topics.find(t=>t.id===id)?.title;
const trackOf=id=>id==='mixed'?'HBM × DRAM':view.topics.find(t=>t.id===id)?.track;
const modeName=LOCAL?'자가 채점':DEMO?'사내 LLM · 연습용 해설':'사내 LLM · 승인 자료';
const kinds={predict:'원리 설명',scaffold:'기초 연습',recall:'직접 회상',apply:'응용 문제',edge:'반례 설명',transfer:'조건 바꾸기',final:'최종 평가',integrative:'통합 문제'};
const marks={correct:'충족',partial:'일부 충족',incorrect:'보완 필요',reveal:'해설 확인'};
const tabs=[['study','book','학습실'],['map','chart','숙련도'],['notes','notes','복습 노트'],['lab','sliders','대역폭 실험']];
const storeKey='memory-lab:v1:local';
let view,raw,tab='study',busy=false,draft='',lastAnswer='',canPersist=true,timer,filter='all';
const model={width:1024,rate:6,stacks:1,eff:75};
const diagram=stackArt();
const topbar=$('#top'), main=$('#main'), modal=$('#modal');
const locked=()=>['diagnosis','final','mark'].includes(view.phase) || (view.phase==='practice' && view.active.probe);
const isTest=()=>['diagnosis','final'].includes(view.active?.mode);
const btn=(a,label,cls='primary',symbol='',extra='')=>`<button type="button" class="${cls}" data-a="${a}" ${extra}>${symbol?icon(symbol):''}${label}</button>`;
function notice(message) {
  const el=$('#status');el.hidden=false;el.textContent=message;
  clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,4600);
}
function header(){
  topbar.innerHTML=`<div class="wrap bar">
    <button class="brand" data-a="study" aria-label="Memory Lab 학습실">${logo()}Memory Lab</button>
    <nav aria-label="학습 메뉴">${tabs.map(([key,symbol,label])=>btn(key,label,'navbtn',symbol,tab===key?'aria-current="page"':'')).join('')}</nav>
    <div class="tools">${btn('help','<span>학습 안내</span>','help','help','aria-label="학습 안내"')}<i></i>${btn('settings','','help','gear','aria-label="설정"')}</div>
  </div>`;
}
function hero(){
  const a=view.active,diag=a?.mode==='diagnosis',exam=a?.mode==='final',marking=view.phase==='mark';
  const title=diag?'HBM &amp; Conventional DRAM':exam?'최종 종합 평가':esc(nameOf(a.id));
  const topic=view.topics.find(t=>t.id===a.id);
  const sub=marking?'내가 쓴 답과 기준을 비교하고, 답에 직접 포함한 내용만 선택하세요.':
    diag?'네 문항으로 이해도를 확인하고 시작할 주제를 정합니다.':
    exam?'여섯 주제와 통합 문제를 힌트 없이 풀어 보세요. 결과는 마지막에 확인합니다.':esc(topic.goal);
  const group=diag?view.diagnostics:exam?view.exam:null;
  const step=marking?'자가 채점':diag?'사전 진단':exam?'최종 평가':a.mode==='review'?'간격 복습':a.mode==='retest'?'다시 풀기':'주제 학습';
  const level=view.skills[a.id]?.level;
  const curr=group?view.cursor+1:level, total=group?group.length:view.target;
  return `<section class="hero">${diagram}<div class="heroCopy">
    <div class="eyebrow">${icon('target',17)}${step}<b></b><span>${group?`${curr} / ${total}`:`Lv. ${level} / 5`}</span></div>
    <h1>${title}</h1><p>${sub}</p>
    <div class="measure" aria-hidden="true">${Array.from({length:group?total:5},(_,i)=>'<i class="'+(i<curr?'lit':'')+'"></i>').join('')}</div>
    </div></section>`;
}
function side(){
  const a=view.active,diag=a?.mode==='diagnosis';
  if(isTest()){
    const ids=diag?view.diagnostics:view.exam;
    return `<aside class="panel side">
      <div class="sideHead"><h2>${diag?'진단':'평가'} 순서</h2><span>총 ${ids.length}문항</span></div>
      <ol class="steps">${ids.map((id,i)=>`<li class="${i===view.cursor?'current':i<view.cursor?'past':''}" ${i===view.cursor?'aria-current="step"':''}>
        <span class="index">${i<view.cursor?icon('check',16):i+1}</span>
        <div><strong>${esc(nameOf(id))}</strong><small>${esc(trackOf(id))}</small></div></li>`).join('')}</ol>
      ${diag&&view.phase==='diagnosis'?btn('skip','진단 건너뛰기','skip','skip'):''}</aside>`;
  }
  return `<aside class="panel side"><div class="sideHead"><h2>주제별 숙련도</h2><span>목표 ${view.target}단계</span></div>
    <div class="topicList">${view.topics.map(t=>`<button type="button" class="topic ${t.id===a?.id?'focus':''}" data-a="choose" data-id="${t.id}" ${locked()?'disabled':''}><strong>${esc(t.title)}</strong><span>${view.skills[t.id].level} / 5</span></button>`).join('')}</div>
    ${btn('map','숙련도 자세히 보기','skip','chart')}</aside>`;
}
function topicLine(){
  const a=view.active;
  return `<div class="topicLine"><span class="topicBadge">${icon(a.id==='cell'||a.id==='row'||a.id==='timing'?'chip':'layers',16)}${esc(trackOf(a.id))}</span>
    <span>${esc(isTest()?nameOf(a.id).replace(/^HBM /,''):kinds[a.kind])}</span>
    ${!isTest() && view.skills[a.id].blocked?'<span>연습용</span>':''}</div>`;
}
function question(){
  const a=view.active;
  return `<section class="panel prompt">${topicLine()}
    ${a.probe?`<div class="original"><strong>${a.last==='partial'?'답에 빠진 부분이 있습니다.':'범위를 좁혀 생각해 보세요.'}</strong> ${a.lowered?'복습에서 한 단계 내렸습니다.':''}<p>원래 질문 · ${esc(a.q)}</p></div>`:''}
    <h2 class="question">${esc(a.probe||a.q)}</h2>
    ${a.probe?'<p class="muted">이 단서를 바탕으로 원래 질문에 대한 답을 다시 작성하세요.</p>':''}
    <div class="editor">
      <textarea id="answer" maxlength="4000" aria-label="내 답변" placeholder="내 생각을 자유롭게 적어 보세요." rows="4">${esc(draft)}</textarea>
      <div><span class="keyhint"><kbd>Ctrl</kbd> + <kbd>Enter</kbd> 제출</span><span id="count">${draft.length} / 4,000</span></div>
    </div>
    <div class="row actions">${btn('unknown','잘 모르겠어요','soft','help')}
    ${!isTest()?btn('reveal','해설 보기','plain','bulb'):''}
    ${btn('submit','답변 제출','primary mainCTA','',!draft.trim()?'disabled':'')}</div>
  </section>`;
}
function marking(){
  const a=view.active;
  return `<section class="panel prompt">${topicLine()}<h2 class="question">${esc(a.q)}</h2>
    <div class="quote"><strong>내 답변</strong><p>${esc(a.answer)}</p></div>
    <h3>내가 직접 설명한 내용을 선택하세요.</h3>
    <div class="criteria">${a.criteria.map((c,i)=>`<label><input type="checkbox" name="criterion" value="${i}"><span>${esc(c)}</span></label>`).join('')}</div>
    <div class="row actions"><span class="muted" id="selected">선택 없음 · 보완 필요</span>${btn('mark','채점 확정','primary mainCTA')}</div></section>`;
}
function feedback(){
  const a=view.active,f=view.feedback;
  const k=view.skills[a.id];
  const pending=k.level===4&&!k.checks.includes(4)?'반례를 설명하는 문제가 남았습니다.':k.checks.includes(2)?'다른 조건의 문제를 스스로 풀면 다음 단계입니다.':'힌트 없이 원리를 떠올리는 문제가 남았습니다.';
  const line=f.delta===1?'서로 다른 문제를 스스로 풀어 숙련도가 올랐습니다.':f.delta<0?'복습에서 한 단계 내렸습니다. 다른 조건에서 다시 확인합니다.':
    f.verdict!=='correct'?'해설을 확인한 뒤, 다른 조건에서 같은 원리를 적용해 보세요.':
    !f.clean?'도움을 받은 뒤 푼 문제는 숙련도에 반영하지 않습니다.':
    view.skills[a.id].level>=view.target?'목표 단계에 도달했습니다.':(f.credited?'한 문제를 스스로 풀었습니다. ':'이미 반영한 문제입니다. ')+pending;
  return `<section class="panel prompt">${topicLine()}<h2 class="question">${f.delta>0?'숙련도 '+view.skills[a.id].level+'단계 도달':f.verdict==='correct'?'채점 기준을 모두 충족했습니다.':f.verdict==='reveal'?'핵심 원리':'다시 확인할 부분이 있습니다.'}</h2>
    <p class="muted">${line}</p><div class="quote"><strong>${esc(a.q)}</strong>${lastAnswer?'<p>'+esc(lastAnswer)+'</p>':''}</div>
    ${a.solution?`<h3>예시 답안</h3><p>${esc(a.solution)}</p><details><summary>채점 기준과 참고 자료</summary>
      <ul>${a.criteria.map(c=>'<li>'+esc(c)+'</li>').join('')}</ul>
      ${a.references.map(r=>`<p class="reference"><b>${esc(r.title)}</b><br>${esc(r.scope)}</p>`).join('')}
      </details>`:'<p class="muted">해설을 열면 다음 한 문제는 점수 없이 연습합니다.</p>'}
    <div class="row actions">${a.solution?'':btn('explain','해설 보기','soft','bulb')}${btn('next',f.verdict==='correct'?'계속 학습하기':'다른 조건으로 다시 풀기','primary mainCTA')}</div></section>`;
}
function pageHead(title,sub){
  return `<div class="pageHead"><h1>${title}</h1><p>${sub}</p></div>`;
}
function mapPage(){
  const complete=view.phase==='complete', final=view.ready && !view.due.length && !complete;
  const weak=[...view.topics].sort((a,b)=>view.skills[b.id].misses-view.skills[a.id].misses).filter(t=>view.skills[t.id].misses).slice(0,2);
  const title=complete?'최종 평가 통과':view.phase==='map' && !view.done && view.log.length?'진단 결과와 학습 주제':'주제별 숙련도';
  const desc=complete?(weak.length?'연습에서 가장 많이 막힌 주제는 '+weak.map(t=>esc(t.title)).join(', ')+'입니다.':'여섯 주제와 통합 문제를 모두 통과했습니다.'):
    locked()?'현재 단계를 마치면 학습 주제를 선택할 수 있습니다.':'진단 결과는 출발점을 정하는 데 씁니다. 단계가 오르려면 서로 다른 두 문제를 스스로 풀어야 합니다. 그중 하나는 회상 문제입니다.';
  const suggest=view.recommended, count=view.topics.filter(t=>view.skills[t.id].level>=view.target).length;
  return pageHead(title,desc)+`
  <section class="panel nextbar"><div><small>${count} / 6개 주제 달성 · 목표 ${view.target}단계</small>
    <h2>${locked()?'진행 중인 문항이 있습니다.':final?'최종 평가 준비 완료':(view.due.length?'복습할 주제':complete?'다음 연습':'추천 주제')+' · '+esc(nameOf(suggest))}</h2></div>
    ${locked()?btn('study','문항으로 돌아가기'):final?btn('final','최종 평가 시작'):btn('choose','학습 시작','primary','',`data-id="${suggest}"`)}</section>
  ${view.finalMisses.length?'<p class="banner">최종 평가에서 다시 볼 주제 · '+view.finalMisses.map(id=>esc(nameOf(id))).join(', ')+'</p>':''}
  <div class="cards">${view.topics.map(t=>{
    const k=view.skills[t.id];
    return `<article class="panel skill">
      <div class="row"><small>${esc(t.track)}</small><b>${k.level} / 5</b></div>
      <h2>${esc(t.title)}</h2><p>${esc(t.goal)}</p>
      <div class="measure">${[1,2,3,4,5].map(i=>'<i class="'+(i<=k.level?'lit':'')+'"></i>').join('')}</div>
      <div class="row"><small>${view.due.includes(t.id)?'복습 시점':k.diag?'진단 · '+marks[k.diag]:'진단 기록 없음'}</small>
      ${btn('choose','문제 풀기','smallbtn','',`data-id="${t.id}" ${locked()?'disabled':''}`)}</div></article>`;
  }).join('')}</div>`;
}
function notesPage(){
  const rows=view.log.filter(r=>filter==='all'||r.verdict!=='correct'||r.assisted);
  return pageHead('복습 노트','최근 96건의 결과를 확인합니다. 원문 답안은 완료한 학습 기록에 남기지 않습니다.')+`
  <section class="panel nextbar"><div><small>간격 복습</small><h2>${view.due.length?view.due.map(x=>esc(nameOf(x))).join(', '):'지금 예정된 복습이 없습니다.'}</h2></div>
  ${view.due.length&&!locked()?btn('choose','복습 시작','primary','',`data-id="${view.due[0]}"`):btn('study','학습실로 돌아가기','soft')}</section>
  <div class="filters">${btn('all','전체 기록',filter==='all'?'smallbtn active':'smallbtn')}${btn('missed','보완할 문제',filter==='missed'?'smallbtn active':'smallbtn')}</div>
  <section class="panel history">${rows.length?rows.map(row=>`<div class="event"><div class="eventCopy"><strong>${esc(nameOf(row.id))}</strong>
    <small>${new Date(row.at).toLocaleDateString('ko-KR')} · ${({diagnosis:'진단',practice:'학습',review:'복습',retest:'재확인',final:'최종 평가'})[row.mode]} · #${row.i+1}</small><p>${esc(row.q)}</p></div>
    <span class="result ${row.verdict==='correct'?'ok':''}">${marks[row.verdict]}${row.assisted&&row.verdict==='correct'?' · 도움':''}</span>
    ${row.id!=='mixed'&&!locked()?btn('choose','주제 연습','smallbtn','',`data-id="${row.id}"`):''}</div>`).join(''):'<div class="empty">'+icon('notes',32)+'<h2>아직 해당 기록이 없습니다.</h2><p>진단이나 연습을 마치면 여기에 결과가 표시됩니다.</p></div>'}</section>`;
}
function labPage(){
  if(locked() || view.phase==='practice') return pageHead('대역폭 실험','핀 수와 전송률에 따라 처리량이 어떻게 달라지는지 비교합니다.')+
    '<section class="panel empty">'+icon('lock',28)+'<h2>문제를 마치면 실험이 열립니다.</h2><p>풀이에 필요한 식이 포함되어 있습니다.</p>'+btn('study','문항으로 돌아가기')+'</section>';
  return pageHead('대역폭 실험','핀 수, 핀당 전송률, 스택 수를 바꿔 보세요. 숫자는 학습용 가정이며 실제 제품 규격과 무관합니다.')+`
    <div class="columns experiment"><section class="panel prompt"><div class="row"><h2>동작 조건</h2>${btn('defaults','기본값','plain','reload')}</div>
    ${[['width','스택당 데이터 핀 수',128,2048,128,'개'],['rate','핀당 전송률',1,12,.5,'Gbit/s'],['stacks','독립 스택 수',1,8,1,'개'],['eff','가정한 이용률',10,100,5,'%']].map(([id,label,min,max,step,unit])=>
      `<label class="range"><span class="row">${label}<b><output id="o-${id}">${model[id]}</output> ${unit}</b></span><input type="range" aria-label="${label}" data-key="${id}" min="${min}" max="${max}" step="${step}" value="${model[id]}"></label>`).join('')}</section>
    <section class="panel prompt outputs"><h2>전체 스택의 대역폭</h2><p>이론 최댓값</p><b id="peak"></b><div class="meter"><i></i></div>
    <p>이용률을 적용한 추정값</p><b id="effective"></b><div class="meter"><i id="portion"></i></div>
    <p id="equation"></p><small>핀당 초당 비트 수를 사용하므로 DDR 배수를 다시 곱하지 않습니다. 이 식으로 첫 데이터가 도착할 시간은 알 수 없습니다.</small></section></div>`;
}
function updateLab(){
  if(!$('#peak')) return;
  const {width,rate,stacks,eff}=model,peak=width*rate*stacks/8;
  for(const [k,v] of Object.entries(model)) $('#o-'+k).textContent=v;
  $('#peak').textContent=peak.toLocaleString()+' GB/s';
  $('#effective').textContent=(peak*eff/100).toLocaleString()+' GB/s';
  $('#portion').style.width=eff+'%';
  $('#equation').textContent=width+' × '+rate+' × '+stacks+' ÷ 8 = '+peak+' GB/s';
}
function draw(scroll=true){
  header();
  const body=tab==='map'?mapPage():tab==='notes'?notesPage():tab==='lab'?labPage():
    ['map','complete'].includes(view.phase)?mapPage():
    hero()+'<div class="columns">'+(view.phase==='mark'?marking():view.phase==='feedback'?feedback():question())+side()+'</div>';
  main.innerHTML='<div class="wrap">'+body+
    '<footer><span>'+icon(LOCAL?'pen':'lock',15)+esc(modeName)+'</span><span>'+
    (LOCAL?(canPersist?'이 브라우저에 진도 저장 · 공개 자료 전용':'현재 창에서만 학습 가능'):'개인용 로컬 서버에 진도 저장')+'</span></footer></div>';
  if(scroll){main.focus({preventScroll:true});window.scrollTo(0,0);}
  updateLab();
}
function showDialog(title,body,buttons=''){
  modal.innerHTML=`<div class="row"><h2 id="dialogTitle">${title}</h2>${btn('close','','help','close','aria-label="닫기"')}</div>${body}
    ${buttons?'<div class="row actions">'+btn('close','취소','soft')+buttons+'</div>':''}`;
  if(!modal.open) modal.showModal();
}
function help(){
  showDialog('학습 안내',`
    <p class="banner">${LOCAL?'오프라인 자가 채점 모드입니다. 사내 자료나 민감한 정보를 입력하지 마세요.':DEMO?'사내 LLM이 연습용 해설로 판정합니다. 사내 문서의 검증 결과가 아닙니다.':'사내 LLM이 승인된 자료를 바탕으로 판정합니다. 근거가 부족하면 채점을 보류합니다.'}</p>
    <h3>사전 진단</h3><p>한 번에 한 문항씩 답하세요. ${LOCAL?'네 답을 모두 제출한 뒤 각 답의 기준을 직접 확인합니다.':'네 답을 모두 제출한 뒤 결과를 확인합니다.'} 잘 모르는 문항은 건너뛸 수 있습니다.</p>
    <h3>학습과 복습</h3><p>처음 막히면 더 좁은 질문으로 돌아옵니다. 두 번째에도 답을 찾지 못하면 예시 답안을 확인하고 다른 문제를 풉니다. 해설을 본 직후의 한 문제는 연습입니다.</p>
    <h3>숙련도 기준</h3><p>0 미확인 · 1 인지 · 2 이해 · 3 도움을 받아 적용 · 4 독립 적용 · 5 반례까지 설명</p>
    <p>단계마다 서로 다른 문제를 도움 없이 풀어야 합니다. 그중 하나는 회상 문제입니다. 5단계에는 반례 설명도 필요합니다. 복습에 실패하면 한 단계 내려갑니다.</p>
    <h3>마무리</h3><p>모든 주제가 목표에 도달하면 예정된 복습을 마친 뒤 최종 평가를 풉니다. 여섯 주제와 통합 문제를 모두 통과해야 합니다.</p>
    ${LOCAL?'<details><summary>공개 학습 자료 7건</summary>'+bank.sources.map(s=>'<p class="reference"><a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.title)+'</a><br>'+esc(s.scope)+'</p>').join('')+'</details>':''}
    <p class="muted">Jane Street의 Socratic Tutor 학습 방식을 응용했습니다. 삽화는 적층 구조를 단순화한 그림입니다.</p>`);
}
function settings(){
  const disabled=['diagnosis','final','mark'].includes(view.phase);
  showDialog('학습 설정',`<p class="muted">${modeName} · ${LOCAL?'답안은 채점 대기 중에만 브라우저 저장소에 보관합니다. 완료한 답안 원문은 삭제합니다.':'판정용 답안은 로컬 서버에서 사내 모델로 전송합니다. 서버는 답안 원문을 진도에 저장하지 않습니다.'}</p>
    ${disabled?'<p class="banner">진단이나 평가를 마치면 목표와 난이도를 바꿀 수 있습니다.</p>':`
      <label class="field">목표 단계<select id="target">${[4,5].map(t=>`<option value="${t}" ${view.target===t?'selected':''}>${t===4?'4단계 · 독립 적용':'5단계 · 반례 설명'}</option>`).join('')}</select></label>
      <label class="field">다음 문제의 난이도<select id="difficulty">${[['auto','자동'],['easy','기초부터'],['hard','응용 우선']].map(([id,label])=>`<option value="${id}" ${view.difficulty===id?'selected':''}>${label}</option>`).join('')}</select></label>`}
    <div class="row actions">${btn('reset','학습 기록 초기화','plain danger','reload')}${btn(disabled?'close':'save',disabled?'닫기':'설정 저장')}</div>`);
}
function readLocal(){
  try {
    const data=localStorage.getItem(storeKey);
    if(data){
      const restored=JSON.parse(data);
      if(restored.version===VERSION && Number.isSafeInteger(restored.rev)){
        present(restored,bank,Date.now(),true);
        return restored;
      }
    }
  }catch{canPersist=false;}
  return initial();
}
async function api(action) {
  const headers={'X-Memory-Lab':'1'};
  const r=await fetch(action?'/api/turn':'/api/state',action?{method:'POST',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({rev:view.rev,action}),signal:AbortSignal.timeout(70000)}:{headers,signal:AbortSignal.timeout(10000)});
  const output=await r.json();
  if(!r.ok) throw new Error(output.error);
  return output;
}
const messages={MODEL:'사내 모델 응답을 확인할 수 없습니다. 답변을 유지했습니다.',UNSURE:'근거만으로 판정하기 어렵습니다. 답변을 보완하거나 자료를 확인하세요.',
  EVIDENCE:'승인된 근거를 확인할 수 없습니다. 채점을 중지했습니다.',STALE:'다른 요청으로 진도가 변경되었습니다. 새로고침 후 확인하세요.',
  INPUT:'입력값과 현재 단계를 확인하세요.',INVALID_ACTION:'현재 단계에서 사용할 수 없습니다.'};
async function run(action){
  if(busy) return;
  busy=true; const submit=$('[data-a="submit"]');
  const previous=view.phase;
  if(action.type==='submit' && submit){submit.disabled=true;submit.textContent=LOCAL?'저장 중…':'판정 중…';}
  main.setAttribute('aria-busy','true');
  try {
    if(LOCAL){
      const next=transition(raw,action,{now:Date.now(),course:bank,self:true});
      const nextView=present(next,bank,Date.now(),true);
      if(canPersist){
        try {
          const prev=JSON.parse(localStorage.getItem(storeKey)||'null');
          if(prev && prev.rev!==raw.rev && action.type!=='reset') throw new Error('STALE');
          localStorage.setItem(storeKey,JSON.stringify(next));
        }catch(err){if(err.message==='STALE')throw err;canPersist=false;}
      }
      raw=next;view=nextView;
    } else view=await api(action);
    if(action.type==='submit') lastAnswer=action.answer;
    if(!['submit','explain','mark','settings'].includes(action.type)) lastAnswer='';
    if(action.type!=='settings') {
      draft=view.active?.probe && view.phase==='practice' && action.type!=='unknown'?lastAnswer:'';
      tab='study';
    }
    if(view.phase==='map'||view.phase==='complete') {lastAnswer='';tab='map';}
    if(view.phase==='mark')lastAnswer=view.active.answer;
    if((previous==='diagnosis' || previous==='final') && view.phase===previous)lastAnswer='';
    if(modal.open) modal.close();
    draw();
    if(action.type==='settings') notice('설정을 저장했습니다.');
  } catch(err) {
    notice(messages[err.message]||'요청을 마치지 못했습니다. 연결을 확인한 뒤 새로고침하세요.');
    if(submit) {submit.disabled=!draft.trim();submit.textContent='답변 제출';}
  } finally {busy=false;main.removeAttribute('aria-busy');}
}
document.addEventListener('input',event=>{
  const el=event.target;
  if(el.id==='answer'){
    draft=el.value;$('#count').textContent=draft.length+' / 4,000';
    $('[data-a="submit"]').disabled=busy || !draft.trim();
  }
  if(el.name==='criterion'){
    const n=document.querySelectorAll('[name="criterion"]:checked').length,all=view.active.criteria.length;
    $('#selected').textContent=n+' / '+all+'개 · '+(n===all?'충족':n?'일부 충족':'보완 필요');
  }
  if(el.dataset.key){model[el.dataset.key]=Number(el.value);updateLab();}
});
document.addEventListener('keydown',event=>{
  if(event.target.id==='answer' && !event.isComposing && event.key==='Enter' && (event.ctrlKey||event.metaKey) && draft.trim()){
    event.preventDefault();run({type:'submit',answer:draft});
  }
});
document.addEventListener('click',event=>{
  const el=event.target.closest('[data-a]');
  if(!el||busy)return;
  const a=el.dataset.a;
  if(tabs.some(([id])=>a===id)){
    if(LOCAL) view=present(raw,bank,Date.now(),true);
    tab=a;draw();return;
  }
  if(['all','missed'].includes(a)){filter=a;draw(false);return;}
  switch(a){
    case 'help':return help();
    case 'settings':return settings();
    case 'close':return modal.close();
    case 'reset':return showDialog('학습 기록 초기화','<p>현재 진도와 복습 기록을 삭제하고 처음부터 시작합니다. 되돌릴 수 없습니다.</p>',btn('resetNow','초기화','primary dangerBG'));
    case 'resetNow':return run({type:'reset'});
    case 'skip':return showDialog('진단 건너뛰기','<p>진단 중 제출한 답은 저장하지 않습니다. 원하는 주제부터 직접 시작할 수 있습니다.</p>',btn('skipDiagnosis','주제 선택하기'));
    case 'save':return run({type:'settings',target:Number($('#target').value),difficulty:$('#difficulty').value});
    case 'choose':return run({type:a,id:el.dataset.id});
    case 'mark':return run({type:a,matches:[...document.querySelectorAll('[name="criterion"]:checked')].map(x=>Number(x.value))});
    case 'defaults':Object.assign(model,{width:1024,rate:6,stacks:1,eff:75});return draw(false);
    case 'submit':return run({type:a,answer:draft});
    case 'refresh':return location.reload();
    default:return run({type:a});
  }
});
async function boot(){
  try{
    if(LOCAL){raw=readLocal();view=present(raw,bank,Date.now(),true);}
    else view=await api();
    if(view.phase==='mark')lastAnswer=view.active.answer;
    if(['map','complete'].includes(view.phase))tab='map';
    draw(false);
  }catch(err){
    main.innerHTML='<div class="wrap panel empty"><h2>학습을 시작할 수 없습니다.</h2><p>'+esc(messages[err.message]||'연결 또는 저장된 진도를 확인하세요.')+'</p>'+btn('refresh','새로고침')+'</div>';
  }
}
boot();
