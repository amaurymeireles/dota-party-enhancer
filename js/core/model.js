// core/model.js — dados e motor de cálculo (OpenDota, referências, análise, distribuição)
// Conteúdo extraído de js/app.js (progresso, OpenDota, análise, sinergia, rodízio, distribuição).
// ---------- progresso / tempo estimado ----------
let avgCall=load('dota-roles-avgcall',900);
const prog={on:false,planned:0,done:0,label:'',t:0,timer:null};
function callDone(ms){
  avgCall=Math.round(avgCall*.7+Math.min(ms,8000)*.3); save('dota-roles-avgcall',avgCall);
  if(prog.on){prog.done++;prog.planned=Math.max(prog.planned,prog.done);prog.t=performance.now();drawProg()}
}
function progStart(planned,label){
  if(prog.on){prog.planned+=planned;if(label)prog.label=label;drawProg();return false}
  Object.assign(prog,{on:true,planned:Math.max(planned,1),done:0,label,t:performance.now()});
  $('prog').hidden=false;$('status').textContent='';busy(true);drawProg();prog.timer=setInterval(drawProg,250);return true;
}
function progLabel(l){prog.label=l;drawProg()}
function progEnd(){if(!prog.on)return;clearInterval(prog.timer);prog.on=false;$('progBar').style.width='100%';setTimeout(()=>{if(!prog.on)$('prog').hidden=true},350);busy(false)}
function drawProg(){
  if(!prog.on) return;
  const part=Math.min(.9,(performance.now()-prog.t)/avgCall);
  const left=Math.max(0,prog.planned-prog.done);
  const pct=left?Math.min(.97,(prog.done+part)/prog.planned):1;
  const sec=Math.ceil(Math.max(0,left*avgCall-(left?Math.min(performance.now()-prog.t,avgCall*.9):0))/1000);
  $('progBar').style.width=(pct*100).toFixed(1)+'%';
  $('progLabel').textContent=prog.label;
  $('progEta').textContent=left?(sec<=1?t('quase lá…'):t('≈ {s} s restantes',{s:sec})):t('finalizando…');
}
function busy(on){
  const c=$('calc'); c.disabled=on; $('refresh').disabled=on; $('clear').disabled=on;
  c.querySelector('.ic').innerHTML=on?'<span class="spin"></span>':c.dataset.ic;
  c.querySelector('.lb').textContent=on?t('Calculando…'):t('Calcular posições');
}

// ---------- OpenDota ----------
async function api(path,params={}){
  const q=new URLSearchParams();
  for(const [k,v] of Object.entries(params)) (Array.isArray(v)?v:[v]).forEach(x=>q.append(k,x));
  if(OPENDOTA_KEY) q.append('api_key',OPENDOTA_KEY);
  const t0=performance.now(); let r;
  try{r=await fetch(`${API}${path}?${q}`)}catch(e){svcMark('od','down',0,'sem resposta');throw e}finally{callDone(performance.now()-t0);odCount()}
  svcMark('od',r.ok?'ok':r.status===429?'limit':'err',performance.now()-t0,r.ok?'':`respondeu ${r.status}`);
  const rem=r.headers.get('x-rate-limit-remaining-day'); if(rem!=null){const u=load(OD_USE,{});u.remDay=Number(rem);u.remAt=Date.now();save(OD_USE,u)}
  if(r.status===429) throw Object.assign(new Error(t('Limite de chamadas do OpenDota atingido. Espere um minuto.')),{rate:true});
  if(!r.ok) throw new Error(t('OpenDota respondeu {s}',{s:r.status}));
  return r.json();
}

