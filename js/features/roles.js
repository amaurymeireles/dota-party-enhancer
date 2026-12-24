// features/roles.js — rooster, sequência de vitórias, ajustes e cálculo de funções.
// Conteúdo extraído de js/app.js (seções roster, sequências, ajustes e cálculo).

// ---------- roster ----------
const selected=()=>state.players.filter(p=>state.sel[p.id]);
const accIdx=p=>Math.min(state.acc[p.id]||0,Math.max(0,p.accounts.length-1));
const activeAcc=p=>p.accounts[accIdx(p)];
const triedAcc=new Set(); // contas já consultadas nesta visita (com ou sem sucesso)
const accLoaded=a=>!a||!!a.persona||!!a.failed||triedAcc.has(a.url);
function accName(a,list){
  if(!a) return t('Sem conta');
  let n=a.persona||(a.failed?t('Perfil não resolvido'):shortAcc(a.url));
  if(a.persona&&list.filter(x=>x.persona===a.persona).length>1) n+=` (${shortAcc(a.url)})`;
  return n;
}
// ---------- sequência de vitórias (foguinho) e de derrotas (nuvem de tempestade) no card ----------
// Vale só a conta selecionada no card. Uma chamada leve ao OpenDota por conta (últimas STREAK_N partidas),
// guardada no navegador por STREAK_TTL. Segue o ajuste "só ranqueadas".
const STREAK_KEY='dota-roles-streak', STREAK_TTL=20*60e3, STREAK_SHOW=12*3600e3, STREAK_N=20, STREAK_MIN=2;
let STREAK=load(STREAK_KEY,{});
for(const k of Object.keys(STREAK)) if(STREAK[k]?.l==null) delete STREAK[k]; // cache de versões antigas não tem as derrotas: consulta de novo
const stkState={}, stkSeen=new Set(); // chave → 'wait' | 'fail'; chaves cujo selo já apareceu (anima só a 1ª vez)
const stkKey=a=>a&&a.accountId!=null?`${a.accountId}:${state.settings.ranked?'r':'a'}`:null;
const stkTier=n=>n>=10?5:n>=7?4:n>=5?3:n>=3?2:1;
const STORM_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fo" d="M6.4 15.6h11.2a4.1 4.1 0 0 0 .5-8.17A5.6 5.6 0 0 0 7.3 6.2a4.7 4.7 0 0 0-.9 9.4z"/><path class="fi" d="M13.3 12.8 9 18.6h3l-1.4 4.6 4.9-6.3h-3l1.9-4.1z"/></svg>';
const FLAME_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fo" d="M13.2 1.8c.5 3.3-1.4 5.1-3 6.9C8.6 10.5 6.5 12.6 6.5 16c0 3.6 2.6 6.2 5.8 6.2 3.4 0 5.9-2.7 5.9-6.2 0-2.6-1.2-4.5-2.6-6-.1 1.5-.7 2.6-1.7 3.2.5-4.1-.4-8.2-.7-11.4z"/><path class="fi" d="M12.4 12.6c.3 1.6-.5 2.4-1.2 3.2-.5.6-.9 1.2-.9 2.1 0 1.4 1 2.5 2.1 2.5 1.2 0 2.1-1.1 2.1-2.5 0-1.8-1.1-3.3-2.1-5.3z"/></svg>';
function streakBadge(a){
  const k=stkKey(a); if(!k) return '';
  const c=STREAK[k];
  if(!c||Date.now()-c.at>=STREAK_SHOW){
    if(stkState[k]==='fail') return `<span class="stk err" role="img" title="${t('Não consegui consultar a sequência de vitórias e derrotas desta conta no OpenDota. Tento de novo na próxima atualização.')}" aria-label="${t('Sequência de vitórias e derrotas indisponível')}">!</span>`;
    return `<span class="stk ld" aria-hidden="true">${SK('40px',24,999)}</span>`;
  }
  const loss=c.l>=STREAK_MIN, n=loss?c.l:c.n;
  if(n<STREAK_MIN) return '';
  const tier=(loss?'l':'')+stkTier(n), txt=c.more?`${n}+`:n, nw=!stkSeen.has(k)&&!c.cached; stkSeen.add(k);
  const when=c.last?' '+t('A última foi em {d}.',{d:new Date(c.last*1e3).toLocaleDateString(LOC(),{day:'2-digit',month:'2-digit'})}):'';
  const tip=(loss?t(c.r?'{n} derrotas seguidas nas últimas partidas ranqueadas desta conta.':'{n} derrotas seguidas nas últimas partidas desta conta.',{n:txt})
    :t(c.r?'{n} vitórias seguidas nas últimas partidas ranqueadas desta conta.':'{n} vitórias seguidas nas últimas partidas desta conta.',{n:txt}))+when;
  return `<span class="stk${nw?' new':''}" data-t="${tier}" role="img" title="${tip}" aria-label="${t(loss?'{n} derrotas seguidas':'{n} vitórias seguidas',{n:txt})}">${loss?STORM_SVG:FLAME_SVG}${txt}</span>`;
}
// '' sem sequência; 1–5 vitórias; 'l1'–'l5' derrotas (vira data-fire do card)
function streakTier(a){const c=STREAK[stkKey(a)];if(!c||Date.now()-c.at>=STREAK_SHOW) return '';return c.n>=STREAK_MIN?String(stkTier(c.n)):c.l>=STREAK_MIN?'l'+stkTier(c.l):''}
async function fetchStreak(a){
  const k=stkKey(a), ranked=!!state.settings.ranked;
  const shared=await matchList(a.accountId,{need:STREAK_N});
  let at=shared.at, list=shared.rows.slice(0,STREAK_N).sort((x,y)=>y.start_time-x.start_time);
  // conta a sequência a partir da partida mais recente: vitórias (n) ou derrotas (l); só uma delas passa de 0
  const won=m=>m.radiant_win==null?null:(m.player_slot<128)===m.radiant_win;
  const run=()=>{const first=list.length?won(list[0]):null; let s=0; if(first!=null) for(const m of list){if(won(m)!==first) break; s++} return [first,s]};
  let [first,s]=run();
  // poucas partidas no período e a sequência vai até o fim delas: ela pode continuar em partidas mais antigas
  if(list.length<STREAK_N&&s===list.length){
    const prm={limit:STREAK_N,project:['start_time','radiant_win','player_slot']}; if(ranked) prm.lobby_type=7;
    at=Date.now(); list=(await api(`/players/${a.accountId}/matches`,prm)).sort((x,y)=>y.start_time-x.start_time);
    [first,s]=run();
  }
  const n=first===true?s:0, l=first===false?s:0;
  STREAK[k]={at,n,l,more:s>=STREAK_N&&list.length>=STREAK_N,last:list[0]?.start_time||null,r:ranked};
}
// Busca as contas selecionadas nos cards cujo dado venceu, 2 por vez, sem passar de STREAK_N partidas cada.
function loadStreaks(){ // contas já em consulta ('wait') ficam de fora, então chamadas seguidas não duplicam pedidos
  const todo=[...new Map(state.players.map(activeAcc).filter(a=>{const k=stkKey(a);return k&&stkState[k]!=='wait'&&(!STREAK[k]||Date.now()-STREAK[k].at>=STREAK_TTL)}).map(a=>[stkKey(a),a])).values()];
  if(!todo.length) return Promise.resolve();
  todo.forEach(a=>{stkState[stkKey(a)]='wait'});
  const one=async()=>{while(todo.length){const a=todo.shift(),k=stkKey(a);
    try{await fetchStreak(a);delete stkState[k];save(STREAK_KEY,STREAK)}catch(e){stkState[k]='fail';if(/Limite/.test(e.message))todo.splice(0).forEach(x=>{stkState[stkKey(x)]='fail'})}
    renderRoster();
  }};
  return Promise.all([one(),one()]).then(()=>{
    // esquece contas que não estão mais em nenhum jogador
    const ids=new Set(state.players.flatMap(p=>p.accounts.map(a=>String(a.accountId))));
    for(const k of Object.keys(STREAK)) if(!ids.has(k.split(':')[0])) delete STREAK[k];
    save(STREAK_KEY,STREAK);
  });
}
for(const k of Object.keys(STREAK)) if(STREAK[k]) STREAK[k].cached=true; // selos vindos do cache não fazem a animação de entrada
const expanded=new Set(); // cards abertos para fixar posição (só nesta tela, não é salvo)
function renderRoster(){
  $('roster').innerHTML=state.players.map(p=>{
    const on=!!state.sel[p.id], a=activeAcc(p), lock=state.sel[p.id]?.lock||null;
    const vt=p.vetos||[];
    const prefs=p.prefs?p.prefs.map(x=>`<i class="${vt.includes(x)?'vt':''}" style="--c:var(--p${x})" ${vt.includes(x)?`title="${t('Pos {x} vetada',{x})}"`:''}>${x}</i>`).join(''):(vt.length?`<em>${t('a definir · veta {list}',{list:vt.join(t(' e '))})}</em>`:`<em>${t('preferência a definir')}</em>`);
    const ld=accLoaded(a);
    const av=!ld?SK('100%',44,10,1):a?.avatar?`<img src="${esc(a.avatar)}" alt="" loading="lazy">`:esc(p.name.slice(0,1).toUpperCase());
    const opts=p.accounts.length?p.accounts.map((x,i)=>`<option value="${i}" ${i===accIdx(p)?'selected':''}>${esc(accName(x,p.accounts))}</option>`).join(''):`<option>${t('Sem conta cadastrada')}</option>`;
    const op=on&&expanded.has(p.id);
    const xp=op?'':lock?`<span class="lkb" style="--c:var(--p${lock})">Pos ${lock}</span>`:t('Fixar');
    const ft=ld?streakTier(a):'';
    return `<div class="pl ${on?'on':''} ${op?'open':''}"${ft?` data-fire="${ft}"`:''} data-id="${esc(p.id)}">
      <div class="head">
        <button class="hb" data-act="main" aria-pressed="${on}" ${on?`aria-expanded="${op}"`:''} title="${on?(op?t('Clique para recolher'):t('Clique de novo para fixar uma posição')):t('Clique para selecionar')}">
          <span class="av">${av}</span>
          <span class="nm"><b>${esc(p.name)}</b><small>${p.accounts.length?tn(p.accounts.length,'{n} conta Steam','{n} contas Steam'):t('Sem conta')}</small></span>
          <span class="xp" aria-hidden="true">${xp}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span>
        </button>
        <button class="tg" data-act="tog" aria-pressed="${on}" aria-label="${t(on?'Tirar {n} da seleção':'Colocar {n} na seleção',{n:esc(p.name)})}" title="${on?t('Tirar da seleção'):t('Selecionar')}"><span class="chk">${on?'✓':''}</span></button>
      </div>
      <div class="body">
        <div class="prefs"><span class="prefl" title="${t('Preferência, da maior para a menor')}">${prefs}</span>${ld?streakBadge(a):''}</div>
        <label class="field"><span>${t('Conta Steam')}</span>${ld?`<div class="sel"><select data-act="acc" ${p.accounts.length?'':'disabled'}>${opts}</select></div>`:SK('100%',44,10,1)}</label>
        ${a&&a.accountId==null&&a.failed?`<div class="warnline">${t('Não consegui obter o ID desta conta. Calcule para tentar de novo ou vincular manualmente.')}</div>`:''}
        ${op?`<div class="field"><span>${t('Fixar posição')}</span><div class="seg">
          <button data-lock="" class="${lock?'':'act'}">${t('Livre')}</button>
          ${[1,2,3,4,5].map(r=>`<button data-lock="${r}" ${vt.includes(r)?'disabled':''} class="${lock===r?'act':''}" style="--c:var(--p${r})" title="${POS[r]}${vt.includes(r)?' '+t('(vetada)'):''}">${r}</button>`).join('')}
        </div></div>`:''}
      </div></div>`}).join('');
  const n=selected().length; $('count').innerHTML=`${n}/5<span class="lg"> ${t('jogando')}</span>`; $('dots').innerHTML=[0,1,2,3,4].map(k=>`<i class="${k<n?'on':''}"></i>`).join('');
  renderReview(); // nomes e avatares do Match Review acompanham os perfis
}
$('roster').addEventListener('click',e=>{
  const card=e.target.closest('.pl'); if(!card) return; const id=card.dataset.id;
  // 1º clique no card seleciona; com o card já selecionado, o clique abre ou fecha a opção de fixar posição.
  // O círculo de marcação sempre alterna a seleção.
  const act=e.target.closest('[data-act]')?.dataset.act;
  if(act==='main'&&state.sel[id]){expanded.has(id)?expanded.delete(id):expanded.add(id);renderRoster();return}
  if(act==='main'||act==='tog'){
    if(state.sel[id]){delete state.sel[id];expanded.delete(id);if(!selected().length)clearResults()}
    else{ if(selected().length>=5){setStatus(t('Máximo de 5 jogadores.'),true);return} state.sel[id]={lock:null}}
    persist();renderRoster();return;
  }
  const lb=e.target.closest('[data-lock]');
  if(lb&&state.sel[id]){state.sel[id].lock=lb.dataset.lock?Number(lb.dataset.lock):null;persist();renderRoster();if(last)compute()}
});
$('roster').addEventListener('change',e=>{
  if(e.target.dataset.act!=='acc') return;
  const id=e.target.closest('.pl').dataset.id; state.acc[id]=Number(e.target.value); persist(); renderRoster(); loadStreaks();
  if(last&&state.sel[id]){renderStats();run(false,{scroll:false})} // os dados da conta antiga viram blocos de carregamento na hora; o cálculo traz os da conta nova
});
function clearResults(){last=null;['resultSec','matrixSec','statsSec'].forEach(id=>$(id).hidden=true);$('board').innerHTML='';$('total').innerHTML='';$('alts').innerHTML='';setStatus('')}
$('clear').onclick=()=>{state.sel={};expanded.clear();persist();renderRoster();clearResults()};
function setStatus(t,bad){const s=$('status');s.textContent=t;s.className=bad?'err':'mute'}

