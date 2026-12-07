// features/players.js — jogadores compartilhados (Worker + D1) e editor.
// Conteúdo extraído de js/app.js (seções jogadores compartilhados e editor).
// ---------- jogadores compartilhados (Worker + D1) ----------
const toShared=p=>({name:p.name,prefs:p.prefs,vetos:p.vetos||[],accounts:p.accounts.map(a=>({url:a.url}))});
const fromShared=(r,old)=>({id:r.id,name:r.name,prefs:r.prefs&&r.prefs.length===5?r.prefs:null,vetos:vetosOf(r.vetos),accounts:(r.accounts||[]).map(a=>mkAccount(a,old?.accounts.find(x=>x.url===a.url)))});
const sync={online:null,cursor:0,timer:null,fails:0,err:''};
function setSync(st,txt){sync.online=st;sync.txt=txt;const e=$('sync');e.className='sync '+(st===true?'on':st===false?'off':'');e.lastElementChild.textContent=t(txt);$('view-jogadores').classList.toggle('edit-off',st===false)}
async function req(method,path='',body){
  const t0=performance.now(); let r;
  try{r=await fetch(SHARED+path,{method,headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store'})}
  catch(e){svcMark('worker','down',0,'sem resposta');throw e}
  const j=await r.json().catch(()=>({}));
  svcMark('worker',r.ok?'ok':'err',performance.now()-t0,r.ok?'':/D1/.test(j.error||'')?'banco D1 não configurado':j.error||`respondeu ${r.status}`);
  if(!r.ok) throw Object.assign(new Error(tw(j.error)||t('Servidor respondeu {s}',{s:r.status})),{d1:/D1/.test(j.error||'')});
  return j;
}
function applyRows(rows,full){
  const before=new Map(state.players.map(p=>[p.id,p])); const changed=new Set();
  let list=full?[]:state.players.slice();
  for(const r of rows){
    list=list.filter(p=>p.id!==r.id);
    if(!r.deleted){const old=before.get(r.id);const np=fromShared(r,old);list.push(np);if(!old||JSON.stringify(toShared(old))!==JSON.stringify(toShared(np)))changed.add(r.id)}
    else if(before.has(r.id)) changed.add(r.id);
  }
  if(full) for(const id of before.keys()) if(!list.find(p=>p.id===id)) changed.add(id);
  if(!changed.size&&!full) return;
  state.players=list.sort(byName);
  for(const id in state.sel) if(!list.find(p=>p.id===id)) delete state.sel[id];
  persist(); renderRoster(); renderEditor(changed);
  if(state.players.some(p=>p.accounts.some(a=>a.accountId==null||!a.persona))) hydrate(false);
}
async function pull(){
  try{
    const full=!sync.cursor, j=await req('GET',`?since=${sync.cursor}`);
    if(!Array.isArray(j.rows)) throw Object.assign(new Error(t('Worker desatualizado: publique o código novo do Worker')),{old:true});
    if(full&&j.total===0){ // banco vazio: cria a partir da lista padrão do código
      for(const p of normPlayers(DEFAULT_PLAYERS)) await req('PUT','/'+encodeURIComponent(p.id),toShared(p));
      return pull();
    }
    const first=sync.online===null;
    sync.online=true; applyRows(j.rows,full);
    sync.cursor=Math.max(0,j.now-5000); sync.fails=0;
    setSync(true,'Sincronizado');
    if(first) renderEditor();
  }catch(e){
    sync.fails++; sync.err=e.message;
    const first=sync.online===null;
    setSync(false,e.d1?'Banco não configurado':e.old?'Worker desatualizado':'Sem conexão');
    if(first) renderEditor();
    $('edMsg').innerHTML=`<span class="err">${t('Não foi possível falar com o servidor ({e}). Mostrando a última lista conhecida; edição desativada até a conexão voltar.',{e:esc(e.message)})}</span>`;
  }
  if(sync.online) $('edMsg').innerHTML='';
}
function schedule(){
  clearTimeout(sync.timer);
  if(document.visibilityState!=='visible') return;
  sync.timer=setTimeout(async()=>{await pull();schedule()},sync.fails?15000:4000);
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){pull().then(schedule)}else clearTimeout(sync.timer)});

// ---------- editor ----------
const accRow=(url,pending)=>`<div class="accrow" data-url="${esc(url)}">${accChip(url,pending)}</div>`;
function refreshChips(url){document.querySelectorAll(`#editor .acc[data-url="${CSS.escape(url)}"]`).forEach(c=>{c.outerHTML=accChip(url,c.classList.contains('pend'))});refreshHeads()}
function accChip(url,pending){
  const a=state.players.flatMap(p=>p.accounts).find(x=>x.url===url);
  const nm=a?.persona||shortAcc(url);
  if(a&&!accLoaded(a)) return `<span class="acc${pending?' pend':''}" data-url="${esc(url)}" title="${esc(url)}"><span class="av">${SK('100%',28,14,1)}</span>${SK('110px',14)}<button type="button" data-rmacc aria-label="${t('Remover conta')}">×</button></span>`;
  const av=a?.avatar?`<img src="${esc(a.avatar)}" alt="">`:esc(nm.replace(/^…/,'').slice(0,1).toUpperCase());
  return `<span class="acc${pending?' pend':''}" data-url="${esc(url)}" title="${esc(url)}"><span class="av">${av}</span><a href="${esc(url)}" target="_blank" rel="noopener">${esc(nm)}</a><button type="button" data-rmacc aria-label="${t('Remover conta')}" title="${t('Remover esta conta do jogador')}">×</button></span>`;
}
const PSHORT={1:'Carry',2:'Mid',3:'Off',4:'Sup 4',5:'Sup 5'};
const LOCK_SVG='<svg class="vx" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/></svg>';
const pcTitle=(r,v)=>`Pos ${r} · ${POS[r]}${v?' · '+t('VETADA'):''} ${t(v?'(arraste para ordenar, toque para tirar o veto)':'(arraste para ordenar, toque para vetar)')}`;
function prefHTML(prefs,vetos){
  const order=prefs||[1,2,3,4,5], vt=vetos||[];
  return `<div class="pref${prefs?'':' unset'}" data-set="${prefs?1:0}"><div class="pcs" role="list" aria-label="${t('Ordem de preferência')}">${order.map((r,i)=>{const v=vt.includes(r);return `<div class="pc${v?' veto':''}" role="listitem" tabindex="0" aria-pressed="${v}" data-r="${r}" style="--c:var(--p${r})" title="${pcTitle(r,v)}"><i>${ord(i+1,'m')}</i><b>${r}</b><span>${PSHORT[r]}</span>${LOCK_SVG}</div>`}).join('')}</div><small class="st">${prefs?'':t('a definir')}</small></div>`;
}
function toggleVeto(c){
  const row=c.closest('.edrow'), msg=row.querySelector('.rmsg'), on=!c.classList.contains('veto');
  if(on&&row.querySelectorAll('.pc.veto').length>=2){msg.innerHTML=`<span class="err">${t('Cada jogador pode vetar no máximo 2 posições.')}</span>`;c.classList.add('shake');setTimeout(()=>c.classList.remove('shake'),400);return}
  c.classList.toggle('veto',on); c.setAttribute('aria-pressed',on); c.title=pcTitle(c.dataset.r,on);
  markDirty(row); msg.innerHTML='';
}
// Cada jogador é um card recolhido com um resumo (contas e preferência); clicar abre a edição.
const edOpen=new Set();
const CHEV='<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
function headHTML(p,isNew){
  const accs=p.accounts.map(x=>state.players.flatMap(q=>q.accounts).find(a=>a.url===x.url)||x);
  const loading=accs.some(a=>!accLoaded(a));
  const avs=loading?SK('40px',40,12,1):accs.length?`<span class="avs">${accs.slice(0,3).map(a=>`<span class="av">${a.avatar?`<img src="${esc(a.avatar)}" alt="">`:esc((a.persona||shortAcc(a.url)).replace(/^…/,'').slice(0,1).toUpperCase())}</span>`).join('')}</span>`:`<span class="avs"><span class="av none">${esc((p.name||'?').slice(0,1).toUpperCase())}</span></span>`;
  const n=accs.length;
  const vt=p.vetos||[];
  const mini=p.prefs?`<span class="mini" aria-label="${t('Preferência')}: ${p.prefs.map(r=>`${r}${vt.includes(r)?' '+t('vetada'):''}`).join(', ')}">${p.prefs.map(r=>`<i class="${vt.includes(r)?'veto':''}" style="--c:var(--p${r})" title="Pos ${r} · ${POS[r]}${vt.includes(r)?' · '+t('vetada'):''}">${r}</i>`).join('')}</span>`:`<span class="mini unset">${t('Preferência a definir')}</span>`;
  return `${avs}<span class="who"><b>${esc(p.name||t('Novo jogador'))}</b><small>${n?tn(n,'{n} conta da Steam','{n} contas da Steam'):t('Nenhuma conta')}</small></span>${isNew?'':mini}<span class="ns">${t('Não salvo')}</span>${CHEV}`;
}
function refreshHeads(){
  for(const row of document.querySelectorAll('#editor .edrow[data-id]:not([aria-hidden])')){
    const p=state.players.find(x=>x.id===row.dataset.id), h=row.querySelector('.edhead');
    if(p&&h&&!row.classList.contains('dirty')) h.innerHTML=headHTML(p);
  }
}
function setOpen(row,on){
  row.classList.toggle('open',on); row.querySelector('.edhead').setAttribute('aria-expanded',on);
  row.querySelector('.edbody').inert=!on; on?edOpen.add(row.dataset.id):edOpen.delete(row.dataset.id);
}
function rowHTML(p,isNew){
  const open=isNew||edOpen.has(p.id), bid='edb-'+esc(p.id);
  return `<div class="edrow${isNew?' new dirty':''}${open?' open':''}" data-id="${esc(p.id)}">
    <button type="button" class="edhead" aria-expanded="${open}" aria-controls="${bid}">${headHTML(p,isNew)}</button>
    <div class="edbody" id="${bid}"${open?'':' inert'}><div class="edin">
      <label class="edsec"><span class="lbl">${t('Nome')}</span><input data-f="name" value="${esc(p.name)}" placeholder="${t('Nome do jogador')}"></label>
      <div class="edsec"><span class="lbl">${t('Preferência de posição')} <small>${t('Arraste para ordenar, da mais para a menos preferida. Toque para vetar (até 2).')}</small></span>${prefHTML(p.prefs,p.vetos)}</div>
      <div class="edsec"><span class="lbl">${t('Contas da Steam')}</span>
        <div class="accs">${p.accounts.map(a=>accRow(a.url)).join('')}</div>
        <button type="button" class="btn sm ghost showadd" data-showadd${isNew&&!p.accounts.length?' hidden':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>${t('Adicionar conta')}</button>
        <span class="addacc"${isNew&&!p.accounts.length?'':' hidden'}><input data-f="newacc" placeholder="${t('Cole o link do perfil da Steam')}" aria-label="${t('Nova conta Steam')}"><button type="button" class="btn sm" data-addacc>${t('Adicionar')}</button></span>
      </div>
      <div class="rmsg"></div>
      <div class="acts"><button class="btn sm ghost" data-del>${isNew?t('Descartar'):t('Remover jogador')}</button><button class="btn sm go" data-save ${isNew?'':'disabled'}>${t('Salvar')}</button></div>
    </div></div></div>`;
}
const edSkeleton=()=>Array.from({length:5},()=>`<div class="edrow" aria-hidden="true"><div class="edhead">${SK('40px',40,12,1)}<span class="who">${SK('120px',18)}${SK('150px',13)}</span>${SK('152px',26,8)}<span></span></div></div>`).join('');
function renderEditor(changed){
  const box=$('editor'), keep=new Map();
  if(sync.online===null){box.innerHTML=edSkeleton();$('addPl').disabled=true;return}
  $('addPl').disabled=false;
  if(box.querySelector('.edrow[aria-hidden]')) box.innerHTML='';
  for(const row of box.querySelectorAll('.edrow')) if(row.classList.contains('dirty')||row.contains(document.activeElement)) keep.set(row.dataset.id,row);
  const frag=document.createElement('div');
  for(const p of state.players){
    const k=keep.get(p.id);
    if(k){keep.delete(p.id);if(changed?.has(p.id)&&k.classList.contains('dirty'))k.querySelector('.rmsg').innerHTML=`<span class="warn">${t('Outra pessoa alterou este jogador. Salvar vai sobrescrever com a sua versão.')}</span>`;frag.appendChild(k);continue}
    frag.insertAdjacentHTML('beforeend',rowHTML(p,false));
    if(changed?.has(p.id)) frag.lastElementChild.classList.add('flash');
  }
  for(const [id,row] of keep){ // linhas novas ainda não salvas, ou removidas por outra pessoa durante a edição
    if(!row.classList.contains('new')) row.querySelector('.rmsg').innerHTML=`<span class="warn">${t('Outra pessoa removeu este jogador. Salvar vai recriá-lo.')}</span>`;
    frag.appendChild(row);
  }
  box.replaceChildren(...frag.children);
}
function readRow(row){
  const name=row.querySelector('[data-f=name]').value.trim(), errs=[];
  if(!name) errs.push(t('Informe o nome.'));
  const pf=row.querySelector('.pref');
  const prefs=pf.dataset.set==='1'?[...pf.querySelectorAll('.pc')].map(c=>Number(c.dataset.r)):null;
  if(row.querySelector('[data-f=newacc]').value.trim()) errs.push(t('Há um link no campo de nova conta: clique em "Adicionar conta" ou apague o campo.'));
  const accounts=[...row.querySelectorAll('.acc')].map(c=>({url:c.dataset.url}));
  const vetos=[...row.querySelectorAll('.pc.veto')].map(c=>Number(c.dataset.r));
  return {errs,data:{name,prefs,vetos,accounts}};
}
function markDirty(row){row.classList.add('dirty');row.querySelector('[data-save]').disabled=false;const d=row.querySelector('[data-del]');d.classList.remove('danger');d.textContent=t('Descartar alterações')}
function addAcc(row){
  const inp=row.querySelector('[data-f=newacc]'), msg=row.querySelector('.rmsg'), url=steamUrl(inp.value);
  if(!url){msg.innerHTML=`<span class="err">${t('Cole o link de um perfil da Steam, como https://steamcommunity.com/id/nome/ ou /profiles/7656119…')}</span>`;inp.focus();return}
  if([...row.querySelectorAll('.acc')].some(c=>c.dataset.url.toLowerCase()===url.toLowerCase())){msg.innerHTML=`<span class="err">${t('Essa conta já está neste jogador.')}</span>`;return}
  const other=state.players.find(p=>p.id!==row.dataset.id&&p.accounts.some(a=>a.url.toLowerCase()===url.toLowerCase()));
  row.querySelector('.accs').insertAdjacentHTML('beforeend',accRow(url,true));
  inp.value=''; markDirty(row); row.querySelector('.addacc').hidden=true; row.querySelector('[data-showadd]').hidden=false;
  msg.innerHTML=other?`<span class="warn">${t('Essa conta também está em {n}.',{n:esc(other.name)})}</span>`:'';
}
// Ordenação das preferências: arrastar (mouse ou toque) ou setas do teclado.
function prefChanged(pcs){
  const pf=pcs.closest('.pref'); pf.dataset.set='1'; pf.classList.remove('unset'); pf.querySelector('.st').textContent='';
  [...pcs.children].forEach((c,i)=>c.querySelector('i').textContent=ord(i+1,'m'));
  markDirty(pcs.closest('.edrow'));
}
function flip(pcs,mutate){
  const before=new Map([...pcs.children].map(c=>[c,c.getBoundingClientRect().left]));
  mutate();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for(const c of pcs.children){if(c.classList.contains('drag'))continue;const dx=before.get(c)-c.getBoundingClientRect().left;if(!dx)continue;
    c.style.transition='none';c.style.transform=`translateX(${dx}px)`;requestAnimationFrame(()=>{c.style.transition='transform .18s ease';c.style.transform=''})}
}
let drag=null;
$('editor').addEventListener('pointerdown',e=>{
  const c=e.target.closest('.pc'); if(!c||e.button>0) return;
  e.preventDefault(); c.setPointerCapture(e.pointerId); c.focus({preventScroll:true});
  drag={c,moved:false,pcs:c.parentElement,x0:e.clientX,start:[...c.parentElement.children].map(x=>x.dataset.r).join(''),off:0};
  c.classList.add('drag');
});
$('editor').addEventListener('pointermove',e=>{
  if(!drag) return;
  const {c,pcs}=drag;
  if(!drag.moved&&Math.abs(e.clientX-drag.x0)<6) return;
  drag.moved=true;
  const others=[...pcs.children].filter(x=>x!==c);
  let before=null; for(const o of others){const r=o.getBoundingClientRect();if(e.clientX<r.left+r.width/2){before=o;break}}
  if((before?before.previousElementSibling:pcs.lastElementChild)!==c&&before!==c){
    const left=c.getBoundingClientRect().left;
    flip(pcs,()=>pcs.insertBefore(c,before));
    drag.off+=c.getBoundingClientRect().left-left;
  }
  c.style.transform=`translateX(${e.clientX-drag.x0-drag.off}px)`;
});
function endDrag(){
  if(!drag) return;
  const {c,pcs,start,moved}=drag; drag=null;
  c.classList.remove('drag');
  if(!moved){toggleVeto(c);return} c.style.transition='transform .15s ease'; c.style.transform='';
  setTimeout(()=>{c.style.transition=''},160);
  if([...pcs.children].map(x=>x.dataset.r).join('')!==start) prefChanged(pcs);
}
$('editor').addEventListener('pointerup',endDrag);
$('editor').addEventListener('pointercancel',()=>{if(drag)drag.moved=true;endDrag()});
$('editor').addEventListener('keydown',e=>{
  const c=e.target.closest?.('.pc'); if(!c) return;
  if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleVeto(c);return}
  if(!['ArrowLeft','ArrowRight'].includes(e.key)) return;
  e.preventDefault(); const pcs=c.parentElement;
  const to=e.key==='ArrowLeft'?c.previousElementSibling:c.nextElementSibling?.nextElementSibling;
  if(e.key==='ArrowLeft'&&!to) return; if(e.key==='ArrowRight'&&!c.nextElementSibling) return;
  flip(pcs,()=>pcs.insertBefore(c,to)); c.focus(); prefChanged(pcs);
});
$('editor').addEventListener('input',e=>{const row=e.target.closest('.edrow');if(!row||e.target.dataset.f==='newacc')return;markDirty(row);
  if(e.target.dataset.f==='name'){const b=row.querySelector('.edhead .who b');if(b)b.textContent=e.target.value.trim()||t('Novo jogador')}});