// Resolve IDs de /id/… e atualiza nomes/avatares sempre que necessário.
let hydrating=null;
function hydrate(force){
  if(hydrating) return hydrating;
  hydrating=(async()=>{
    if(force){proxiesDown=false}
    const all=state.players.flatMap(p=>p.accounts.map(a=>[p,a]));
    const needId=all.filter(([p,a])=>parseAccount(a.url)?.vanity&&(a.accountId==null||force)).length;
    const needName=all.filter(([p,a])=>force||!a.persona||Date.now()-a.nameAt>=NAME_TTL).length;
    const mine=(needId+needName)?progStart(needId+needName,t('Atualizando perfis da Steam…')):false;
    for(const [p,a] of all){
      const v=parseAccount(a.url)?.vanity;
      if(!v||(a.accountId!=null&&!force)) continue;
      progLabel(t('Consultando Steam: {v}…',{v}));
      try{const r=await steamProfile(`id/${v}`);
        if(r){a.accountId=to32(r.id64);a.persona=r.name||a.persona;a.avatar=r.avatar||a.avatar;a.nameAt=Date.now();a.failed=false}else a.failed=true}
      catch(e){a.failed=a.accountId==null}
      triedAcc.add(a.url); persist();renderRoster();refreshChips(a.url);
    }
    for(const [p,a] of all){
      if(a.accountId==null||(!force&&a.persona&&Date.now()-a.nameAt<NAME_TTL)) continue;
      let got=false;
      {
        try{const r=await steamProfile(`profiles/${to64(a.accountId)}`);if(r){a.persona=r.name||a.persona;a.avatar=r.avatar||a.avatar;got=!!r.name}}catch(e){}
      }
      if(!got){try{const j=await api(`/players/${a.accountId}`);if(j.profile){a.persona=j.profile.personaname||a.persona;a.avatar=j.profile.avatarmedium||a.avatar;got=true}}catch(e){}}
      if(got) a.nameAt=Date.now();
      triedAcc.add(a.url); persist();renderRoster();refreshChips(a.url);
    }
    if(mine) progEnd();
    all.forEach(([,a])=>triedAcc.add(a.url)); renderRoster();
    renderEditor();
    const fails=all.filter(([p,a])=>a.accountId==null).map(([p])=>p.name);
    if(fails.length||mine) setStatus(fails.length?t('Não consegui resolver: {list}. Selecione e calcule para tentar de novo ou vincular manualmente.',{list:fails.join(', ')}):'',!!fails.length);
  })().finally(()=>{hydrating=null;if(prog.on&&!running)progEnd()});
  return hydrating;
}

const FIELDS=['hero_id','player_slot','radiant_win','duration','lane_role','is_roaming','gold_per_min','last_hits','kills','deaths','assists','start_time','xp_per_min','lobby_type','hero_damage','tower_damage','hero_healing'];
const cacheKey=(src,id)=>{const {days,limit,ranked}=state.settings;return `${CACHE}v3:${src}:${id}:${days}:${limit}:${ranked?'r':'a'}`};
function cacheSave(key,out){
  try{localStorage.setItem(key,JSON.stringify(out))}
  catch(e){ // cache cheio: apaga outros dados em cache e tenta de novo
    try{Object.keys(localStorage).filter(k=>k.startsWith(CACHE)&&k!==key).forEach(k=>localStorage.removeItem(k));localStorage.setItem(key,JSON.stringify(out))}catch(e2){}
  }
}
async function fetchAccount(acc,force){
  const id=acc.accountId,{days,limit}=state.settings, key=cacheKey('opendota',id);
  const c=load(key,null);
  if(c&&!force&&Date.now()-c.at<TTL) return c;
  const prof=await api(`/players/${id}`);
  let matches, at=Date.now();
  if(days){ // lista compartilhada; o recorte por período e quantidade é feito aqui
    const l=await matchList(id,{days,need:limit||Infinity,force}), cut=Date.now()/1e3-days*86400;
    matches=l.rows.filter(m=>m.start_time>=cut).slice(0,limit||undefined); at=l.at;
  }else{ // histórico todo: a lista compartilhada tem período, então pede direto
    const prm={project:FIELDS}; if(limit) prm.limit=limit; if(state.settings.ranked) prm.lobby_type=7;
    matches=await api(`/players/${id}/matches`,prm);
  }
  let source='matches';
  if(matches.length&&matches.every(m=>m.gold_per_min==null&&m.last_hits==null)){
    const cut=days?Date.now()/1e3-days*86400:0;
    matches=(await api(`/players/${id}/recentMatches`)).filter(m=>m.start_time>=cut&&(!state.settings.ranked||m.lobby_type===7)); source='recent';
  }
  if(!acc.persona&&prof.profile){acc.persona=prof.profile.personaname||'';acc.avatar=prof.profile.avatarmedium||acc.avatar;acc.nameAt=Date.now();persist()}
  const out={at,source,rank_tier:prof.rank_tier??null,leaderboard:prof.leaderboard_rank??null,
    matches:matches.map(m=>FIELDS.map(f=>m[f]??null))};
  cacheSave(key,out); return out;
}