// ---------- ajustes ----------
function renderSettings(){
  $('ranked').checked=!!state.settings.ranked;$('optRot').checked=!!state.settings.rot;$('optSyn').checked=!!state.settings.syn;renderOpts();$('days').value=state.settings.days;$('limit').value=state.settings.limit;
}
$('ranked').onchange=e=>{state.settings.ranked=e.target.checked;persist();renderRoster();loadStreaks()};
const rotTxt=()=>histCache.err&&!histCache.rows.length?t('Não foi possível ler o histórico ({e}).',{e:histCache.err}):tn(histCache.rows.length,'{n} composição confirmada nos últimos {d} dias.','{n} composições confirmadas nos últimos {d} dias.',{d:ROT_DAYS});
function renderOpts(){
  $('rotX').innerHTML=state.settings.rot?`<span class="mute" id="rotInfo">${histCache.at?rotTxt():SK('260px',14)}</span>`:'';
  $('synX').innerHTML='';
  if(state.settings.rot&&!histCache.at) loadHistory().then(()=>{const e=$('rotInfo');if(e)e.textContent=rotTxt()});
}
$('optRot').onchange=e=>{state.settings.rot=e.target.checked;persist();renderOpts();if(last)run(false)};
$('optSyn').onchange=e=>{state.settings.syn=e.target.checked;persist();renderOpts();if(last)run(false)};
$('days').onchange=e=>{state.settings.days=Number(e.target.value);persist()};
$('limit').onchange=e=>{state.settings.limit=Number(e.target.value);persist()};