$('editor').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset.f==='newacc'){e.preventDefault();addAcc(e.target.closest('.edrow'))}});
$('editor').addEventListener('click',async e=>{
  const row=e.target.closest('.edrow'); if(!row) return;
  const msg=row.querySelector('.rmsg'), id=row.dataset.id;
  if(e.target.closest('.edhead')){setOpen(row,!row.classList.contains('open'));return}
  if(e.target.closest('[data-showadd]')){e.target.closest('[data-showadd]').hidden=true;const a=row.querySelector('.addacc');a.hidden=false;a.querySelector('input').focus();return}
  if(e.target.closest('[data-addacc]')){addAcc(row);return}
  if(e.target.closest('[data-rmacc]')){e.target.closest('.accrow').remove();markDirty(row);msg.innerHTML='';return}
  if(e.target.closest('[data-save]')){
    const {errs,data}=readRow(row);
    if(errs.length){msg.innerHTML=`<span class="err">${errs.map(esc).join('<br>')}</span>`;return}
    const b=e.target.closest('[data-save]'); b.disabled=true; b.textContent=t('Salvando…');
    try{const r=await req('PUT','/'+encodeURIComponent(id),data);row.classList.remove('dirty','new');row.remove();applyRows([r],false);
      const nr=$('editor').querySelector(`.edrow[data-id="${CSS.escape(id)}"]`);if(nr)nr.classList.add('flash')}
    catch(err){b.disabled=false;b.textContent=t('Salvar');msg.innerHTML=`<span class="err">${esc(err.message)}</span>`}
    return;
  }
  const del=e.target.closest('[data-del]');
  if(del){
    if(row.classList.contains('new')){row.remove();return}
    if(row.classList.contains('dirty')){ // descarta as mudanças e volta à versão salva
      const p=state.players.find(x=>x.id===id);
      if(!p){row.remove();return}
      row.insertAdjacentHTML('afterend',rowHTML(p,false)); row.remove(); return;
    }
    if(!del.classList.contains('danger')){del.classList.add('danger');del.textContent=t('Confirmar remoção');setTimeout(()=>{if(del.isConnected){del.classList.remove('danger');del.textContent=t('Remover jogador')}},4000);return}
    del.disabled=true; del.textContent=t('Removendo…');
    try{const r=await req('DELETE','/'+encodeURIComponent(id));row.remove();edOpen.delete(id);applyRows([r],false)}
    catch(err){del.disabled=false;del.textContent=t('Remover jogador');msg.innerHTML=`<span class="err">${esc(err.message)}</span>`}
  }
});
$('addPl').onclick=()=>{
  const id='p-'+uid();
  $('editor').insertAdjacentHTML('beforeend',rowHTML({id,name:'',prefs:null,accounts:[]},true));
  const nr=$('editor').lastElementChild; edOpen.add(id); nr.querySelector('[data-f=name]').focus(); nr.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
};