const periodTxt=()=>{const d=state.settings.days;return !d?t('no histórico todo'):d===180?t('em 6 meses'):d%365===0?tn(d/365,'em {n} ano','em {n} anos'):t('em {n} dias',{n:d})};
// ---------- análise (posição estimada pelas estatísticas do OpenDota) ----------
// ---------- referências de desempenho por herói ----------
// Lista de heróis (id → [slug, nome]). Vem junto com o app (js/core/heroes-data.js, com os retratos em img/heroes/),
// então os ícones não dependem do OpenDota. O Worker só é consultado se aparecer um herói mais novo que a lista.
const HERO_SLUGS=new Set(HERO_LIST.map(h=>h[1]));
const HERO_STATIC=Object.fromEntries(HERO_LIST.map(([id,slug,name])=>[id,[slug,name]]));
const heroState=(at,fetched)=>{const names={...HERO_STATIC,...fetched}; return {at,ids:Object.keys(names).map(Number),names}};
let HEROES=(c=>heroState(c.at,c.names))(load('dota-roles-heroes',{}));
function saveHeroes(list){
  const names={}; for(const h of list) if(h&&h.id&&h.name) names[h.id]=[String(h.name).replace('npc_dota_hero_',''),h.localized_name||''];
  HEROES=heroState(Date.now(),names); save('dota-roles-heroes',HEROES); return HEROES;
}
let heroesAsked=false;
function askNewHeroes(){
  if(heroesAsked) return; heroesAsked=true;
  workerGet('/heroes').then(list=>{if(Array.isArray(list)&&list.length>100){saveHeroes(list);renderReview()}}).catch(()=>{});
}
const heroIcon=slug=>HERO_SLUGS.has(slug)?`img/heroes/${slug}.jpg`:`https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/${encodeURIComponent(slug)}.png`;
// Quem jogou, a partir de uma linha da lista /players/{id}/matches pedida com project=heroes (sem chamada extra):
// os jogadores do grupo (com conta) e os de fora SÓ com slot, herói e lado. A conta de um estranho é descartada aqui.
function listRoster(rec,accountId,groupIds){
  const players=[{account_id:accountId,player_slot:rec.player_slot,hero_id:rec.hero_id>0?rec.hero_id:null}], strangers=[];
  for(const [key,x] of Object.entries(rec.heroes||{})){
    const slot=Number(key);
    if(!x||!Number.isInteger(slot)||slot===rec.player_slot||!(x.hero_id>0)||x.account_id===accountId) continue;
    if(groupIds.has(x.account_id)) players.push({account_id:x.account_id,player_slot:slot,hero_id:x.hero_id});
    else strangers.push({player_slot:slot,hero_id:x.hero_id,side:slot<128?1:0});
  }
  return {players,strangers};
}
const BENCH_KEY='dota-roles-bench2', BENCH_TTL=30*864e5;
let BENCH=load(BENCH_KEY,{});
const WORKER=STEAM_PROXY.replace(/\/+$/,'');
async function workerGet(path){
  const t0=performance.now(); let r,j;
  try{r=await fetch(WORKER+path,{cache:'no-store'});j=await r.json().catch(()=>({}))}catch(e){svcMark('worker','down',0,'sem resposta');throw e}finally{callDone(performance.now()-t0)}
  svcMark('worker',r.ok?'ok':'err',performance.now()-t0,r.ok?'':j.error||`respondeu ${r.status}`);
  if(!r.ok) throw new Error(tw(j.error)||t('Worker respondeu {s}',{s:r.status}));
  return j;
}
// Referências por herói: primeiro o cache do navegador, depois o cache compartilhado no Worker e,
// por fim, o próprio OpenDota (no máximo BENCH_PER_RUN por cálculo, para respeitar 60 chamadas/min).
// Referências por herói. Ordem: cache do navegador → cache do grupo no Worker → OpenDota.
// Uma referência vencida (mais de 30 dias) continua valendo até a nova chegar.
const BENCH_PER_RUN=40;
const hasRef=h=>BENCH[h]&&BENCH[h].v===2, isFresh=h=>hasRef(h)&&Date.now()-BENCH[h].at<BENCH_TTL;
const pickPts=a=>(a||[]).map(x=>[x.percentile,x.value]);
async function fetchBenchOne(h){
  const j=await api('/benchmarks',{hero_id:h}), r=j.result||{};
  const d={v:2,gpm:pickPts(r.gold_per_min),xpm:pickPts(r.xp_per_min),lhpm:pickPts(r.last_hits_per_min),kpm:pickPts(r.kills_per_min),hdpm:pickPts(r.hero_damage_per_min),hhpm:pickPts(r.hero_healing_per_min),td:pickPts(r.tower_damage)};
  if(!d.gpm.length||!d.xpm.length) return null;
  BENCH[h]={...d,at:Date.now()}; return d;
}
async function pushBench(got){
  if(!Object.keys(got).length) return;
  try{const t0=performance.now();await fetch(WORKER+'/bench',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({heroes:got})}).finally(()=>callDone(performance.now()-t0))}catch(e){}
}
async function pullShared(ids){
  for(let k=0;k<ids.length;k+=100){
    try{const j=await workerGet(`/bench?heroes=${ids.slice(k,k+100).join(',')}`);
      for(const [h,d] of Object.entries(j.heroes||{})){const at=d._at||Date.now();if(d.v===2&&(!hasRef(h)||at>BENCH[h].at))BENCH[h]={...d,at}}
    }catch(e){break}
  }
  save(BENCH_KEY,BENCH);
}
// Usada no cálculo: só baixa o que falta por completo (até BENCH_PER_RUN por vez).
async function ensureBench(ids){
  const all=[...new Set(ids)].filter(h=>h>0);
  let need=all.filter(h=>!hasRef(h));
  if(need.length){ progLabel(t('Carregando referências de desempenho…')); await pullShared(need); need=need.filter(h=>!hasRef(h)) }
  const got={}, todo=need.slice(0,BENCH_PER_RUN); let done=0;
  const one=async()=>{while(todo.length){const h=todo.shift();
    try{const d=await fetchBenchOne(h);if(d)got[h]=d}catch(e){if(e.rate)todo.length=0}
    done++;progLabel(t('Baixando referências de heróis do OpenDota ({i}/{n})…',{i:done,n:Math.min(need.length,BENCH_PER_RUN)}));
  }};
  await Promise.all([one(),one(),one()]);
  await pushBench(got); save(BENCH_KEY,BENCH);
  setTimeout(warmBench,2000);
  return {missing:all.filter(h=>!hasRef(h)).length,total:all.length};
}
// Em segundo plano: completa e renova as referências de todos os heróis do jogo, ~45 por minuto,
// pausando durante os cálculos. O primeiro navegador do grupo faz o trabalho; os outros reaproveitam.
let warming=false;
async function warmBench(){
  if(warming) return; warming=true;
  try{
    let todo=HEROES.ids.filter(h=>!isFresh(h));
    if(todo.length){await pullShared(todo);todo=todo.filter(h=>!isFresh(h))}
    // primeiro os heróis sem referência nenhuma, depois os vencidos
    todo.sort((a,b)=>hasRef(a)-hasRef(b));
    let got={};
    for(const h of todo){
      while(running||document.visibilityState!=='visible') await new Promise(r=>setTimeout(r,1500));
      try{const d=await fetchBenchOne(h);if(d)got[h]=d}catch(e){if(e.rate)break}
      if(Object.keys(got).length>=10){await pushBench(got);got={};save(BENCH_KEY,BENCH)}
      await new Promise(r=>setTimeout(r,1300));
    }
    await pushBench(got); save(BENCH_KEY,BENCH);
  }catch(e){}finally{warming=false}
}
const heroesOf=raw=>raw.matches.map(m=>m[0]);
function classify(m){
  const [hero,slot,rw,dur,lane,roam,gpm,lh]=m;
  const mins=dur?dur/60:null; let core;
  if(lh!=null&&mins) core=lh/mins>=2.6; else if(gpm!=null) core=gpm>=430; else return null;
  if(roam) return 4;
  if(lane===2) return core?2:4;
  if(lane===1) return core?1:5;
  if(lane===3) return core?3:4;
  if(lane===4) return core?'J':4;   // Core na jungle: Carry ou Offlane
  return core?'C':'S';              // sem lane: Core (1/2/3) ou suporte (4/5)
}
// Distribui partidas inteiras entre posições, na proporção do histórico conhecido do jogador.
function allocate(list,positions,count){
  if(!list.length) return;
  const w=positions.map(p=>count[p]+1), sum=w.reduce((a,b)=>a+b);
  const raw=w.map(x=>x/sum*list.length), cnt=raw.map(Math.floor);
  let left=list.length-cnt.reduce((a,b)=>a+b);
  raw.map((x,i)=>[x-Math.floor(x),i]).sort((a,b)=>b[0]-a[0]).forEach(([,i])=>{if(left>0){cnt[i]++;left--}});
  let k=0; positions.forEach((p,i)=>{for(let n=0;n<cnt[i];n++){list[k++].pos=p;count[p]++}});
}
// Normaliza as partidas das duas fontes num registro único, já com a posição de cada uma.
function analyze(raw){
  const recs=[]; let tot=0,wins=0,unk=0;
  {
    const count={1:0,2:0,3:0,4:0,5:0}, pend={J:[],C:[],S:[]};
    for(const m of raw.matches){
      if(m[2]==null) continue;
      const win=+((m[1]<128)===m[2]); tot++; wins+=win;
      const c=classify(m); if(c==null) continue;
      const r={pos:typeof c==='number'?c:0,win,hero:m[0],gpm:m[6],xpm:m[12],lh:m[7],dur:m[3],k:m[8],d:m[9],a:m[10],hd:m[14],td:m[15],hh:m[16],t:m[11]};
      if(typeof c==='string'){pend[c].push(r);unk++}else count[c]++;
      recs.push(r);
    }
    allocate(pend.J,[1,3],count); allocate(pend.C,[1,2,3],count); allocate(pend.S,[4,5],count);
  }
  return {recs,tot,wr:tot?wins/tot:.5,unk,mmr:mmr(raw.rank_tier,raw.leaderboard)};
}