// ---------- cálculo ----------
let running=false;
function skeleton(){
  if(last) return;
  $('resultSec').hidden=false;$('total').innerHTML='';$('alts').innerHTML='';
  $('board').innerHTML=[1,2,3,4,5].map(r=>`<div class="slot skel" style="--c:var(--p${r})"><span class="pos">Pos ${r} · ${POS[r]}</span><span class="ph" style="width:70%;height:26px;margin-top:auto"></span><span class="ph" style="width:90%"></span><span class="ph" style="width:55%"></span></div>`).join('');
}
// Cada cálculo tem um número: se outro começar no meio (ex.: troca de conta durante a busca), o antigo para e não grava mais nada.
let runTok=0;
async function run(force,{scroll=true}={}){
  const ps=selected();
  if(!ps.length){setStatus(t('Selecione pelo menos um jogador.'),true);return}
  const tok=++runTok, stale=()=>tok!==runTok;
  running=true;
  const {days,limit}=state.settings;
  const planned=ps.reduce((n,p)=>{const a=activeAcc(p);if(!a)return n;const c=a.accountId!=null&&load(cacheKey('opendota',a.accountId),null);
    return n+(a.accountId==null?2:0)+(force||!c||Date.now()-c.at>=TTL?2:0)},0);
  progStart(planned,t('Preparando…'));
  skeleton();
  // a rolagem começa já no clique, até onde a composição aparece; o que muda acima dela depois é compensado sem segunda rolagem (pinResult)
  // enquanto carrega, a seção ocupa ao menos uma tela: sem isso a página é curta demais para a rolagem chegar até ela
  if(scroll){$('resultSec').style.minHeight=innerHeight+'px';pinResult(true);requestAnimationFrame(()=>toResult(true))}
  try{
  if(ps.some(p=>activeAcc(p)&&activeAcc(p).accountId==null)){progLabel(t('Consultando perfis da Steam…'));await hydrate(false);if(stale())return}
  let i=0;
  for(const p of ps){
    const a=activeAcc(p); i++;
    if(!a||a.accountId==null){data[p.id]={status:'noid'};continue}
    progLabel(t('Buscando estatísticas de {n} ({i}/{t})',{n:p.name,i,t:ps.length}));
    let got;
    try{const raw=await fetchAccount(a,force);got={status:'ok',raw,accId:a.accountId}}
    catch(err){got={status:'err',msg:err.message||t('Falha de rede'),accId:a.accountId}}
    if(stale()) return;
    data[p.id]=got;
    if(state.settings.syn&&got.status==='ok'){progLabel(t('Buscando parceiros de {n}…',{n:p.name}));let pe=null;try{pe=await fetchPeers(a,force)}catch(e){}if(stale())return;got.peers=pe}
  }
  const okIds=ps.filter(p=>data[p.id]?.status==='ok');
  const bench=await ensureBench(okIds.flatMap(p=>heroesOf(data[p.id].raw))), benchMissing=bench.missing;
  if(stale()) return;
  // PR 4 — rating híbrido do servidor (65/35 Skill:WinRate): se houver linha pré-computada para a
  // conta, a nota numérica exibida passa a ser a híbrida; confiança/radar/jogos continuam derivados
  // no navegador. Sem linha, mantém o rate() local e mostra um aviso discreto (use Recálculo).
  const RATINGS_KEY='dota-roles-ratings'; let srvRatings=[], srvRef=null; // (A) busca /ratings independente do fetchAccount
  try{
    const rj=await workerGet('/ratings');
    srvRef=rj.ref||null;
    const cache={at:Date.now(),r:rj.ratings||[],ref:srvRef}; try{save(RATINGS_KEY,cache)}catch(e){}
    srvRatings=Array.isArray(rj.ratings)?rj.ratings:[];
  }catch(e){
    const c=load(RATINGS_KEY,null); if(c&&c.r){srvRatings=c.r; srvRef=c.ref||null} // fallback do último fetch
  }
  if(stale()) return;
  // srvRef: referência de mortes e assistências do grupo; sem ela o cálculo local ignora as duas.
  for(const p of okIds){data[p.id].an=analyze(data[p.id].raw);data[p.id].rt=rate(data[p.id].an,srvRef)}
  const srvByAcc=new Map(srvRatings.map(r=>[r.account_id,r.positions||[]]));
  // [PR 4e] Merge para TODOS os selecionados com conta ativa e notas no servidor (não só os okIds):
  // se a busca local falhou (fetchAccount -> 429) não deixamos a nota sumir — a nota híbrida do
  // servidor (sem OpenDota) aparece no card, com confiança/jogos neutros ("—"). Montamos um holder
  // mínimo quando não há data[p.id].rt. Sem dados locais NÃO fabricamos radar/confiança/jogos.
  for(const p of ps){
    const acc=activeAcc(p); if(!acc||!Number.isInteger(acc.accountId)) continue;
    const posAry=srvByAcc.get(acc.accountId); if(!posAry||!posAry.length) continue;
    // holder mínimo quando a busca local falhou (sem data[p.id].rt): só posições do servidor.
    if(!data[p.id]?.rt){
      const rt={pos:{},radar:null,effHeroes:0,scoredN:0,overall:null,srvOnly:true};
      for(const s of posAry){
        if(!Number.isFinite(s.rating)) continue;
        // +PR4e games: a nota do servidor traz o nº de partidas usadas (s.games) — mostramos esse valor.
        rt.pos[s.pos]={g:Number.isInteger(s.games)?s.games:0,n:Number.isInteger(s.games)?s.games:0,skill:s.rating,conf:null,winc:null,wr:null,srv:true,srvOnly:true,srvSkill:Number.isFinite(s.skill)?s.skill:null,srvN:Number.isFinite(s.n_eff)?s.n_eff:null};
      }
      data[p.id].rt=rt;
    }else{
      for(const s of posAry){
        if(!Number.isFinite(s.rating)) continue;
        const rt=data[p.id].rt.pos[s.pos]||(data[p.id].rt.pos[s.pos]={g:0,n:0,skill:50,conf:0,winc:null,wr:null,srv:true});
        rt.skill=s.rating; rt.srv=true;
        // rt.skill passa a ser a nota híbrida (número e distribuição); o skill de verdade fica à parte.
        rt.srvSkill=Number.isFinite(s.skill)?s.skill:null; rt.srvN=Number.isFinite(s.n_eff)?s.n_eff:null;
        if(Number.isInteger(s.games)) rt.g=s.games; // servidor tem o nº de partidas -> mostra esse
      }
    }
  }
  // Só mostrar o aviso "use Recálculo" para contas que REALMENTE não têm nota no servidor.
  // (algum selecionado com conta válida ficou sem linha no /ratings).
  const srvMissing=ps.some(p=>{const a=activeAcc(p); return a&&Number.isInteger(a.accountId)&&!srvByAcc.has(a.accountId)});
  if(state.settings.rot){progLabel(t('Lendo o histórico do rodízio…'));await loadHistory(true);if(stale())return}
  running=false; progEnd();
  const errs=ps.filter(p=>data[p.id]?.status!=='ok').length;
  const base=(errs?tn(errs,'{n} jogador sem dados: usando só preferência para ele.','{n} jogadores sem dados: usando só preferência para eles.'):benchMissing?t('Referências de desempenho: {ok} de {n} heróis prontos. O restante está sendo baixado em segundo plano e entra no próximo cálculo; até lá, essas partidas contam só para jogos e vitórias.',{ok:bench.total-benchMissing,n:bench.total}):t('Dados atualizados ({s}).',{s:'OpenDota'}))
    +(srvMissing?' '+t('Rating do servidor ainda não disponível para todas as contas — use Recálculo.'):'');
  setStatus(base,!!errs);
  renderRoster(); compute(); $('resultSec').style.minHeight='';
  pinResult(false,1000); // a barra de progresso some logo depois
  }catch(e){
    // um erro no meio não pode deixar a barra de progresso presa nem o resultado antigo como se fosse o novo
    if(stale()) return;
    console.error(e); running=false; $('resultSec').style.minHeight=''; pinResult(false,1000); progEnd(); setStatus(t('O cálculo falhou: {m}',{m:e.message||t('erro desconhecido')}),true);
  }
}
$('calc').onclick=()=>run(false);
$('refresh').onclick=()=>run(true);