// ===================== Modelo de Skill Rating =====================
// Cada partida vira percentis (0–1) contra quem jogou o mesmo herói (referências do OpenDota):
// farm (GPM, last hits/min), experiência (XPM), luta (abates/min, dano em heróis/min), push (dano em torres), cura.
// Partidas com menos de 15 minutos ficam de fora do rating (abandono/atropelo), mas contam como jogos.
const MIN_DUR=15*60;
function pct(arr,v){
  if(v==null||!isFinite(v)||!arr||!arr.length) return null;
  if(v<=arr[0][1]) return arr[0][1]>0?Math.max(0,arr[0][0]*v/arr[0][1]):0;
  for(let k=1;k<arr.length;k++){const [p0,v0]=arr[k-1],[p1,v1]=arr[k];if(v<=v1)return v1===v0?p1:p0+(p1-p0)*(v-v0)/(v1-v0)}
  return arr[arr.length-1][0];
}
const avgN=a=>{const v=a.filter(x=>x!=null);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null};
// Peso de cada componente por posição: escolha justificada (não há dados para estimá-los
// estatisticamente com o tamanho do grupo). Componentes sem dado são redistribuídos.
const COMP_W={1:{farm:.50,xp:.15,fight:.25,push:.10},2:{farm:.35,xp:.25,fight:.30,push:.10},3:{farm:.30,xp:.25,fight:.30,push:.15},4:{farm:.20,xp:.35,fight:.45,push:0},5:{farm:.20,xp:.45,fight:.35,push:0}};
// Mortes, assistências e partidas recentes (paridade com worker/src/routes/ratings.js).
const DEATH_W=.10, ASSIST_SHARE={1:.15,2:.15,3:.25,4:.50,5:.50};
const clamp01=v=>Math.max(0,Math.min(1,v));
// `ref` vem de GET /ratings: mortes e assistências por minuto da posição e um fator por herói.
function deathAssist(r,ref,mins){
  const base=ref&&ref.pos[r.pos];
  if(!base) return {death:null,assist:null};
  const f=ref.hero[r.hero]||[1,1], ed=base[0]*f[0]*mins, ea=base[1]*f[1]*mins;
  return {death:r.d!=null&&ed>0?clamp01(.5+(ed-r.d)/(2*ed)):null, assist:r.a!=null&&ea>0?clamp01(r.a/(2*ea)):null};
}
function matchMetrics(r,ref){
  const b=BENCH[r.hero]; if(!b||!r.dur||r.dur<MIN_DUR) return null;
  const mins=r.dur/60;
  const c={farm:avgN([pct(b.gpm,r.gpm),pct(b.lhpm,r.lh!=null?r.lh/mins:null)]), xp:pct(b.xpm,r.xpm),
    fight:avgN([pct(b.kpm,r.k!=null?r.k/mins:null),pct(b.hdpm,r.hd!=null?r.hd/mins:null)]), push:pct(b.td,r.td),
    heal:b.hhpm&&b.hhpm.length&&b.hhpm[b.hhpm.length-1][1]>1?pct(b.hhpm,r.hh!=null?r.hh/mins:null):null};
  // As assistências entram só na nota; o radar Fighting continua com abates e dano.
  const {death,assist}=deathAssist(r,ref,mins);
  const x=assist!=null&&c.fight!=null?{...c,fight:(1-ASSIST_SHARE[r.pos])*c.fight+ASSIST_SHARE[r.pos]*assist}:c;
  const W=COMP_W[r.pos]; let s=0,w=0;
  for(const k of ['farm','xp','fight','push']) if(W[k]&&x[k]!=null){s+=W[k]*x[k];w+=W[k]}
  if(!w) return null;
  c.score=death==null?s/w:(1-DEATH_W)*(s/w)+DEATH_W*death; return c;
}
// Média robusta: com 10+ partidas, descarta os 10% extremos de cada lado (partidas atípicas).
function robust(a){
  if(!a.length) return null;
  const v=a.slice().sort((x,y)=>x-y), cut=a.length>=10?Math.floor(a.length*.1):0, m=v.slice(cut,v.length-cut);
  return m.reduce((s,x)=>s+x,0)/m.length;
}
// Partidas recentes pesam mais: metade do peso a cada HALF_LIFE_DAYS. Sem data, peso 1.
const HALF_LIFE_DAYS=90;
const recencyW=(t,now)=>t?Math.pow(.5,Math.max(0,now/1000-t)/86400/HALF_LIFE_DAYS):1;
// Mesmo corte dos 10% de robust(), seguido da média pesada pelas datas. `l` = [{v,w}].
function robustW(l){
  if(!l.length) return null;
  const v=l.slice().sort((x,y)=>x.v-y.v), cut=l.length>=10?Math.floor(l.length*.1):0, m=v.slice(cut,v.length-cut);
  return m.reduce((s,x)=>s+x.v*x.w,0)/m.reduce((s,x)=>s+x.w,0);
}
const toScale=m=>Math.max(0,Math.min(100,50+(m-.5)*125)); // percentil médio .5 → 50, .7 → 75, .82 → 90
function grade(n){return n>=90?'S':n>=80?'A':n>=70?'B':n>=60?'C':n>=50?'D':'F'}
// A letra sai do número arredondado que a tela mostra (69,6 aparece como 70, então é B).
const gradeOf=n=>grade(Math.round(n));
// Menos de LOW_N partidas avaliadas na posição: "!" no lugar das letras.
const LOW_N=5, LOW_C='#9aa3b2';
// Classes: cor + estilo do selo (classe .g{X}), sem repetir as cores das posições (--p1..--p5).
// S diamante · A ouro metálico · B contorno dourado metálico · C contorno prata metálico · D contorno cobre metálico · F tracejado.
const GRADE_C={S:'#a8e6ff',A:'#f2c53d',B:'#f0c93c',C:'#c4ccd6',D:'#d98c5f',F:'#7d8695'};
const SHRINK_K=8, NEW_POS_PENALTY=.04, CONF_K=10, WR_K=10;
// Gera os três indicadores por posição (Skill Rating, Confidence, Win Contribution) e o radar.
function rate(an,ref=null,now=Date.now()){
  if(!an) return null;
  const by={1:[],2:[],3:[],4:[],5:[]};
  for(const r of an.recs){ r.m=matchMetrics(r,ref); if(r.pos) by[r.pos].push(r) }
  const scored=an.recs.filter(r=>r.m&&r.pos);
  const weigh=r=>({v:r.m.score,w:recencyW(r.t,now)});
  const overall=scored.length?robustW(scored.map(weigh)):.5;
  // Com poucas partidas no total, o nível geral também é puxado para 50 (paridade com o Worker).
  const overallAdj=(scored.length*overall+SHRINK_K*.5)/(scored.length+SHRINK_K);
  const pos={};
  for(const p of [1,2,3,4,5]){
    const all=by[p], sc=all.filter(r=>r.m).map(weigh), n=sc.length, g=all.length, w=all.reduce((s,r)=>s+r.win,0);
    // Encolhimento bayesiano: com poucas partidas, a nota se aproxima do nível geral do jogador
    // (um pouco abaixo, pela falta de experiência na posição).
    const prior=overallAdj-NEW_POS_PENALTY, m=n?(n*robustW(sc)+SHRINK_K*prior)/(n+SHRINK_K):prior;
    pos[p]={g,n,skill:toScale(m),conf:n/(n+CONF_K),winc:(w+WR_K*.5)/(g+WR_K),wr:g?w/g:null};
  }
  const dim=k=>{const v=scored.map(r=>r.m[k]).filter(x=>x!=null);return v.length>=5?Math.round(toScale(robust(v))):null};
  const heals=scored.map(r=>r.m.heal).filter(x=>x!=null);
  const hc={}; scored.forEach(r=>hc[r.hero]=(hc[r.hero]||0)+1);
  const ent=-Object.values(hc).reduce((s,c)=>{const q=c/scored.length;return s+q*Math.log(q)},0);
  const effHeroes=scored.length?Math.exp(ent):0;
  const posPlayed=[1,2,3,4,5].filter(p=>pos[p].n>=10).length;
  const radar={
    Fighting:dim('fight'), Farming:dim('farm'),
    Supporting:heals.length>=10?Math.round(toScale(robust(heals))):null,
    Pushing:dim('push'),
    Versatility:scored.length>=10?Math.round(100*(.6*Math.min(1,Math.log(Math.max(1,effHeroes))/Math.log(15))+.4*posPlayed/5)):null};
  return {pos,radar,effHeroes,scoredN:scored.length,overall};
}