function compute(){
  const ps=selected().map(p=>{const l=state.sel[p.id]?.lock||null;return {...p,lock:l&&!(p.vetos||[]).includes(l)?l:null}});
  if(!ps.length) return;
  const rts=ps.map(p=>data[p.id]?.accId===activeAcc(p)?.accountId?data[p.id].rt:null);
  const def=ps.map(p=>state.settings.rot?rotDeficit(p):0);
  const scores=ps.map((p,i)=>{const o={};[1,2,3,4,5].forEach(r=>o[r]=utility(p,rts[i],r,def[i]));return o});
  let syn=null;
  if(state.settings.syn){const info=ps.map(p=>({acc:activeAcc(p)?.accountId,peers:data[p.id]?.peers}));syn=info.map(a=>info.map(b=>synergy(a,b)))}
  const sol=solve(ps,scores,syn);
  if(!sol.length){clearResults();setStatus(t('Nenhuma combinação possível: os vetos e as posições fixadas dos jogadores selecionados se chocam. Ajuste uma fixação ou um veto.'),true);return}
  // Posição de cada jogador no grupo selecionado, por posição (contexto de grupo)
  const groupRank={};
  // quem vetou a posição fica fora do ranking dela: o melhor da coluna é o primeiro que pode jogá-la
  for(const r of [1,2,3,4,5]){const ord=ps.map((p,i)=>[i,scores[i][r].skill]).filter(([i])=>!(ps[i].vetos||[]).includes(r)).sort((a,b)=>b[1]-a[1]);ord.forEach(([i],k)=>{(groupRank[i]=groupRank[i]||{})[r]=k+1})}
  last={ps,scores,sol,syn,def,rts,groupRank,pick:0,confirmed:false};
  renderResult();renderMatrix();renderStats();
}
// Letras de uma nota: 1ª do número mostrado, 2ª do skill do servidor (sem servidor, só uma).
// Menos de LOW_N partidas avaliadas na posição: "!" neutro no lugar das letras.
const isLow=s=>(s.srvN??s.n??0)<LOW_N;
const gradeColor=s=>isLow(s)?LOW_C:GRADE_C[gradeOf(s.skill)];
const gradeText=s=>isLow(s)?t('Amostra pequena'):s.srvSkill!=null?t('letra da nota {a}, letra do skill {b}',{a:gradeOf(s.skill),b:gradeOf(s.srvSkill)}):gradeOf(s.skill);
const gradeChip=n=>{const g=gradeOf(n);return `<span class="gr g${g}" style="--gc:${GRADE_C[g]}">${g}</span>`};
function gradeMarks(s,caps){
  if(isLow(s)) return `<button type="button" class="gr glow" data-lowtip="${t('Amostra pequena')}" aria-label="${t('Amostra pequena')}">!</button>`;
  if(s.srvSkill==null) return gradeChip(s.skill);
  const one=(v,cap)=>caps?`<span class="gcap">${gradeChip(v)}<small>${cap}</small></span>`:gradeChip(v);
  return `<span class="gpair">${one(s.skill,t('nota'))}${one(s.srvSkill,t('skill'))}</span>`;
}
const gradeLegend=list=>{const two=list.some(s=>!isLow(s)&&s.srvSkill!=null), low=list.some(isLow);
  const txt=[two?t('Letras: nota, depois skill'):'',low?'! = '+t('Amostra pequena'):''].filter(Boolean).join(' · ');
  return txt?`<p class="meta glegend">${txt}</p>`:''};
const confBars=c=>`<span class="conf" title="${t('Confiança {p}%',{p:Math.round(c*100)})}">${[.25,.5,.75].map(t=>`<i class="${c>=t?'on':''}"></i>`).join('')}</span>`;
// Barra do rating com divisores nos limites de cada classe (F|D|C|B|A|S).
const GRADE_CUTS=[50,60,70,80,90];
const skBar=v=>`<div class="skbar"${v==null?'':` style="--v:${Math.round(v)}%"`} role="img" aria-label="${v==null?t('Sem nota'):t('Skill Rating {v} de 100',{v:Math.round(v)})}">${v==null?'':'<i></i>'}${GRADE_CUTS.map(t=>`<s style="left:${t}%"></s>`).join('')}</div>`;
// Contagem do número do rating até o valor final (sem animação com movimento reduzido).
function countUp(root){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('.rt b[data-v]').forEach(el=>{
    const v=+el.dataset.v, delay=parseFloat(getComputedStyle(el.closest('.slot,.tm')||el).getPropertyValue('--d'))*1000||0, dur=900;
    el.textContent='0';let t0=null;
    const step=t=>{if(t0==null)t0=t+delay;const k=Math.min(1,Math.max(0,(t-t0)/dur));el.textContent=Math.round(v*(1-Math.pow(1-k,4)));if(k<1)requestAnimationFrame(step)};
    requestAnimationFrame(step);
  });
}