// ---------- sinergia (OpenDota /peers) ----------
async function fetchPeers(acc,force){
  const {days}=state.settings, key=`${CACHE}peers:${acc.accountId}:${days}:${state.settings.ranked?'r':'a'}`;
  const c=load(key,null); if(c&&!force&&Date.now()-c.at<TTL) return c.peers;
  const prm={}; if(days) prm.date=days; if(state.settings.ranked) prm.lobby_type=7;
  const list=await api(`/players/${acc.accountId}/peers`,prm);
  const peers={}; for(const x of list||[]) if(x.with_games) peers[x.account_id]=[x.with_games,x.with_win];
  cacheSave(key,{at:Date.now(),peers}); return peers;
}
function synergy(a,b){ // a,b: {acc, peers}
  const x=a.peers?.[b.acc]||[0,0], y=b.peers?.[a.acc]||[0,0], [g,w]=x[0]>=y[0]?x:y;
  if(!g) return {v:.5,g:0,wr:null};
  const wr=(w+10*.5)/(g+10);
  return {v:Math.min(1,Math.max(0,(wr-.4)/.2)),g,wr:w/g};
}

// ---------- rodízio (histórico de composições confirmadas) ----------
const ROT_DAYS=14, ROT_LAST=10;
let histCache={at:0,rows:[]};
async function loadHistory(force){
  if(!force&&Date.now()-histCache.at<60e3) return histCache.rows;
  try{const j=await workerGet(`/history?days=${ROT_DAYS}`);histCache={at:Date.now(),rows:j.rows||[]}}catch(e){histCache.err=e.message}
  return histCache.rows;
}
function rotDeficit(p){ // 0 = sempre jogou onde prefere; 1 = sempre na última preferência
  if(!p.prefs) return 0;
  const got=histCache.rows.map(r=>r.players.find(x=>x.id===p.id)).filter(Boolean).slice(0,ROT_LAST);
  if(!got.length) return 0;
  return got.reduce((a,x)=>a+(1-PREF_W[p.prefs.indexOf(x.pos)]),0)/got.length;
}