function renderResult(){
  const {ps,scores,sol}=last, best=sol[last.pick||0], byPos={};
  best.a.forEach((r,i)=>byPos[r]=i);
  $('resultSec').hidden=false;
  const confShort=c=>t(c>=.75?'alta':c>=.5?'média':c>=.25?'baixa':'mínima');
  $('board').innerHTML=[1,2,3,4,5].map(r=>{
    const i=byPos[r];
    if(i==null) return `<div class="slot empty" style="--c:var(--p${r})"><span class="pos">Pos ${r} · ${POS[r]}</span><span class="who">${t('Aleatório')}</span>
      <div class="rt"><b>—</b></div>${skBar(null)}
      <dl class="kv"><dt>${t('Confiança')}</dt><dd>—</dd><dt>${t('Preferência')}</dt><dd>—</dd><dt>${t('Jogos')}</dt><dd>—</dd></dl><div class="tags"><span>${t('completada no matchmaking')}</span></div><div class="picks"></div></div>`;
    const p=ps[i], sc=scores[i][r], rk=p.prefs?p.prefs.indexOf(r)+1:null, g=isLow(sc)?'low':gradeOf(sc.skill);
    const tags=[p.lock?`<span>${t('fixado')}</span>`:'', last.def&&last.def[i]>=.2?`<span class="rot">${t('prioridade de rodízio')}</span>`:''].join('');
    return `<div class="slot fresh t${g}" style="--c:var(--p${r});--gc:${gradeColor(sc)};--d:${(r-1)*.08}s"><span class="pos">Pos ${r} · ${POS[r]}</span><span class="who" title="${esc(p.name)}">${esc(p.name)}</span>
      <div class="rt" title="${t('Skill Rating {v} de 100 · classe {g}',{v:Math.round(sc.skill),g:gradeText(sc)})}"><b data-v="${Math.round(sc.skill)}">${Math.round(sc.skill)}</b>${gradeMarks(sc,true)}</div>
      ${skBar(sc.skill)}
      <dl class="kv"><dt>${t('Confiança')}</dt><dd>${sc.srvOnly?'—':confBars(sc.conf)+confShort(sc.conf)}</dd>
        <dt>${t('Preferência')}</dt><dd>${rk?ord(rk):t('a definir')}</dd>
        <dt>${t('Jogos')}</dt><dd>${sc.g&&sc.g>0?nf(sc.g):t('nenhum')}</dd></dl>
      <div class="tags">${tags}</div><div class="picks" data-pos="${r}"></div></div>`;
  }).join('');
  countUp($('board'));
  renderPicks();
  const CP={1:'Carry',2:'Mid',3:'Off',4:'Sup 4',5:'Sup 5'};
  const txt=best.a.map((r,i)=>({r,n:ps[i].name})).sort((a,b)=>a.r-b.r).map(x=>`${CP[x.r]} - ${x.n}`).join('\n');
  const teamSkill=best.a.reduce((s,r,i)=>s+scores[i][r].skill,0)/ps.length;
  // Média: duas letras só quando os cinco têm skill do servidor.
  const picked=best.a.map((r,i)=>scores[i][r]);
  const team={skill:teamSkill,n:LOW_N,srvSkill:picked.every(s=>s.srvSkill!=null)?picked.reduce((a,s)=>a+s.srvSkill,0)/picked.length:null};
  let synHtml='';
  if(last.syn){
    const at={};best.a.forEach((r,k)=>at[r]=k);
    const duos=[[1,5,'Safe lane'],[3,4,'Off lane']].map(([x,y,lane])=>{const a=at[x],b=at[y];if(a==null||b==null)return '';const v=last.syn[a][b], wr=v.g?Math.round(v.wr*100):null;
      const st=wr==null?'':wr>=50?'up':'dn';
      return `<div class="duo ${st}"><div class="dh"><span class="pp" style="--c:var(--p${x})">${x}</span><span class="pp" style="--c:var(--p${y})">${y}</span><span class="lane">${t(lane)}</span>${wr==null?'':`<span class="ds">${t(wr>=50?'boa':'fraca')}</span>`}</div>
        <b class="dnm" title="${esc(ps[a].name)} + ${esc(ps[b].name)}">${esc(ps[a].name)} + ${esc(ps[b].name)}</b>
        <div class="dw">${wr==null?`<span class="mute">${t('sem jogos juntos')}</span>`:`<b>${wr}%</b><span>${tn(v.g,'em {n} jogo juntos','em {n} jogos juntos')}</span>`}</div>
        <div class="wbar" role="img" aria-label="${wr==null?t('sem jogos juntos'):t('{p}% de vitórias',{p:wr})}">${wr==null?'':`<i style="--v:${wr}%"></i>`}<s></s></div></div>`}).join('');
    if(duos) synHtml=`<div class="syn"><h3>${t('Sinergia das duplas')}</h3><div class="duos">${duos}</div></div>`;
  }
  const tg=gradeOf(teamSkill), cpI='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>', okI='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  $('total').innerHTML=`<div class="tm fresh t${tg}" style="--gc:${GRADE_C[tg]};--d:.45s"><div class="tmr"><span class="lbl">${t('Skill médio do time')}</span>
      <div class="rt" title="${t('Média de {v} de 100 · classe {g}',{v:Math.round(teamSkill),g:gradeText(team)})}"><b data-v="${Math.round(teamSkill)}">${Math.round(teamSkill)}</b>${gradeMarks(team,true)}</div>${skBar(teamSkill)}</div>
    <div class="tma"><button class="btn sm cp" id="copyRes"><span class="ci">${cpI}<svg class="ck" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span class="cl"><span>${t('Copiar')}</span><span aria-hidden="true">${t('Copiado')}</span></span><span class="srh" id="copyLive" aria-live="polite"></span></button>${DRAFT_ON?`<button type="button" class="btn sm drgo" id="drGo" style="--hold:${DR_HOLD_MS}ms" aria-label="${t('Escolher composição: segure para abrir o Assistente de Seleção com estes jogadores.')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h6v7H4zM14 13h6v7h-6z"/><path d="M14 4h6v5h-6zM4 15h6v5H4z" opacity=".6"/></svg><span class="hl"><span>${t('Escolher composição')}</span><span aria-hidden="true">${t('Segurando…')}</span><span aria-hidden="true">${t('Segure até completar')}</span></span><i class="fill" aria-hidden="true"></i></button>`:''}${state.settings.rot?`<button class="btn sm cf${last.confirmed?' ok':''}" id="confirmRes" ${last.confirmed?'disabled':''}>${okI}<span>${last.confirmed?t('Composição confirmada ✓'):t('Confirmar composição')}</span></button>`:''}<span class="mute" id="copyMsg" aria-live="polite"></span></div></div>${gradeLegend(picked)}${synHtml}`;
  countUp($('total'));
  if(DRAFT_ON) holdButton($('drGo'),DR_HOLD_MS,drFromRoles);
  // Ao copiar, o próprio botão confirma: pulso + check desenhado; volta a ficar clicável quando a animação termina.
  $('copyRes').onclick=async e=>{const b=e.currentTarget;if(b.classList.contains('done'))return;
    try{await navigator.clipboard.writeText(txt)}catch(err){$('copyMsg').textContent=txt;return}
    b.classList.add('done');b.setAttribute('aria-disabled','true');$('copyLive').textContent=t('Copiado.');
    setTimeout(()=>{b.classList.remove('done');b.removeAttribute('aria-disabled');const l=$('copyLive');if(l)l.textContent=''},1400)};
  if($('confirmRes')) $('confirmRes').onclick=async e=>{
    const b=e.currentTarget, bl=b.lastElementChild; b.disabled=true; bl.textContent=t('Confirmando…');
    try{
      const t0=performance.now(); let r;
      try{r=await fetch(WORKER+'/history',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({players:best.a.map((pos,k)=>({id:ps[k].id,pos}))})})}finally{callDone(performance.now()-t0)}
      if(!r.ok) throw new Error(tw((await r.json().catch(()=>({}))).error)||t('Worker respondeu {s}',{s:r.status}));
      last.confirmed=true; histCache.at=0; bl.textContent=t('Composição confirmada ✓'); b.classList.add('ok');
      $('copyMsg').textContent=t('Registrada para o rodízio.');
    }catch(err){b.disabled=false;bl.textContent=t('Confirmar composição');$('copyMsg').textContent=t('Não foi possível confirmar: {e}',{e:err.message})}
  };
  // Alternativas = as 4 melhores distribuições menos a que está na tela; a diferença é sempre em relação à atual.
  const cur=last.pick||0, alts=sol.slice(0,Math.max(4,cur+1)).map((s,k)=>({s,k})).filter(x=>x.k!==cur).slice(0,3);
  const arw='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M9 4.5 12.5 8 9 11.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  $('alts').innerHTML=alts.length?`<div class="alh"><h3>${t('Alternativas próximas')}</h3><p class="mute">${t('Toque em uma para usá-la como composição sugerida. Os chips mostram só quem muda em relação à atual, e o número é a diferença em pontos por jogador.')}</p></div>`+alts.map(({s,k})=>{
    const diff=s.a.map((r,i)=>({r,i})).filter(x=>best.a[x.i]!==x.r).map(x=>`<span class="mv" title="${t('{n} sai da Pos {a} e vai para a Pos {b}',{n:esc(ps[x.i].name),a:best.a[x.i],b:x.r})}"><b>${esc(ps[x.i].name)}</b><i class="pp" style="--c:var(--p${best.a[x.i]})">${best.a[x.i]}</i>${arw}<i class="pp" style="--c:var(--p${x.r})">${x.r}</i></span>`).join('');
    const dv=(s.s-best.s)/ps.length, up=dv>0.05, dt=(up?'+':'−')+Math.abs(dv).toFixed(1);
    return `<button type="button" class="alt" data-k="${k}" aria-label="${t('Usar a alternativa #{k} como composição sugerida',{k:k+1})}"><span class="ak">#${k+1}</span><div class="mvs">${diff}${k===0?`<span class="top">${t('melhor pontuação')}</span>`:''}</div><span class="d${up?' up':''}" title="${t('{v} pontos por jogador',{v:dt})}">${dt}</span><span class="go" aria-hidden="true"><span>${t('Usar')}</span><svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>`}).join(''):'';
  $('alts').querySelectorAll('.alt').forEach(b=>b.onclick=()=>pickAlt(+b.dataset.k));
}
// Troca a composição sugerida por uma alternativa: refaz cards, painel do time, sinergia, alternativas e matriz.
function pickAlt(k){
  if(!last||!last.sol[k]||k===last.pick) return;
  last.pick=k; last.confirmed=false;
  renderResult(); renderMatrix();
  toResult(false);
}
// Leva a tela até a composição sugerida com rolagem suave (instantânea com animações reduzidas), descontando o cabeçalho fixo do celular.
// force=false: só rola se a composição não estiver já no alto da tela (o usuário pode ter rolado durante o cálculo).
let trUntil=0;
function toResult(force){
  const sec=$('resultSec'); if(!sec||sec.hidden) return;
  const off=drHeadH()+12, top=sec.getBoundingClientRect().top-off;
  if(!force&&top>=-4&&top<=innerHeight*.25) return;
  const rm=matchMedia('(prefers-reduced-motion: reduce)').matches;
  trUntil=rm?0:performance.now()+1500;
  scrollTo({top:Math.max(0,scrollY+top),behavior:rm?'auto':'smooth'});
}
addEventListener('scrollend',()=>{trUntil=0});
// Durante o cálculo, a composição fica presa no lugar da tela: o que muda acima dela (barra de progresso, avisos, lista de jogadores)
// é compensado antes de a tela ser desenhada, sem segunda rolagem visível. Se a rolagem suave ainda está a caminho, só corrige o destino.
// Para assim que a pessoa rola por conta própria.
const pin={on:false,y:0,tm:0};
const resTop=()=>$('resultSec').getBoundingClientRect().top+scrollY;
function pinResult(on,after=0){
  clearTimeout(pin.tm);
  // a ancoragem de rolagem do navegador ficaria compensando junto: desligada enquanto a composição está presa
  if(on){pin.on=true;pin.y=resTop();document.documentElement.style.overflowAnchor='none';return}
  pin.tm=setTimeout(unpin,after);
}
function unpin(){clearTimeout(pin.tm);pin.on=false;document.documentElement.style.overflowAnchor=''}
['wheel','touchstart','keydown'].forEach(ev=>addEventListener(ev,()=>{if(pin.on)unpin()},{passive:true}));
if(window.ResizeObserver){
  const ro=new ResizeObserver(()=>{
    if(!pin.on||$('resultSec').hidden) return;
    const y=resTop(), dy=y-pin.y; pin.y=y;
    if(Math.abs(dy)<1) return;
    if(performance.now()<trUntil) toResult(true); else scrollBy({top:dy,behavior:'instant'});
  });
  ['roster','bar'].forEach(id=>ro.observe($(id)));
}

function renderMatrix(){
  const {ps,scores,sol,groupRank}=last; $('matrixSec').hidden=false;
  // maior nota (arredondada, empates incluídos) de cada posição, ignorando quem a vetou
  const colTop={};[1,2,3,4,5].forEach(r=>{const v=ps.filter(p=>!(p.vetos||[]).includes(r)).map(p=>Math.round(scores[ps.indexOf(p)][r].skill));colTop[r]=v.length?Math.max(...v):null});
  $('matrix').innerHTML=`<thead><tr><th>${t('Jogador')}</th>${[1,2,3,4,5].map(r=>`<th style="--c:var(--p${r})"><span><i>${r}</i>${POS[r]}</span></th>`).join('')}</tr></thead><tbody>`+
  ps.map((p,i)=>`<tr><th scope="row" title="${esc(p.name)}">${esc(p.name)}</th>${[1,2,3,4,5].map(r=>{const s=scores[i][r];
    if(p.vetos?.includes(r)) return `<td class="vt" title="${t('Posição vetada por {n}',{n:esc(p.name)})}">${t('vetada')}</td>`;
    const tip=t('Skill {s} ({g}) · {r} no grupo · Confiança {c}% ({n} partidas avaliadas) · Preferência {p}',{s:Math.round(s.skill),g:gradeText(s),r:ord(groupRank[i][r],'m'),c:Math.round(s.conf*100),n:s.n,p:(s.prefPts>=0?'+':'')+Math.round(s.prefPts)})+(s.rotPts?' · '+t('Rodízio +{v}',{v:Math.round(s.rotPts)}):'')+' · '+t('Pontuação na distribuição {v}',{v:Math.round(s.total)});
    const top=Math.round(s.skill)===colTop[r];
    return `<td class="${sol[last.pick||0].a[i]===r?'best':''}${top?' top':''}" style="--gc:${gradeColor(s)};--a:${Math.round(6+s.skill*.2)}%;--c:var(--p${r})" title="${tip}">${top?`<svg class="star" viewBox="0 0 24 24" role="img" aria-label="${t('Maior nota da posição')}"><title>${t('Maior nota da posição')}</title><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>`:''}<span class="mc"><b>${Math.round(s.skill)}</b>${gradeMarks(s)}</span></td>`}).join('')}</tr>`).join('')+'</tbody>';
  matrixLegend(gradeLegend(scores.flatMap(o=>Object.values(o))));
}
function matrixLegend(html){
  const sec=$('matrixSec'); sec.querySelector('.glegend')?.remove(); sec.insertAdjacentHTML('beforeend',html);
}
// Radar com as 5 dimensões; dimensões sem dados aparecem como "sem dados", nunca preenchidas.
function radarSVG(rd){
  const keys=['Fighting','Farming','Supporting','Pushing','Versatility'], R=58, cx=160, cy=128, W=320, H=262;
  const dir=k=>{const a=-Math.PI/2+k*2*Math.PI/5;return [Math.cos(a),Math.sin(a)]};
  const pt=(k,v)=>{const [dx,dy]=dir(k);return [cx+R*v*dx,cy+R*v*dy]};
  const ring=f=>keys.map((_,k)=>pt(k,f).map(x=>x.toFixed(1)).join(',')).join(' ');
  const vals=keys.map(k=>rd[k]);
  const poly=vals.map((v,k)=>pt(k,(v??0)/100).map(x=>x.toFixed(1)).join(',')).join(' ');
  // Rótulo = valor (grande) centralizado sobre o nome. O bloco é afastado do vértice na direção do eixo,
  // o bastante para a caixa inteira (meia largura × |dx| + meia altura × |dy|) ficar fora do gráfico.
  const labels=keys.map((k,i)=>{
    const [dx,dy]=dir(i), v=vals[i], halfW=Math.max(k.length*3.6,18), halfH=19;
    const off=12+halfW*Math.abs(dx)+halfH*Math.abs(dy);
    const x=cx+(R+off)*dx, y=cy+(R+off)*dy;
    return `<g class="${v==null?'na':''}"><text x="${x.toFixed(1)}" y="${(y-2).toFixed(1)}" text-anchor="middle" class="rv">${v==null?'—':v}</text><text x="${x.toFixed(1)}" y="${(y+13).toFixed(1)}" text-anchor="middle" class="rn">${k}</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('Perfil')}: ${keys.map((k,i)=>`${k} ${vals[i]??t('sem dados')}`).join(', ')}">
    ${[.25,.5,.75,1].map(f=>`<polygon points="${ring(f)}" fill="none" stroke="var(--line)" stroke-width="1"/>`).join('')}
    ${keys.map((_,k)=>{const [x,y]=pt(k,1);return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-width="1" ${vals[k]==null?'stroke-dasharray="3 3"':''}/>`}).join('')}
    <defs><linearGradient id="rdg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f8fe6" stop-opacity=".42"/><stop offset="1" stop-color="#a77be0" stop-opacity=".3"/></linearGradient></defs>
    <polygon class="rp" points="${poly}" fill="url(#rdg)" stroke="var(--p2)" stroke-width="2" stroke-linejoin="round"/>
    ${vals.map((v,k)=>v==null?'':`<circle cx="${pt(k,v/100)[0].toFixed(1)}" cy="${pt(k,v/100)[1].toFixed(1)}" r="3.4" fill="var(--p2)" stroke="#e9ecf1" stroke-width="1"/>`).join('')}
    ${labels}</svg>`;
}
// [PR 4e] Tabela só com as notas do servidor (sem dados locais/OpenDota): número + classe por posição,
// confiança/jogos neutros ("—"). Usada no card de Estatísticas quando a busca local falhou.
function serverTableHTML(rt,withNote){
  if(!rt||!rt.srvOnly||!rt.pos) return '';
  const rows=[1,2,3,4,5].filter(r=>rt.pos[r]).map(r=>{const s=rt.pos[r];
    // +PR4e games: o servidor traz o nº de partidas usadas (s.g) — mostra esse valor em Jogos; confiança não.
    return `<tr style="--c:var(--p${r});--gc:${gradeColor(s)}"><td><span class="pn">${POS[r]}</span></td><td><span class="sv"><b>${Math.round(s.skill)}</b>${gradeMarks(s)}</span></td><td class="nod">—</td><td>${s.g&&s.g>0?nf(s.g):t('nenhum')}</td></tr>`}).join('');
  return `<div class="stbody">${withNote?`<p class="meta">${t('Nota do servidor (sem dados locais do OpenDota) — confiança não disponível, jogos conforme o servidor.')}</p>`:''}<table class="pt"><tr><th>${t('Pos')}</th><th>${t('Skill')}</th><th>${t('Conf.')}</th><th>${t('Jogos')}</th></tr>${rows}</table>${gradeLegend(Object.values(rt.pos))}</div>`;
}
function renderStats(){
  const {ps}=last; $('statsSec').hidden=false;
  $('stats').innerHTML=ps.map(p=>{
    const d=data[p.id]||{}, a=activeAcc(p);
    const links=a?[`<a href="${esc(a.url)}" target="_blank" rel="noopener">Steam</a>`,...(a.accountId!=null?[`<a href="https://www.dotabuff.com/players/${a.accountId}" target="_blank" rel="noopener">Dotabuff</a>`,`<a href="https://www.opendota.com/players/${a.accountId}" target="_blank" rel="noopener">OpenDota</a>`]:[])].join(''):'';
    let body='';
    if(!a||a.accountId==null){
      body=`<p class="err">${t('Não consegui obter o ID numérico desta conta pela Steam.')}</p>
      <div class="row"><button class="small" data-retry="1">${t('Tentar de novo')}</button></div>
      <div class="row"><input id="lnk-${esc(p.id)}" placeholder="${t('ou cole o Friend ID / link do Dotabuff')}"><button class="small" data-link="${esc(p.id)}">${t('Vincular')}</button></div>`;
    }else if(d.accId!==a.accountId) body=`<div class="facts">${SK('70%',14)}</div>${SK('100%',150,10,1)}`;
    else if(d.status==='err'){ body=serverTableHTML(d.rt,true)+`<p class="err">${esc(d.msg)}</p>`; }
    else if(d.status==='ok'){
      const an=d.an, raw=d.raw, rt=d.rt;
      const wrp=Math.round(an.wr*100);
      const facts=[`<span><b>${nf(an.tot)}</b> ${tn(an.tot,'partida','partidas')} ${periodTxt()}</span>`,`<span><b>${nf(rt.scoredN)}</b> ${tn(rt.scoredN,'avaliada','avaliadas')}</span>`,an.tot?`<span class="${wrp>=50?'up':'dn'}">${t('{p}% vitórias',{p:wrp})}</span>`:''].join('');
      const notes=[an.unk?t('{n} sem lane (posição estimada)',{n:an.unk}):'',raw.source==='recent'?t('só últimas 20'):'',raw.truncated?t('limitado às 3.000 mais recentes'):''].filter(Boolean).join(' · ');
      const meta=`<div class="facts">${facts}</div><p class="meta">${notes}</p>`;
      const bestR=an.tot?[1,2,3,4,5].reduce((b,r)=>rt.pos[r].skill>rt.pos[b].skill?r:b,1):0;
      const table=an.tot?`<table class="pt"><tr><th>Pos</th><th>${t('Jogos')}</th><th title="${t('Skill Rating: 0–100 contra quem joga o mesmo herói (50 = típico)')}">Skill</th><th title="${t('Confiança da nota, pelo número de partidas avaliadas')}">${t('Conf.')}</th><th title="${t('Contribuição para vitórias: taxa de vitória ajustada para poucas partidas')}">${t('Vit. aj.')}</th></tr>${[1,2,3,4,5].map(r=>{const s=rt.pos[r];return `<tr style="--c:var(--p${r});--gc:${gradeColor(s)}"${r===bestR?` class="top" title="${t('Melhor posição')}"`:''}><td><span class="pn">${POS[r]}</span></td><td>${nf(s.g)}</td><td><span class="sv"><b>${Math.round(s.skill)}</b>${gradeMarks(s)}<i style="--v:${Math.round(s.skill)}%"></i></span></td><td>${confBars(s.conf)}</td><td>${Math.round(s.winc*100)}%</td></tr>`}).join('')}</table>${gradeLegend(Object.values(rt.pos))}`:`<p class="mute">${t('Sem partidas no período (perfil privado ou inativo). Skill fica em 50 com confiança zero.')}</p>`;
      const radar=rt.scoredN?`<div class="radar">${radarSVG(rt.radar)}<small>${t('Perfil em todas as partidas avaliadas.')} ${rt.radar.Supporting==null?t('Supporting: sem dados suficientes (visão não está disponível; só cura é medida).'):t('Supporting mede só cura.')}</small></div>`:'';
      body=meta+`<div class="stbody"><div>${table}</div>${radar}</div>`;
    }
    const av=a?.avatar?`<img src="${esc(a.avatar)}" alt="" loading="lazy">`:esc(p.name.slice(0,1).toUpperCase());
    return `<div class="card st"><div class="sth"><span class="av">${av}</span><div class="nm"><b title="${esc(p.name)}">${esc(p.name)}</b><small>${esc(a?.persona||'')}</small></div>${d.raw&&d.accId===a?.accountId?medal(d.raw.rank_tier,d.raw.leaderboard):''}</div><div class="links">${links}</div>${body}</div>`;
  }).join('');
}