function mmr(t,lb){
  if(!t) return null; const medal=Math.floor(t/10), star=t%10;
  if(medal>=8) return 5620+(lb?Math.max(0,3000-lb)/3:0);
  return (medal-1)*770+(Math.max(star,1)-1)*154+77;
}
// Insígnia do rank: medalha (arte extraída do jogo) + estrelas de progresso acima. A cor por faixa segue
// sendo usada no contorno/estrelas, para o caso de a imagem não carregar.
const TIER_C=['#5b6573','#9a7b55','#8fa0ad','#4fae7f','#3d8fd8','#33b8a8','#d1a93a','#9f8cf0','#e0553a'];
// Arquivo da medalha por faixa. Immortal (8/9) usa a arte de Divine: o jogo troca o desenho a cada temporada.
const RANK_IMG=['','herald','guardian','crusader','archon','legend','ancient','divine','divine'];
function medal(tr,lb){
  const tier=tr?Math.floor(tr/10):0, star=tr?tr%10:0, c=TIER_C[Math.min(tier,8)], name=tier?MEDALS[tier]:t('Sem rank');
  const full=rankName(tr,lb);
  if(!tier) return `<span class="medal" style="--mc:${c}" title="${esc(full)}"><span class="mt"><b>${esc(name)}</b></span><span class="mr" aria-hidden="true"><span class="mfa">?</span></span></span>`;
  const icon=`<img class="mimg" src="img/ranks/${RANK_IMG[Math.min(tier,8)]}.png" alt="" width="56" height="56" loading="lazy" decoding="async" onerror="this.classList.add('off')">`;
  // Immortal não tem estrelas (o rank é o leaderboard); as demais mostram 1 a 5, acima da medalha.
  const stars=tier<8?`<span class="stars" role="img" aria-label="${esc(t('{n} de 5 estrelas',{n:star}))}">${[1,2,3,4,5].map(k=>`<i class="${k<=star?'on':''}" aria-hidden="true"></i>`).join('')}</span>`:lb?`<small>${t('#{lb} no ranking',{lb})}</small>`:'';
  return `<span class="medal" style="--mc:${c}" title="${esc(full)}"><span class="mt"><b>${esc(name)}</b></span><span class="mr">${stars}${icon}<span class="mfa" aria-hidden="true">${esc(name[0])}</span></span></span>`;
}
const rankName=(tr,lb)=>!tr?t('Sem rank'):Math.floor(tr/10)>=8?`Immortal${lb?' #'+lb:''}`:`${MEDALS[Math.floor(tr/10)]} ${tr%10}`;

// ===================== Distribuição =====================
// Utilidade de cada jogador em cada posição, na escala do Skill Rating (0–100):
//   Skill (já ajustado pela confiança) + preferência + rodízio (opcional) + sinergia (opcional).
// Pesos fixos, escolhidos para que 1ª vs 5ª preferência valha 30 pontos (~3 faixas de classificação).
const PREF_PTS=30, ROT_PTS=15, SYN_PTS=20;
function utility(pl,rt,r,deficit){
  const pref=pl.prefs?PREF_W[pl.prefs.indexOf(r)]:.5;
  const sk=rt?rt.pos[r]:null, skill=sk?sk.skill:50;
  const prefPts=PREF_PTS*(pref-.5), rotPts=state.settings.rot?ROT_PTS*deficit*pref:0;
  // srv/srvOnly (PR 4e): srv = a nota numérica veio do servidor; srvOnly = sem dados locais (fetch
  // falhou) — a interface mostra o número/classe do servidor mas com confiança/jogos neutros ("—").
  return {total:skill+prefPts+rotPts,skill,pref,prefPts,rotPts,conf:sk?sk.conf:0,g:sk?sk.g:0,n:sk?sk.n:0,winc:sk?sk.winc:null,srvSkill:sk?(sk.srvSkill??null):null,srvN:sk?(sk.srvN??null):null,srv:sk?(sk.srv||false):false,srvOnly:sk?(sk.srvOnly||false):false};
}
const PARTNER={1:5,5:1,3:4,4:3};
function solve(players,scores,syn){
  const avail=[1,2,3,4,5], res=[], used=new Set(), cur=[];
  (function rec(i,acc){
    if(i===players.length){
      let bonus=0;
      if(syn){const at={};cur.forEach((r,k)=>at[r]=k);cur.forEach((r,k)=>{const o=at[PARTNER[r]];bonus+=SYN_PTS*((o!=null?syn[k][o].v:.5)-.5)})}
      res.push({a:cur.slice(),s:acc+bonus,bonus});return;
    }
    const lock=players[i].lock;
    for(const r of avail){
      if(used.has(r)||(lock&&lock!==r)||players[i].vetos?.includes(r)) continue;
      used.add(r);cur.push(r);rec(i+1,acc+scores[i][r].total);cur.pop();used.delete(r);
    }
  })(0,0);
  return res.sort((a,b)=>b.s-a.s);
}
