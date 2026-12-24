// features/match-review.js — Análise de Partidas (Match Review) e relatórios do dota2.ai.
// Conteúdo extraído de js/app.js (seções Match Review e Relatório da partida).
// ---------- Match Review ----------
// Partidas ranqueadas dos últimos 14 dias de todas as contas do grupo (a Valve guarda os replays por cerca de 2 semanas), sem duplicar (chave: Match Id).
// O navegador busca no OpenDota (1 chamada por conta) e envia ao Worker, que guarda o histórico do grupo no D1.
// Formato de cada partida (igual ao do Worker): [match_id, início (s), radiant venceu 0/1, nível médio (rank_tier) | null, [[account_id, radiant 0/1, hero_id | null, posição 1-5 | null], ...]]
// Jogadores de fora do grupo no time do grupo entram com account_id negativo (-1 a -10, pelo slot na partida): a conta deles não é guardada.
const RV_DAYS=14, RV_KEY='dota-roles-review', RV_AVG_PER_RUN=10, RV_POS_PER_RUN=10;
// Phase C: quem pede a análise do replay (POST /request no OpenDota) agora é o Worker, no POST /reviews.
// O navegador não dispara mais essa chamada aqui; a posição aparece na próxima atualização, quando has_parsed=1.
var rv={remote:null,local:[],err:'',old:false,busy:false,loadingMore:false,msg:'',at:0,avgTried:new Set(),page:0,hasMore:false,total:null,pageSize:30};
const rvCut=()=>Math.floor(Date.now()/1e3)-RV_DAYS*86400;
const rvFresh=list=>(list||[]).filter(m=>Array.isArray(m)&&m[1]>=rvCut());
rv.local=rvFresh(load(RV_KEY,[]));
// Filtro por conta da Steam (preferência só deste navegador): account_ids escolhidos; a partida precisa ter todos.
const RV_FKEY='dota-roles-review-accounts';
rv.f=(f=>({acc:Array.isArray(f.acc)?f.acc.filter(Number.isInteger):[]}))(load(RV_FKEY,{}));
function rvMerge(...lists){
  const by=new Map();
  for(const list of lists) for(const m of list||[]){
    const o=by.get(m[0]);
    if(!o){by.set(m[0],[m[0],m[1],m[2],m[3]??null,m[4].map(p=>p.slice())]);continue}
    if(o[3]==null&&m[3]!=null) o[3]=m[3];
    for(const p of m[4]){const x=o[4].find(x=>x[0]===p[0]); if(!x) o[4].push(p.slice()); else{if(x[2]==null&&p[2]!=null) x[2]=p[2]; if(x[3]==null&&p[3]!=null) x[3]=p[3]; if(x[4]==null&&p[4]!=null) x[4]=p[4]; if(x[5]==null&&p[5]!=null) x[5]=p[5]}}
  }
  // Descarta slots de fora (id negativo) que duplicam um jogador do grupo OU outro estranho no mesmo
  // (lado,slot): uma partida renderiza no máximo UMA entrada por slot, preferindo o jogador do grupo
  // (account>0). O 6º elemento é a posição estimada (rota e farm), separada da real para nunca ser gravada como real. [PR 4d fix] O filtro antigo por herói+lado não pega clones com herói diferente no mesmo
  // slot; agora comparamos o player_slot (5º elemento) que rvTupleFromD1/rvRawToTuple passam a guardar.
  for(const o of by.values())
    o[4]=o[4].filter((p,ix)=>{
      if(p[0]>0) return true;                       // jogador do grupo sempre fica
      const slot=p[4], side=p[1];                   // estranho: id negativo, slot no 5º elemento
      if(!Number.isInteger(slot)) return !(p[2]!=null&&o[4].some(q=>q[0]>0&&q[1]===side&&q[2]===p[2]));
      // outro estranho (mesmo slot) já ficou antes, ou um jogador do grupo ocupa o mesmo slot -> este é duplicado
      return o[4].findIndex(q=>q[0]===p[0]||(q[4]===slot&&q[1]===side))===ix;
    });
  return [...by.values()].sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
}
// Média de rank pelos jogadores da partida (fallback quando o OpenDota não traz average_rank): média em MMR estimado, de volta para medalha.
function tierFromMmr(m){
  if(m==null) return null; const medal=Math.min(8,Math.floor(m/770)+1);
  return medal>=8?80:medal*10+Math.min(5,Math.floor((m%770)/154)+1);
}
const rvAccounts=()=>{ // account_id → {p, a}
  const map=new Map();
  for(const p of state.players) for(const a of p.accounts) if(a.accountId!=null&&!map.has(a.accountId)) map.set(a.accountId,{p,a});
  return map;
};
const rvDate=s=>new Date(s*1e3).toLocaleString(LOC(),{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(',','');
const RV_ARROW='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
// Resultado do grupo na partida: w vitória, l derrota, x jogadores do grupo em times opostos.
function rvRes(m,who){
  const wins=new Set(who.map(([,rad])=>rad===m[2]));
  return wins.size>1?'x':wins.has(true)?'w':'l';
}
const RV_RES=trObj({w:'Vitória',l:'Derrota',x:'Vitória e derrota'});
const rvResChip=r=>`<span class="rres ${r}"${r==='x'?` title="${t('Jogadores do grupo em times opostos')}"`:''}>${RV_RES[r]}</span>`;
const rvDay=s=>new Date(s*1e3).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
const rvTime=s=>new Date(s*1e3).toLocaleTimeString(LOC(),{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
function rvDayLabel(s){
  const d=rvDay(s), now=Date.now()/1e3;
  if(d===rvDay(now)) return t('Hoje');
  if(d===rvDay(now-86400)) return t('Ontem');
  const w=new Date(s*1e3).toLocaleDateString(LOC(),{timeZone:'America/Sao_Paulo',weekday:'long',day:'2-digit',month:'2-digit'});
  return w.charAt(0).toUpperCase()+w.slice(1);
}
function rvAgo(s){
  const m=Math.max(0,Math.round((Date.now()/1e3-s)/60));
  if(m<60) return m<=1?t('agora há pouco'):t('há {n} min',{n:m});
  const h=Math.round(m/60); if(h<24) return t('há {n} h',{n:h});
  const d=Math.round(h/24); return tn(d,'há {n} dia','há {n} dias');
}
// Resumo do período: aproveitamento com as últimas partidas, desempenho por posição e heróis mais jogados.
// Posição e herói contam cada jogador do grupo na partida (com o filtro, só as contas escolhidas).
function rvSumHTML(rows,total){
  if(!rows) return `<section class="rvbox"><div class="rvwr">${SK('108px',108,999)}<div style="display:grid;gap:8px">${SK('90px',12)}${SK('130px',30,6)}${SK('150px',13)}</div><div class="rvform">${SK('100%',22,6)}</div></div></section>
    <section class="rvbox"><h4>${t('Por posição')}</h4><div style="display:grid;gap:9px">${[1,2,3,4,5].map(()=>SK('100%',20,6)).join('')}</div></section>
    <section class="rvbox"><h4>${t('Heróis mais jogados')}</h4><div style="display:grid;gap:8px">${[1,2,3,4].map(()=>SK('100%',32,6)).join('')}</div></section>`;
  const n={w:0,l:0,x:0}; for(const r of rows) n[r.r]++;
  const wl=n.w+n.l, pct=wl?Math.round(n.w/wl*100):null;
  // sequência atual (partidas divididas não contam nem quebram)
  const dec=rows.filter(x=>x.r!=='x'); let st=0; for(const x of dec){if(x.r===dec[0].r)st++;else break}
  const form=rows.slice(0,10).reverse();
  const RL={w:t('V'),l:t('D'),x:'½'};
  const sub=total!=null?t('{n} de {t} partidas em {d} dias',{n:rows.length,t:total,d:RV_DAYS}):tn(rows.length,'{n} partida em {d} dias','{n} partidas em {d} dias',{d:RV_DAYS});
  const box1=`<section class="rvbox"><div class="rvwr">
    <div class="rvring${pct==null?' none':''}" style="--v:${pct??0}" role="img" aria-label="${t('Aproveitamento')}: ${pct==null?'—':pct+'%'}"><b>${pct==null?'—':pct+'<small>%</small>'}</b></div>
    <dl><dt>${t('Aproveitamento')}</dt><dd><span class="w">${n.w}${t('V')}</span><i>·</i><span class="l">${n.l}${t('D')}</span>${n.x?`<i>·</i><span title="${t('Partidas com jogadores do grupo em times opostos')}">${tn(n.x,'{n} dividida','{n} divididas')}</span>`:''}</dd><dd class="sub2">${sub}</dd></dl>
    ${form.length?`<div class="rvform"><span>${t('Últimas {n}',{n:form.length})}</span><ol>${form.map(x=>`<li class="${x.r}" title="${esc(RV_RES[x.r]+' · '+rvDate(x.m[1]))}">${RL[x.r]}</li>`).join('')}</ol>${st>1?`<em>${tn(st,dec[0].r==='w'?'{n} vitória seguida':'{n} derrota seguida',dec[0].r==='w'?'{n} vitórias seguidas':'{n} derrotas seguidas')}</em>`:''}</div>`:''}
  </div></section>`;
  const pos={}, her=new Map();
  for(const x of rows){
    const ent=x.sel?x.who.filter(([acc])=>x.sel.has(acc)):x.who;
    for(const p of ent){const win=p[1]===x.m[2];
      if(p[3]!=null){const o=pos[p[3]]||(pos[p[3]]={g:0,w:0});o.g++;if(win)o.w++}
      if(p[2]!=null){const o=her.get(p[2])||{g:0,w:0};o.g++;if(win)o.w++;her.set(p[2],o)}
    }
  }
  const box2=`<section class="rvbox"><h4 title="${t('Cada jogador do grupo conta uma vez por partida. Só partidas que o OpenDota já analisou têm posição.')}">${t('Por posição')}</h4><ol class="rvposl">${[1,2,3,4,5].map(k=>{const o=pos[k], v=o?Math.round(o.w/o.g*100):null;
    return `<li class="${o?'':'none'}" style="--c:var(--p${k})"><span class="n" title="${esc(POS[k])}" aria-label="${esc(POS[k])}">${POS_SVG[k]}<b>${k}</b></span><span class="lb">${POS[k]}<small>${o?tn(o.g,'{n} jogo','{n} jogos'):t('sem jogos')}</small></span><span class="rvbar" style="--v:${v??0};--bc:${v==null?'transparent':v>=50?'var(--good)':'#ff8a78'}"><i></i></span><span class="v">${v==null?'—':v+'%'}</span></li>`}).join('')}</ol></section>`;
  const top=[...her.entries()].sort((a,b)=>b[1].g-a[1].g||b[1].w-a[1].w).slice(0,4);
  const box3=`<section class="rvbox"><h4>${t('Heróis mais jogados')}</h4>${top.length?`<ol class="rvhl">${top.map(([h,o])=>{const nm=HEROES.names&&HEROES.names[h]?HEROES.names[h][1]:t('Herói desconhecido');
    return `<li>${rvHeroHTML(h)}<b>${esc(nm)}</b><span>${tn(o.g,'{n} jogo','{n} jogos')} · <b>${Math.round(o.w/o.g*100)}%</b></span></li>`}).join('')}</ol>`:`<p class="none2">${t('Nenhum herói para mostrar ainda. Clique em Atualizar para buscar no OpenDota.')}</p>`}</section>`;
  return box1+box2+box3;
}
function rvSkeleton(){
  const tile=`<div class="rvpl"><div class="rvph">${SK('100%',45,8,1)}</div><div class="rvwho">${SK('22px',22,999)}${SK('60%',12)}</div></div>`;
  return `<div class="rvday">${SK('70px',16)}</div><div class="rvg">`+Array.from({length:5},()=>`<div class="rvc" aria-hidden="true"><div class="cr">${SK('76px',22,999)}${SK('110px',14)}</div><div class="rvp">${tile.repeat(5)}</div><div class="dt">${SK('48px',16)}${SK('60px',12)}</div><div class="avg">${SK('110px',34,8)}</div><div class="act">${SK('118px',38,12)}</div></div>`).join('')+'</div>';
}
// Avatar do jogador com o ícone do herói que ele usou logo abaixo.
function rvHeroHTML(h,missing='Herói ainda não buscado. Clique em Atualizar.'){
  if(h==null) return `<i class="hx nd" title="${t(missing)}">?</i>`;
  const n=HEROES.names[h];
  if(!n){askNewHeroes(); return `<i class="hx nd" title="${t('Herói desconhecido')}">?</i>`}
  return `<img class="hx" src="${heroIcon(n[0])}" alt="${esc(n[1])}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'hx nd',textContent:'?',title:this.alt}))">`;
}
// Ícone genérico de perfil para quem jogou no time do grupo sem ser do grupo.
const RV_USER='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4 20.5c.6-4 3.9-6.5 8-6.5s7.4 2.5 8 6.5z"/></svg>';
// Quem aparece no card: sempre 5 vagas em cada time em que o grupo jogou. Jogadores do grupo com nome e foto; os demais
// anônimos ("Aleatório"), com o herói quando ele foi registrado; vaga sem registro fica com "?" (nunca some).
// Ordem por posição, 1 a 5 (real ou estimada; em partidas divididas, primeiro o lado do primeiro jogador do grupo).
// Uma entrada por slot, preferindo o jogador do grupo.
const rvPos=p=>p[3]??p[5]??null;
function rvLineup(m,accs){
  const sides=new Set(m[4].filter(p=>accs.has(p[0])).map(p=>p[1]));
  const list=m[4].filter(p=>sides.has(p[1])).sort((a,b)=>!accs.has(a[0])-!accs.has(b[0]));
  const seen=new Set(), out=[];
  for(const p of list){
    const k=Number.isInteger(p[4])?`s${p[4]}`:`a${p[0]}`;
    if(seen.has(k)) continue;
    seen.add(k); out.push(p);
  }
  for(const side of sides) for(let n=out.filter(p=>p[1]===side).length;n<5;n++) out.push([null,side,null,null,null,null]);
  const first=out.find(p=>accs.has(p[0]))?.[1];
  return out.map((p,i)=>({p,i})).sort((a,b)=>(a.p[1]!==first)-(b.p[1]!==first)||(rvPos(a.p)??(a.p[0]==null?10:9))-(rvPos(b.p)??(b.p[0]==null?10:9))||a.i-b.i).map(x=>x.p);
}
function rvCard({m,who,r,sel},accs){
  const [id,start,,avg]=m;
  const nm=x=>x.a.persona||x.p.name;
  // uma tile por jogador (grupo ou estranho) — mesmo desenho de antes, só que por lado.
  const tile=q=>{const [acc,,h]=q, pos=rvPos(q), est=q[3]==null&&pos!=null, x=accs.get(acc), hn=h!=null&&HEROES.names[h]?HEROES.names[h][1]:'';
    const c=pos!=null?` style="--c:var(--p${pos})"`:'', pl=pos!=null?`Pos ${pos} · ${POS[pos]}${est?' '+t('(estimada pela rota e pelo farm)'):''}`:t('Posição desconhecida'), pp=pos!=null?`<span class="rvpos${est?' est':''}" title="${esc(pl)}" aria-label="${esc(pl)}">${POS_SVG[pos]}<b>${est?'≈':''}${pos}</b></span>`:'';
    if(!x) return `<div class="rvpl ext${sel?' dim':''}"${c} title="${esc(t('Jogador de fora do grupo')+(hn?' · '+hn:'')+' · '+pl)}"><div class="rvph">${rvHeroHTML(h,'Herói não registrado nesta partida.')}${pp}</div><div class="rvwho"><i class="av" role="img" aria-label="${esc(t('Jogador de fora do grupo')+' · '+pl)}">${RV_USER}</i><span class="rvnm">${t('Aleatório')}</span></div></div>`;
    return `<div class="rvpl${sel&&!sel.has(acc)?' dim':''}"${c} title="${esc(x.p.name+(x.a.persona&&x.a.persona!==x.p.name?` (${x.a.persona})`:'')+(hn?' · '+hn:'')+' · '+pl)}"><div class="rvph">${rvHeroHTML(h)}${pp}</div><div class="rvwho">${x.a.avatar?`<img class="av" src="${esc(x.a.avatar)}" alt="${esc(nm(x)+' · '+pl)}" loading="lazy">`:`<i class="av" role="img" aria-label="${esc(nm(x)+' · '+pl)}">${esc(nm(x).slice(0,1).toUpperCase())}</i>`}<span class="rvnm">${esc(nm(x))}</span></div></div>`};
  // [PR 4e fix] Layout à prova de 6º tile: separa por lado e limita a 5 tiles por lado.
  // rvLineup já dedupa por (lado,slot); mesmo assim, um lado nunca pode renderizar mais de 5
  // (um 6º na mesma linha das 80px enceraria numa linha nova, lido como duplicado). Extras são
  // descartados (console.warn em dev); cada lado vira sua própria linha de grade.
  const lineup=rvLineup(m,accs);
  const cap5=list=>list.length>5?(typeof console!=='undefined'&&console.warn('rvLineup: lado com mais de 5 entradas, cortando extras',list.length),list.slice(0,5)):list;
  const rad=cap5(lineup.filter(p=>p[1]===1)), dire=cap5(lineup.filter(p=>p[1]===0));
  const rowHTML=list=>`<div class="rvrow">${list.map(tile).join('')}</div>`;
  const ppl=(rad.length?rowHTML(rad):'')+(dire.length?rowHTML(dire):'');
  const lvl=avg?medal(avg):`<span class="nod" title="${t('O OpenDota não informou o rank dos jogadores desta partida.')}">${t('Nível médio sem dados')}</span>`;
  const sides=new Set(who.map(p=>p[1])), side=sides.size>1?`<span class="rvside">${t('Dois lados')}</span>`:sides.has(1)?'<span class="rvside rad">Radiant</span>':'<span class="rvside dire">Dire</span>';
  return `<article class="rvc ${r}">
    <div class="cr">${rvResChip(r)}<span class="rvmeta">${side}<a class="mid" href="https://www.opendota.com/matches/${id}" target="_blank" rel="noopener" title="${t('Abrir a partida no OpenDota')}">#${id}</a></span></div>
    <div class="rvp">${ppl}</div>
    <div class="avg">${lvl}</div>
    <div class="dt" title="${esc(rvDate(start))} ${t('(Brasília)')}"><b>${rvTime(start)}</b><span>${rvAgo(start)}</span></div>
    <a class="btn sm act" href="#review/${id}" title="${t('Relatório de cada jogador do grupo nesta partida, pelo dota2.ai')}">${t('Relatório')} ${RV_ARROW}</a>
  </article>`;
}
// Seletor de contas da Steam: chips com o número de partidas de cada conta nos 14 dias.
function rvFilterHTML(all,accs){
  const cnt=new Map();
  for(const x of all) for(const [acc] of x.who) cnt.set(acc,(cnt.get(acc)||0)+1);
  const list=[...accs.entries()].map(([acc,{p,a}])=>({acc,p,a,nm:a.persona||p.name})).sort((x,y)=>x.nm.localeCompare(y.nm,'pt-BR'));
  if(!list.length) return '';
  const sel=new Set(rv.f.acc), none=!rv.f.acc.length;
  const chips=list.map(({acc,p,a,nm})=>{const n=cnt.get(acc)||0, on=sel.has(acc);
    return `<button type="button" data-rv-acc="${acc}" aria-pressed="${on}"${!n&&!on?' disabled':''} title="${esc(nm+(nm!==p.name?` (${p.name})`:''))}: ${tn(n,'{n} partida nos últimos {d} dias','{n} partidas nos últimos {d} dias',{d:RV_DAYS})}">${a.avatar?`<img src="${esc(a.avatar)}" alt="" loading="lazy">`:`<i>${esc(nm.slice(0,1).toUpperCase())}</i>`}<span>${esc(nm)}</span><small>${n}</small></button>`}).join('');
  const hint=rv.f.acc.length>1?`<span class="hint">${t('Mostrando só as partidas em que todas as contas escolhidas jogaram juntas.')}</span>`:'';
  return `<span class="lbl">${t('Contas')}</span><button type="button" class="all" data-rv-acc="" aria-pressed="${none}">${t('Todas')}</button>${chips}${hint}`;
}
// Aplica o filtro: só partidas com todas as contas escolhidas. O resultado (e o resumo) considera só essas contas.
function rvApplyFilter(all,accs){
  const sel=new Set(rv.f.acc.filter(acc=>accs.has(acc)));
  if(!sel.size) return all;
  const out=[];
  for(const x of all){
    const mine=x.who.filter(([acc])=>sel.has(acc));
    if(mine.length<sel.size) continue;
    out.push({...x,r:rvRes(x.m,mine),sel});
  }
  return out;
}
$('rvRows').addEventListener('click',e=>{if(e.target.closest('[data-rv-clear]')){rv.f.acc=[];save(RV_FKEY,rv.f);renderReview()}});
$('rvFilter').addEventListener('click',e=>{
  const b=e.target.closest('[data-rv-acc]'); if(!b||b.disabled) return;
  const acc=Number(b.dataset.rvAcc);
  rv.f.acc=!acc?[]:rv.f.acc.includes(acc)?rv.f.acc.filter(x=>x!==acc):[...rv.f.acc,acc];
  save(RV_FKEY,rv.f); renderReview();
});
function renderReview(){
  if($('view-review').hidden) return;
  if(rd&&rd.id){renderReport();return}
  const b=$('rvRefresh');
  b.disabled=rv.busy; b.querySelector('.ic').innerHTML=rv.busy?'<span class="spin"></span>':b.dataset.ic; b.querySelector('.lb').textContent=rv.busy?t('Atualizando…'):t('Atualizar');
  const bp=$('rvParse'); if(bp) bp.disabled=rv.busy; // o Analisar também trava durante qualquer ação longa (Atualizar, Carregar mais)

  const loading=rv.remote==null&&!rv.err&&!rv.old;
  const notes=[];
  if(rv.old) notes.push(`<span class="warn">${t('O Worker publicado ainda não tem a Análise de Partidas. A lista mostra só as partidas que este navegador buscou e ainda não é compartilhada com o grupo.')}</span>`);
  else if(rv.err&&rv.remote==null) notes.push(`<span class="err">${t('Não foi possível carregar o histórico do grupo: {e}',{e:esc(rv.err)})}${rv.local.length?' '+t('A lista mostra só as partidas que este navegador já buscou.'):''}</span>`);
  if(rv.msg) notes.push(rv.msg);
  const accs=rvAccounts();
  const all=loading?[]:rvMerge(rv.remote||[],rv.local).filter(m=>m[1]>=rvCut()).map(m=>({m,who:m[4].filter(p=>accs.has(p[0]))})).filter(x=>x.who.length).map(x=>({...x,r:rvRes(x.m,x.who)}));
  $('rvFilter').innerHTML=loading?`<span class="lbl">${t('Contas')}</span>${[64,96,88,104,80].map(w=>SK(w+'px',38,999)).join('')}`:rvFilterHTML(all,accs);
  const rows=loading?[]:rvApplyFilter(all,accs), filtered=rows!==all;
  if(!loading&&!rv.busy&&!rv.msg&&rv.at) notes.push(t('Atualizado às {h}.',{h:new Date(rv.at).toLocaleTimeString(LOC(),{hour:'2-digit',minute:'2-digit'})}));
  $('rvMsg').innerHTML=notes.join('<br>');
  $('rvSum').innerHTML=rvSumHTML(loading?null:rows,filtered?all.length:null);
  if(loading){$('rvRows').innerHTML=rvSkeleton();return}
  if(!rows.length&&filtered){$('rvRows').innerHTML=`<div class="rvempty"><span>${t(rv.f.acc.length>1?'Nenhuma partida dos últimos {d} dias com todas as contas escolhidas juntas.':'Nenhuma partida dos últimos {d} dias com a conta escolhida.',{d:RV_DAYS})}</span><button type="button" class="btn sm" data-rv-clear>${t('Mostrar todas as contas')}</button></div>`;return}
  if(!rows.length){$('rvRows').innerHTML=`<div class="rvempty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16M4 10h16M4 15h9M4 20h6"/><circle cx="18" cy="17.5" r="3"/><path d="M20.2 19.7 22 21.5"/></svg><span>${rv.err&&!rv.local.length?t('Sem dados para mostrar.'):t('Nenhuma partida ranqueada nos últimos {d} dias.',{d:RV_DAYS})+' '+t('Clique em <b>Atualizar</b> para buscar no OpenDota.')}</span></div>`;return}
  const days=[];
  for(const x of rows){const d=rvDay(x.m[1]);if(!days.length||days[days.length-1].d!==d)days.push({d,label:rvDayLabel(x.m[1]),list:[]});days[days.length-1].list.push(x)}
  let listHtml=days.map(g=>{const w=g.list.filter(x=>x.r==='w').length, l=g.list.filter(x=>x.r==='l').length;
    return `<h3 class="rvday">${esc(g.label)} <span>${tn(g.list.length,'{n} partida','{n} partidas')}</span><span class="rec" aria-label="${t('{w} vitórias e {l} derrotas',{w,l})}"><span class="w">${w}${t('V')}</span> · <span class="l">${l}${t('D')}</span></span></h3><div class="rvg">${g.list.map(x=>rvCard(x,accs)).join('')}</div>`}).join('');
  // "Carregar mais": mostra o próximo bloco de 30 enquanto o D1 tiver mais partidas na janela.
  if(rv.hasMore&&(rv.loadingMore||!rv.busy)){
    const spin=rv.loadingMore?'<span class="spin"></span>':'';
    listHtml+=`<button type="button" class="btn sm rvmore" data-rv-more${rv.loadingMore?' disabled':''}>${spin}${t('Carregar mais')}</button>`;
  }
  $('rvRows').innerHTML=listHtml;
}
$('rvRows').addEventListener('click',e=>{if(e.target.closest('[data-rv-more]'))loadMoreReview()});
// Reshape de uma resposta do GET /matches (D1) para o formato interno da tela:
//   x.m = [match_id, start_time, radiant_win(0/1), average_rank|null, players[], has_parsed(0/1)]
// O D1 guarda conta só do grupo; quem é de fora vem em `strangers` (slot, herói, posição), sem identidade,
// e entra com um id negativo de -1 a -10 pela vaga. Lado: player_slot < 128 => Radiante = 1.
const rvExtId=slot=>-(slot<128?slot+1:slot-122);
function rvTupleFromD1(j){
  return (j&&Array.isArray(j.matches)?j.matches:[]).map(me=>{
    // who player = [account_id, side(0/1), hero_id|null, pos|null, player_slot, pos estimada|null]. O slot serve
    // para uma só entrada por vaga da partida (grupo tem prioridade sobre o estranho no mesmo slot).
    const posOk=v=>Number.isInteger(v)&&v>=1&&v<=5?v:null, slotOk=v=>Number.isInteger(v)?v:null;
    const heroOk=v=>Number.isInteger(v)&&v>0?v:null;
    const who=(me.players||[]).map(p=>[p.account_id,slotOk(p.player_slot)!=null&&p.player_slot<128?1:0,heroOk(p.hero_id),posOk(p.pos),slotOk(p.player_slot),posOk(p.pos_est)]);
    const slots=new Set(who.map(p=>p[4]).filter(Number.isInteger));
    for(const x of me.strangers||[]){
      if(!Number.isInteger(x.player_slot)||slots.has(x.player_slot)) continue;
      who.push([rvExtId(x.player_slot),x.player_slot<128?1:0,heroOk(x.hero_id),posOk(x.pos),x.player_slot,posOk(x.pos_est)]);
      slots.add(x.player_slot);
    }
    // Auto-checagem de lado (dev apenas): o resultado (rvRes) compara who[][1] com m[2]=radiant_win.
    // Se a convenção player_slot<128=>Radiante=1 estiver invertida, todo resultado fica errado; este warn
    // só ajuda a pegar dados corrompidos (radiant_win fora de 0/1), já que a virada em si só aparece num
    // smoke: abrir uma partida conhecida e conferir o selo Vitória/Derrota.
    if(me.radiant_win!==0&&me.radiant_win!==1&&typeof console!=='undefined'&&console.warn){console.warn('rvTupleFromD1: radiant_win inválido', me.match_id, me.radiant_win)}
    return [me.match_id, me.start_time, me.radiant_win,
      Number.isInteger(me.average_rank)&&me.average_rank>=1?me.average_rank:null, who,
      me.has_parsed===1?1:0];
  });
}
// Partida descoberta na lista do OpenDota -> tupla interna p/ exibir já (grupo e, sem identidade, os demais).
function rvRawToTuple(m,acc){
  const {players,strangers}=listRoster(m,acc,rvAccounts()), side=slot=>slot<128?1:0, slot=v=>Number.isInteger(v)?v:null;
  return [m.match_id,m.start_time,m.radiant_win?1:0,
    Number.isInteger(m.average_rank)&&m.average_rank>=10?m.average_rank:null,
    [...players.map(p=>[p.account_id,side(p.player_slot),p.hero_id,null,slot(p.player_slot),null]),
     ...strangers.map(x=>[rvExtId(x.player_slot),x.side,x.hero_id,null,x.player_slot,null])],0];
}
// Partida -> contrato do POST /matches (valores ausentes como null, nunca 0).
function rvRawToContract(m,acc){
  const {players,strangers}=listRoster(m,acc,rvAccounts());
  return {match_id:m.match_id,start_time:m.start_time,duration:null,radiant_win:m.radiant_win?1:0,lobby_type:null,
    average_rank:Number.isInteger(m.average_rank)&&m.average_rank>=10?m.average_rank:null,
    radiant_score:null,dire_score:null,has_parsed:0,patch:null,
    players:players.map(p=>({...p,
      lane_role:null,is_roaming:null,pos:null,kills:null,deaths:null,assists:null,
      gold_per_min:null,xp_per_min:null,last_hits:null,denies:null,hero_damage:null,
      tower_damage:null,hero_healing:null,net_worth:null,obs_placed:null,sen_placed:null,
      camps_stacked:null,stuns:null,teamfight_participation:null})),
    strangers};
}
// Partida já guardada em que algum time do grupo não tem os 5 heróis.
function rvIncomplete(tuple){
  return !!tuple&&rvLineup(tuple,rvAccounts()).some(p=>p[2]==null);
}
// PR 3 — enriquecimento: reenvia um detalhe /matches/{id} já baixado para o POST /matches, sem chamada
// extra além da busca acima (option (b): refresh-time, limitada a partidas recentes não analisadas).
// Só contas do grupo entram; valores ausentes vão como null (nunca 0); o COALESCE/MAX do Worker preserva
// dados já analisados. Re-executar é idempotente.
async function rvEnrichMatchDetail(d){
  if(!d||!Number.isInteger(d.match_id)||!Number.isInteger(d.start_time)||typeof d.radiant_win!=='boolean') return;
  const grp=rvAccounts(), okPos=x=>Number.isInteger(x)&&x>=1&&x<=5?x:null;
  const num=v=>Number.isInteger(v)?v:null, real=v=>Number.isFinite(v)?v:null;
  const od=d.od_data, parsed=!!(od&&od.has_parsed===true);
  const match={match_id:d.match_id,start_time:d.start_time,duration:num(d.duration),
    radiant_win:d.radiant_win?1:0,lobby_type:num(d.lobby_type),
    average_rank:Number.isInteger(d.average_rank)&&d.average_rank>=1?d.average_rank:null,
    radiant_score:num(d.radiant_score),dire_score:num(d.dire_score),
    has_parsed:parsed?1:0,patch:num(d.patch),players:[]};
  for(const x of (d.players||[])){
    if(!grp.has(x.account_id)) continue; // só contas do grupo
    match.players.push({account_id:x.account_id,player_slot:num(x.player_slot),hero_id:num(x.hero_id),
      lane_role:num(x.lane_role),is_roaming:num(x.is_roaming),pos:okPos(x.position_est),
      kills:num(x.kills),deaths:num(x.deaths),assists:num(x.assists),
      gold_per_min:num(x.gold_per_min),xp_per_min:num(x.xp_per_min),
      last_hits:num(x.last_hits),denies:num(x.denies),
      hero_damage:num(x.hero_damage),tower_damage:num(x.tower_damage),hero_healing:num(x.hero_healing),
      net_worth:num(x.net_worth),obs_placed:num(x.obs_placed),sen_placed:num(x.sen_placed),
      camps_stacked:num(x.camps_stacked),stuns:real(x.stuns),teamfight_participation:real(x.teamfight_participation)});
  }
  // PR 4c — estranhos (não-grupo): portrait do herói no card, sem identidade. Guarda SÓ match_id +
  // player_slot + hero_id + lado (player_slot<128 => Radiante). NUNCA o account_id do estranho.
  match.strangers=[];
  for(const x of (d.players||[])){
    if(grp.has(x.account_id)) continue;   // não é estranho: é do grupo
    if(!Number.isInteger(x.player_slot)||x.player_slot<0||x.player_slot>255) continue;
    const h=Number.isInteger(x.hero_id)&&x.hero_id>0?x.hero_id:null;
    if(!h) continue;
    match.strangers.push({match_id:d.match_id,player_slot:x.player_slot,hero_id:h,side:x.player_slot<128?1:0,
      lane_role:num(x.lane_role),is_roaming:x.is_roaming==null?null:Number(!!x.is_roaming),gold_per_min:num(x.gold_per_min),last_hits:num(x.last_hits),pos:okPos(x.position_est)});
  }
  if(!match.players.length&&!match.strangers.length) return;
  try{const t0=performance.now(); let r,j;
    try{r=await fetch(WORKER+'/matches',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({matches:[match]})});j=await r.json().catch(()=>({}))}finally{callDone(performance.now()-t0)}
    if(!r.ok) throw new Error(tw(j.error)||t('Worker respondeu {s}',{s:r.status}));
    return Number(j.saved??0);
  }catch(e){return null} // falha silenciosa: o enriquecimento é retomado na próxima visita
}
// Partidas cujo detalhe o OpenDota já respondeu: não são pedidas de novo por 6 h (mesma espera do Worker entre
// tentativas de análise). rvForget é usado quando a pessoa pede a análise, para o resultado poder ser lido depois.
const RV_TRIED_KEY='dota-roles-enrich', RV_TRIED_TTL=6*3600e3;
const rvTried=()=>Object.fromEntries(Object.entries(load(RV_TRIED_KEY,{})||{}).filter(([,at])=>Date.now()-at<RV_TRIED_TTL));
function rvForget(ids){const m=rvTried(); ids.forEach(id=>delete m[id]); save(RV_TRIED_KEY,m)}
// Carrega a primeira página do histórico do grupo direto do banco D1 (/matches).
async function loadReviews(){
  try{
    const j=await workerGet(`/matches?days=${RV_DAYS}&limit=${rv.pageSize||30}&offset=0`);
    if(!Array.isArray(j.matches)){rv.old=true;rv.remote=null}
    else{
      rv.old=false; rv.page=0;
      rv.remote=rvFresh(rvTupleFromD1(j));
      rv.hasMore=!!j.has_more; rv.total=Number.isInteger(j.total)?j.total:null;
      rv.at=rv.at||Date.now();
    }
    // Phase A: partidas analisadas (has_parsed=1) já têm as posições; não rebuscar /matches/{id}.
    rv.parsed=new Set((rv.remote||[]).filter(m=>m[5]===1).map(m=>m[0]));
    rv.err='';
  }catch(e){rv.err=e.message}
  renderReview();
}
// "Carregar mais": busca a próxima página (30) e anexa à lista já carregada.
async function loadMoreReview(){
  if(rv.busy||!rv.hasMore) return;
  rv.busy=true; rv.loadingMore=true; renderReview();
  try{
    const j=await workerGet(`/matches?days=${RV_DAYS}&limit=${rv.pageSize||30}&offset=${(rv.page+1)*(rv.pageSize||30)}`);
    if(Array.isArray(j.matches)){
      const next=rvFresh(rvTupleFromD1(j));
      rv.remote=rvMerge(rv.remote,next).filter(m=>m[1]>=rvCut());
      rv.page+=1; rv.hasMore=!!j.has_more; rv.total=Number.isInteger(j.total)?j.total:null;
    }
  }catch(e){rv.err=e.message}
  finally{rv.busy=false;rv.loadingMore=false;renderReview()}
}
async function refreshReviews(){
  if(rv.busy) return; rv.busy=true; rv.msg=''; renderReview();
  const say=t=>{rv.msg=t;renderReview()};
  try{
    if(state.players.some(p=>p.accounts.some(a=>a.accountId==null))){say(t('Conferindo as contas da Steam…'));await hydrate(false)}
    const accs=[...rvAccounts().keys()];
    if(!accs.length) throw new Error(t('Nenhuma conta do grupo tem ID da Steam resolvido. Confira os links em Jogadores.'));
    // PR 4b: a lista lê o histórico do grupo direto do D1 (/matches), não mais o OpenDota.
    const first=await workerGet(`/matches?days=${RV_DAYS}&limit=${rv.pageSize||30}&offset=0`);
    if(!Array.isArray(first.matches)){rv.old=true;rv.remote=null}
    else{
      rv.old=false; rv.page=0;
      rv.remote=rvFresh(rvTupleFromD1(first));
      rv.hasMore=!!first.has_more; rv.total=Number.isInteger(first.total)?first.total:null;
      rv.at=rv.at||Date.now();
    }
    rv.parsed=new Set((rv.remote||[]).filter(m=>m[5]===1).map(m=>m[0]));

    // PR 3 (option b): busca de detalhe pequena e limitada SÓ para partidas recentes não analisadas,
    // para re-alimentar o POST /matches (estatísticas analisadas). Cap baixo para o uso do OpenDota
    // ficar mínimo (tier livre ~60 req/min). Nunca busca as já analisadas; só a janela de 14 dias.
    const RV_ENRICH_PER_RUN=8;      // por refresh (OpenDota detalhe minúsculo sob rate-limit do tier livre)
    let enrichCount=0;
    for(const m of (rv.remote||[])){
      if(m[5]===1) continue;                  // já analisada: nada a enriquecer
      if(!(m[1]>=rvCut())) continue;          // recente (janela de 14 dias)
      if(enrichCount>=RV_ENRICH_PER_RUN) break;
      if(rvTried()[m[0]]) continue;          // já consultada há pouco, mesmo antes de recarregar a página
      let d, saved;
      try{d=await api(`/matches/${m[0]}`)}catch(e){if(e&&e.rate){break}continue} // sem resposta: não marca
      if(d&&d.players){ saved=await rvEnrichMatchDetail(d); enrichCount++; }
      // analisada mas não salva no banco: não marca, para tentar de novo
      if(!(saved===null&&d.od_data?.has_parsed===true)) save(RV_TRIED_KEY,{...rvTried(),[m[0]]:Date.now()});
    }

    // Recuperação seletiva (catch-up): o OpenDota serve só para descobrir o que o D1 ainda não
    // tem (partida nova) ou que ainda não foi analisado (has_parsed=0), em ~1 chamada por conta na
    // lista. Partidas que já estão no D1 E já foram analisadas NÃO são rebuscadas nem re-disparadas.
    const knownD1=new Set((rv.remote||[]).map(m=>m[0]));
    const knownParsed=rv.parsed;
    const newRaw=[], fillRaw=[], parseTuples=[], fails=[]; let k=0;
    const parseSeen=new Set(), filled=new Set();
    const byId=new Map((rv.remote||[]).map(m=>[m[0],m]));
    for(const acc of accs){
      say(t('Buscando partidas no OpenDota: conta {i} de {n}…',{i:++k,n:accs.length}));
      try{
        const list=(await matchList(acc,{days:RV_DAYS,force:true,heroes:true})).rows; // botão apertado: busca de novo
        for(const m of list){
          if(m.lobby_type!==7||!m.match_id||!(m.start_time>=rvCut())||m.radiant_win==null) continue;
          // guardada sem os 5 heróis: a própria lista já traz os 10, então completa sem chamada extra
          if(!filled.has(m.match_id)&&m.heroes&&rvIncomplete(byId.get(m.match_id))){filled.add(m.match_id);fillRaw.push({m,acc})}
          if(knownParsed.has(m.match_id)) continue; // já analisada no D1: pula
          if(knownD1.has(m.match_id)){
            // está no D1 mas ainda não analisada: só precisa do trigger de análise
            if(!parseSeen.has(m.match_id)){parseSeen.add(m.match_id);parseTuples.push(rvRawToTuple(m,acc))}
            continue;
          }
          // partida nova (fora do D1): grava para inserir no /matches e disparar análise
          newRaw.push({m,acc});
          if(!parseSeen.has(m.match_id)){parseSeen.add(m.match_id);parseTuples.push(rvRawToTuple(m,acc))}
          knownD1.add(m.match_id);
        }
      }catch(e){fails.push(rvAccounts().get(acc).p.name);if(e.rate){fails.push(...accs.slice(k).map(x=>rvAccounts().get(x).p.name));break}}
    }

    let saveErr='';
    // Insere partidas novas no histórico compartilhado (/matches), em lotes de até 100.
    if((newRaw.length||fillRaw.length)&&!rv.old){
      const insertBody=[...newRaw,...fillRaw].map(({m,acc})=>rvRawToContract(m,acc));
      try{const t0=performance.now(); let r,j;
        for(let i=0;i<insertBody.length;i+=100){
          try{r=await fetch(WORKER+'/matches',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({matches:insertBody.slice(i,i+100)})});j=await r.json().catch(()=>({}))}finally{callDone(performance.now()-t0)}
          if(!r.ok) throw new Error(tw(j.error)||t('Worker respondeu {s}',{s:r.status}));
        }
      }catch(e){saveErr=e.message}
    }
    // Trigger de análise (POST /reviews) só para as partidas ainda não analisadas encontradas.
    if(parseTuples.length&&!rv.old){
      const reviewTuples=[...parseTuples, ...(rv.remote||[]).filter(m=>m[5]===0&&!parseSeen.has(m[0]))];
      const by=new Map(); for(const t of reviewTuples) if(!by.has(t[0])) by.set(t[0], [...t, 0]);
      const send=[...by.values()].filter(m=>m[1]>=rvCut()).sort((a,b)=>b[1]-a[1]).slice(0,40);
      try{const t0=performance.now(); let r,j;
        try{r=await fetch(WORKER+'/reviews',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({matches:send})});j=await r.json().catch(()=>({}))}finally{callDone(performance.now()-t0)}
        if(!r.ok) throw new Error(tw(j.error)||t('Worker respondeu {s}',{s:r.status}));
        if(j.saved==null) rv.old=true;
      }catch(e){saveErr=e.message}
    }
    // Exibe as partidas novas já nesta tela (guardadas também no navegador, como antes).
    if(newRaw.length){
      const newTuples=newRaw.map(({m,acc})=>rvRawToTuple(m,acc));
      rv.local=rvMerge(rv.local,newTuples).filter(m=>m[1]>=rvCut()); save(RV_KEY,rv.local);
    }
    rv.msg=''; rv.at=Date.now();
    if(!rv.old) await loadReviews();
    const notes=[];
    if(fails.length) notes.push(`<span class="warn">${t('Não consegui buscar as partidas de: {list}. Tente de novo em um minuto.',{list:esc([...new Set(fails)].join(', '))})}</span>`);
    if(saveErr) notes.push(`<span class="err">${t('As partidas novas não foram salvas no histórico do grupo: {e}',{e:esc(saveErr)})}</span>`);
    rv.msg=notes.join('<br>');
  }catch(e){rv.msg=`<span class="err">${esc(e.message)}</span>`}
  finally{rv.busy=false;renderReview()}
}
$('rvRefresh').dataset.ic=$('rvRefresh').querySelector('.ic').innerHTML;
$('rvRefresh').onclick=refreshReviews;

// ---------- Analisar manual (PR 4d) ----------
// Botão "Analisar": pede a análise (POST /reviews) das 10 partidas mais recentes do D1 que ainda
// não foram processadas (has_parsed=0). Só DISPARA os pedidos — a análise no OpenDota é assíncrona
// e leva alguns minutos; a tela não espera nem atualiza o has_parsed aqui, o usuário atualiza depois.
// O Worker aceita até PARSE_REQUESTS_PER_POST (5) pedidos de parse por POST, então enviamos em lotes de 5.
const RV_PARSE_PER_RUN=10, RV_PARSE_POST_COUNT=5;
async function parseRecentReview(){
  if(rv.busy) return; rv.busy=true; rv.msg='';
  const bp=$('rvParse');
  const bpIc=bp&&bp.querySelector('.ic'), bpLb=bp&&bp.querySelector('.lb');
  if(bp){bp.dataset.ic=bp.dataset.ic||bpIc.innerHTML;} // guarda o ícone original na 1ª vez
  if(bpIc)bpIc.innerHTML='<span class="spin"></span>'; if(bpLb)bpLb.textContent=t('Analisando…');
  renderReview();
  const say=msg=>{rv.msg=msg;renderReview()};
  try{
    // 1) Lê as 10 mais recentes do D1 e fica só com as ainda não analisadas (has_parsed=0).
    const j=await workerGet(`/matches?days=${RV_DAYS}&limit=10&offset=0`);
    rv.old=!Array.isArray(j.matches);
    const recent=(Array.isArray(j.matches)?j.matches:[]).map(m=>rvTupleFromD1({matches:[m]})[0]).filter(m=>m&&m[5]===0);
    if(!recent.length) say(t('Não há partida recente ainda não analisada para processar. Clique em<b> Atualizar</b> se acabou de jogar.'));
    else{
      // Construção das tuplas do POST /reviews: [match_id, start_time, radiant_win, average_rank|null, players[], 0].
      const by=new Map(); for(const m of recent) if(m&&!by.has(m[0])) by.set(m[0],[m[0],m[1],m[2],m[3],m[4],0]);
      const tuples=[...by.values()].sort((a,b)=>b[1]-a[1]).slice(0,RV_PARSE_PER_RUN);
      // Envia em lotes de 5: o Worker só dispara até 5 parses por POST (PARSE_REQUESTS_PER_POST).
      let done=0, blocked=0;
      for(let i=0;i<tuples.length;i+=RV_PARSE_POST_COUNT){
        const chunk=tuples.slice(i,i+RV_PARSE_POST_COUNT);
        const t0=performance.now(); let r,j;
        try{r=await fetch(WORKER+'/reviews',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({matches:chunk})});j=await r.json().catch(()=>({}))}
        catch(e){blocked++;continue}
        finally{callDone(performance.now()-t0)}
        if(r.status===429){blocked++;continue}
        if(!r.ok){blocked++;continue}
        if(j.saved==null) rv.old=true; else done+=j.asked??chunk.length;
        rvForget(chunk.map(m=>m[0])); // pediu análise: o próximo Atualizar pode ler o resultado
      }
      rv.msg=blocked
        ? `<span class="warn">${t('Pedimos a análise de {n} partida(s), mas o OpenDota está no limite por enquanto. As posições aparecem após alguns minutos, ao atualizar.',{n:done})}</span>`
        : done?t('Análise pedida para {n} partida(s). As posições aparecem após alguns minutos, ao atualizar.',{n:done})
        : t('Nenhum pedido novo agora: essas partidas já foram pedidas há pouco, já estão analisadas ou chegaram a um limite de pedidos.');
      renderReview();
    }
  }catch(e){
    rv.msg=`<span class="err">${esc(e.message||t('erro desconhecido'))}</span>`;
  }finally{
    if(bpIc)bpIc.innerHTML=bp.dataset.ic||bpIc.innerHTML; if(bpLb)bpLb.textContent=t('Analisar');
    rv.busy=false; renderReview();
  }
}
$('rvParse').onclick=parseRecentReview;

// ---------- Relatório da partida (dota2.ai) ----------
// Ao abrir #review/<match>, o app pede ao Worker o placar (herói de cada jogador) e, para cada jogador do grupo,
// o relatório do dota2.ai (github.com/qianhaoq/dota2.ai). O Worker repassa à API pública do site (sem chave; o site
// não libera CORS para o navegador) e guarda no D1 os relatórios prontos, para o grupo não gerar de novo.
// Fluxo no dota2.ai: baixar e analisar o replay (prepare, ~1 min) → um relatório por herói (~2 a 3 min cada).
const RD_POLL=15e3, RD_PREP_POLL=10e3, RD_LIMIT_WAIT=120;
var rd={id:null};
// Jogador aberto no relatório: a última escolha fica salva neste navegador e volta a ser aberta nas próximas partidas.
const RD_PKEY='dota-roles-report-player';
const rdNew=id=>({id,sb:null,sbErr:'',old:false,trace:null,parse:null,prepErr:'',prepAsked:false,h:{},timer:null,gen:(rd.gen||0)+1});
const rdMatch=id=>rvMerge(rv.remote||[],rv.local).find(m=>m[0]===id)||null;
const rdFmt=t=>esc(t).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'<code>$1</code>');
const RD_TOPIC=trObj({laning:'Fase de rotas',skills_and_items:'Habilidades e itens',vision_and_macro:'Visão e macro',midgame:'Meio de jogo',lategame:'Fim de jogo',game_plan:'Plano de jogo',teamfights:'Lutas',farming:'Farm'});
async function rdCall(path,body){
  const t0=performance.now(); let r,j;
  try{r=await fetch(WORKER+path,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});j=await r.json().catch(()=>({}))}
  catch(e){svcMark('worker','down',0,'sem resposta');throw new Error(t('O Worker não respondeu.'))}
  finally{callDone(performance.now()-t0)}
  if('steamid' in j){rd.old=true;throw new Error('old')} // Worker anterior: a rota cai no perfil da Steam
  svcMark('worker',r.ok||r.status===429?'ok':'err',performance.now()-t0,r.ok?'':j.error||`respondeu ${r.status}`);
  if(r.status===429){const e=new Error(tw(j.error)||t('Limite do dota2.ai atingido.'));e.limit=j.retry_after||RD_LIMIT_WAIT;throw e}
  if(!r.ok&&r.status!==202) throw new Error(tw(j.error)||t('Worker respondeu {s}',{s:r.status}));
  return j;
}
const rdErr=j=>tw(j.error)||t({unknown_hero:'o dota2.ai não encontrou este herói na partida.',no_trace:'o replay da partida ainda não foi analisado.',failed:'a análise falhou no dota2.ai.'}[j.status]||'')||t('o dota2.ai respondeu "{s}".',{s:j.status||t('sem status')});
function rdStop(){if(rd.timer){clearTimeout(rd.timer);rd.timer=null}}
function openReport(id){
  if(rd.id===id){renderReport();if(!rd.timer&&!rd.busy)rdRun(rd.gen);return}
  rdStop(); rd=rdNew(id); renderReport(); rdRun(rd.gen);
}
function closeReport(){rdStop();rd={id:null,gen:rd.gen}}
// Jogadores do grupo na partida, com o herói vindo do placar (conta privada no Dota → sem herói).
function rdPlayers(){
  const m=rdMatch(rd.id), accs=rvAccounts();
  const ours=m?rvLineup(m,accs).filter(p=>accs.has(p[0])):[];
  return ours.map(([acc,rad])=>{
    const sp=rd.sb&&rd.sb.players.find(x=>x.account_id===acc);
    return {acc,rad,...accs.get(acc),sp,hero:sp&&sp.hero&&sp.hero.slug||null};
  });
}
async function rdRun(gen){
  if(rd.busy) return; rd.busy=true;
  try{await rdStep(gen)}finally{if(rd.gen===gen)rd.busy=false}
}
async function rdStep(gen){
  const live=()=>rd.gen===gen&&!$('view-review').hidden;
  rd.timer=null;
  try{
    if(!rd.sb){
      try{rd.sb=await rdCall(`/d2ai/${rd.id}/scoreboard`)}catch(e){if(!live())return;if(!rd.old)rd.sbErr=e.message;renderReport();return}
      if(!live()) return;
      if(!rdMatch(rd.id)&&rv.remote==null) await loadReviews();
    }
    const pl=rdPlayers().filter(p=>p.hero);
    // 1) relatórios já guardados ou em andamento
    for(const p of pl){
      const h=rd.h[p.hero]||(rd.h[p.hero]={st:'check'});
      if(/^(ready|error|idle|start)$/.test(h.st)||(h.st==='limit'&&Date.now()<h.until)) continue;
      if(h.st==='check'||h.st==='running'||h.st==='limit'){
        try{const j=await rdCall(`/d2ai/${rd.id}/review?hero=${p.hero}`);
          if(j.status==='ready'&&j.review){h.st='ready';h.review=j.review;h.saved=j.saved}
          else if(/^(running|queued|pending|reviewing|parsing|started)$/.test(j.status)) h.st='running';
          else if(/^(no_trace|none|not_started|missing|idle)$/.test(j.status)) h.st='idle'; // só gera quando alguém pedir
          else{h.st='error';h.err=rdErr(j)}
        }catch(e){if(e.limit){h.st='limit';h.until=Date.now()+e.limit*1e3}else{h.st='error';h.err=e.message}}
        if(!live()) return; renderReport();
      }
    }
    // 2) replay: analisar antes de pedir relatórios novos
    const need=pl.filter(p=>rd.h[p.hero].st==='start');
    if(need.length&&!rd.trace){
      const s=await rdCall(`/d2ai/${rd.id}/status`); if(!live()) return;
      rd.trace=s.trace||s.degraded; rd.parse=s.parse;
      if(!rd.trace){
        const ps=s.parse&&s.parse.status;
        if(ps&&!/^(none|running|queued|pending)$/.test(ps)&&rd.prepAsked){rd.prepErr=(s.parse.error||s.parse.message||t('O dota2.ai não conseguiu analisar o replay desta partida.'));renderReport();return}
        if(!ps||ps==='none'||!/^(running|queued|pending)$/.test(ps)){
          try{const r=await rdCall(`/d2ai/${rd.id}/prepare`,{});rd.parse=r;rd.prepAsked=true}
          catch(e){if(e.limit){rd.parse={status:'limit'};renderReport();rd.timer=setTimeout(()=>{rd.timer=null;rdRun(gen)},e.limit*1e3);return}throw e}
        }
        renderReport(); rd.timer=setTimeout(()=>{rd.timer=null;rdRun(gen)},RD_PREP_POLL); return;
      }
    }
    // 3) pede os relatórios que faltam
    for(const p of pl){
      const h=rd.h[p.hero]; if(h.st!=='start') continue;
      try{const j=await rdCall(`/d2ai/${rd.id}/review`,{hero:p.hero});
        if(j.status==='ready') h.st='check';
        else if(/^(running|queued|pending|reviewing|started)$/.test(j.status)) h.st='running';
        else{h.st='error';h.err=rdErr(j)}
      }catch(e){if(e.limit){h.st='limit';h.until=Date.now()+e.limit*1e3}else{h.st='error';h.err=e.message}}
      if(!live()) return; renderReport();
    }
    const wait=pl.map(p=>rd.h[p.hero]).filter(h=>/^(running|check|limit)$/.test(h.st));
    if(wait.length){
      const next=Math.max(RD_POLL,...wait.filter(h=>h.st==='limit').map(h=>h.until-Date.now()));
      rd.timer=setTimeout(()=>{rd.timer=null;rdRun(gen)},wait.some(h=>h.st!=='limit')?RD_POLL:next);
    }
  }catch(e){
    if(!live()) return;
    if(e.limit){rd.parse={status:'limit'};rd.timer=setTimeout(()=>{rd.timer=null;rdRun(gen)},e.limit*1e3)}
    else if(!rd.old) rd.prepErr=e.message;
  }
  renderReport();
}
// Gera o relatório só dos jogadores escolhidos (hero = slug) ou de todos que ainda não têm.
function rdGen(hero){
  rdStop();
  for(const p of rdPlayers()) if(p.hero&&(hero?p.hero===hero:true)&&(rd.h[p.hero]||{}).st==='idle') rd.h[p.hero]={st:'start'};
  renderReport(); rdRun(rd.gen);
}
function rdRetry(hero){
  rdStop();
  if(hero){rd.h[hero]={st:'start'}}else{rd.prepErr='';rd.sbErr='';rd.prepAsked=false;rd.trace=null;for(const k in rd.h)if(rd.h[k].st==='error')rd.h[k]={st:'check'}}
  renderReport(); rdRun(rd.gen);
}
function rdWait(text){
  return `<div class="rdwait"><div class="msg"><span class="spin" aria-hidden="true"></span><span>${text}</span></div>${SK('100%',14,6,1)}${SK('92%',14,6,1)}${SK('70%',14,6,1)}${SK('100%',64,10,1)}${SK('100%',64,10,1)}</div>`;
}
function rdReportHTML(r,hero){
  const item=(x,cls)=>{const hl=x.headline&&x.headline.value?`<div class="hl"><b>${esc(x.headline.value)}</b>${x.headline.label?`<small>${esc(x.headline.label)}</small>`:''}</div>`:'<div class="hl" aria-hidden="true" style="visibility:hidden"></div>';
    return `<div class="rdi ${cls}">${hl}<p class="t">${rdFmt(x.title)}</p>${x.detail||x.claim?`<p>${rdFmt(x.detail||x.claim)}</p>`:''}${x.fix?`<p class="fx"><em>${t('Como corrigir:')}</em> ${rdFmt(x.fix)}</p>`:''}</div>`};
  const hi=(r.highlights||[]).filter(x=>x&&x.title), fi=(r.findings||[]).filter(x=>x&&x.title), f=r.next_game_focus, ch=(r.chapters||[]).filter(x=>x&&x.title);
  const bs=(r.blind_spots||[]).filter(x=>typeof x==='string');
  return `${r.verdict?`<h4>${t('Resumo')}</h4><p class="rdv">${rdFmt(r.verdict)}</p>`:''}
    ${hi.length?`<h4>${t('O que foi bem')}</h4>${hi.map(x=>item(x,'good')).join('')}`:''}
    ${fi.length?`<h4>${t('O que mudar')}</h4>${fi.map(x=>item(x,'bad')).join('')}`:''}
    ${f&&f.title?`<h4>${t('Foco para a próxima partida')}</h4><div class="rdf"><p class="t">${rdFmt(f.title)}</p>${f.cue?`<p><span>${t('Quando:')}</span> ${rdFmt(f.cue)}</p>`:''}${f.action?`<p><span>${t('O que fazer:')}</span> ${rdFmt(f.action)}</p>`:''}${f.why?`<p><span>${t('Por quê:')}</span> ${rdFmt(f.why)}</p>`:''}</div>`:''}
    ${ch.length||bs.length?`<details><summary>${t('Análise por fase do jogo')}</summary>${ch.map(c=>`<p><b>${esc(RD_TOPIC[c.topic]||'')}${RD_TOPIC[c.topic]?' · ':''}${rdFmt(c.title)}</b><br>${rdFmt(c.analysis||'')}</p>`).join('')}${bs.length?`<p><b>${t('O que o replay não mostra')}</b></p><ul>${bs.map(x=>`<li>${rdFmt(x)}</li>`).join('')}</ul>`:''}</details>`:''}
    <div class="rdlink"><a href="https://dota2.ai/r/${rd.id}?hero=${encodeURIComponent(hero)}&lang=en" target="_blank" rel="noopener">${t('Abrir o relatório completo no dota2.ai')}</a></div>`;
}
function rdBody(p){
  if(rd.old) return '';
  if(!rd.sb) return rd.sbErr?'':rdWait(t('Buscando o placar da partida…'));
  if(!p.hero) return `<p class="mute">${t('O placar não mostra o herói deste jogador (perfil do Dota com dados privados). Sem o herói não dá para gerar o relatório.')}</p>`;
  const h=rd.h[p.hero]||{st:'check'};
  if(h.st==='ready') return rdReportHTML(h.review,p.hero);
  if(h.st==='error') return `<div class="rderr"><span class="err">${t('Não foi possível gerar o relatório: {e}',{e:esc(h.err)})}</span><button class="btn sm" data-rd-retry="${esc(p.hero)}">${t('Tentar de novo')}</button></div>`;
  if(rd.prepErr) return `<p class="mute">${t('O relatório depende da análise do replay.')}</p>`;
  if(h.st==='limit') return rdWait(t('Na fila: o dota2.ai permite cerca de 5 análises a cada 10 minutos. Tentando de novo às {h}.',{h:new Date(h.until).toLocaleTimeString(LOC(),{hour:'2-digit',minute:'2-digit'})}));
  if(h.st==='check') return rdWait(t('Procurando um relatório já gerado…'));
  if(h.st==='idle') return `<div class="rdcta"><span class="ico">${RD_IC.spark}</span><div><b>${t('Relatório ainda não gerado')}</b><p>${t('Leva cerca de 3 minutos e conta no limite de análises do dota2.ai.')}</p></div><button type="button" class="rdgo" data-rd-gen="${esc(p.hero)}">${RD_IC.spark}${t('Gerar relatório')}</button></div>`;
  if(!rd.trace) return rdWait(rd.parse&&rd.parse.status==='limit'?t('Na fila: limite de análises do dota2.ai. Tentando de novo em 2 minutos.'):t('Baixando e analisando o replay da partida no dota2.ai (cerca de 1 minuto)…'));
  return rdWait(t('Gerando o relatório (cerca de 3 minutos)…'));
}
// Situação do relatório de cada jogador, sempre com texto (não só cor).
function rdTag(p){
  if(rd.old||!rd.sb||!p.hero) return '';
  const st=(rd.h[p.hero]||{st:'check'}).st;
  if(st==='ready') return `<span class="rtag st ok">${t('Relatório pronto')}</span>`;
  if(st==='error') return `<span class="rtag st bad">${t('Com erro')}</span>`;
  if(st==='idle') return `<span class="rtag st">${t('Sem relatório')}</span>`;
  if(st==='check') return '';
  if(st==='limit') return `<span class="rtag st run">${t('Na fila')}</span>`;
  return `<span class="rtag st run">${t('Gerando')}</span>`;
}
// Situação curta para a aba do jogador (sempre com texto). Enquanto não se sabe, bloco de carregamento.
function rdTabTag(p){
  if(rd.old||rd.sbErr&&!rd.sb) return '';
  if(!rd.sb) return SK('80px',12);
  if(!p.hero) return `<span class="s">${t('Sem herói')}</span>`;
  const st=(rd.h[p.hero]||{st:'check'}).st;
  if(st==='check') return SK('80px',12);
  const [c,x]={ready:['ok','Pronto'],error:['bad','Com erro'],idle:['','Sem relatório'],limit:['run','Na fila']}[st]||['run','Gerando'];
  return `<span class="s st ${c}">${t(x)}</span>`;
}
// Escolhe o jogador aberto: o já aberto nesta partida, senão o último escolhido, senão a primeira conta do filtro do
// Match Review, senão o primeiro da lista.
function rdPick(pl){
  const has=a=>pl.some(p=>p.acc===a);
  if(has(rd.sel)) return rd.sel;
  const saved=load(RD_PKEY,null), fl=(load(RV_FKEY,{acc:[]}).acc||[]).find(has);
  return has(saved)?saved:fl!=null?fl:pl[0].acc;
}
function rdSelect(acc,focus){
  rd.sel=acc; try{localStorage.setItem(RD_PKEY,JSON.stringify(acc))}catch(e){}
  renderReport();
  if(focus){const b=$('rdView').querySelector('.rdtab[aria-selected="true"]');if(b)b.focus()}
}
const RD_IC={
  spark:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
  cal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  clock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  ext:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>'
};
function renderReport(){
  const v=$('rdView'); if(!rd.id||$('view-review').hidden) return;
  $('rvList').hidden=true; v.hidden=false; $('rvRefresh').style.display='none';
  const m=rdMatch(rd.id), pl=m?rdPlayers():[], accsLoading=rv.remote==null&&!rv.err&&!rv.old;
  let meta, r='';
  if(m){
    const who=m[4].filter(p=>rvAccounts().has(p[0])); r=rvRes(m,who);
    const d=rd.sb&&rd.sb.match.duration;
    const dur=d?t('{t} de jogo',{t:`${Math.floor(d/60)}:${String(d%60).padStart(2,'0')}`}):rd.sb||rd.old||rd.sbErr?'':SK('90px',14);
    meta=`<div>${rvResChip(r)}</div><h2>${t('Partida')} <small>#${rd.id}</small></h2>
      <div class="rdmeta"><span>${RD_IC.cal}${rvDate(m[1])} ${t('(Brasília)')}</span>${dur?`<span>${RD_IC.clock}${dur}</span>`:''}${m[3]?`<span>${t('Nível médio')}: ${esc(rankName(m[3]))}</span>`:''}</div>`;
  }else meta=accsLoading?`<div>${SK('80px',24,999)}</div><h2>${t('Partida')} <small>#${rd.id}</small></h2><div class="rdmeta">${SK('200px',14)}</div>`:`<h2>${t('Partida')} <small>#${rd.id}</small></h2><div class="rdmeta"><span class="warn">${t('Esta partida não está na Análise de Partidas dos últimos 14 dias.')}</span></div>`;
  const notes=[];
  if(rd.old) notes.push(`<span class="warn">${t('O Worker publicado ainda não tem o relatório do dota2.ai. Ele fica disponível assim que a nova versão do Worker for publicada (automático no merge).')}</span>`);
  else if(rd.sbErr) notes.push(`<span class="err">${t('Não foi possível buscar a partida no dota2.ai: {e}',{e:esc(rd.sbErr)})}</span> <button class="btn sm" data-rd-retry="">${t('Tentar de novo')}</button>`);
  else if(rd.prepErr) notes.push(`<span class="err">${t('Não foi possível analisar o replay: {e}',{e:esc(rd.prepErr)})}</span> <button class="btn sm" data-rd-retry="">${t('Tentar de novo')}</button>`);
  const idle=pl.filter(p=>p.hero&&(rd.h[p.hero]||{}).st==='idle').length;
  const av=(p,nm)=>p.a.avatar?`<img class="pav" src="${esc(p.a.avatar)}" alt="">`:`<i class="pav">${esc(nm.slice(0,1).toUpperCase())}</i>`;
  const hico=sp=>sp&&sp.hero&&sp.hero.icon?`<img class="hi" src="${esc(sp.hero.icon)}" alt="">`:'';
  const card=p=>{
    const nm=p.a.persona||p.p.name, sp=p.sp;
    const hero=sp&&sp.hero?esc(sp.hero.name):rd.sb?t('Herói desconhecido'):rd.old||rd.sbErr?t('Herói indisponível'):SK('110px',14);
    const st=[['K/D/A',sp&&sp.kda?sp.kda.join('/'):null],['GPM',sp&&sp.gpm],['XPM',sp&&sp.xpm],[t('Patrimônio'),sp&&sp.net_worth!=null?nf(sp.net_worth):null]];
    return `<article class="rdp" id="rdpanel" role="tabpanel" aria-labelledby="rdt-${p.acc}"><div class="rdh"><div class="pa">${av(p,nm)}${hico(sp)}</div><div class="nm"><b title="${esc(p.p.name)}">${esc(nm)}</b><span>${hero}</span></div><div class="rdtags"><span class="rtag ${p.rad?'rad':'dire'}">${p.rad?'Radiant':'Dire'}</span>${rdTag(p)}</div></div>
      <dl class="rdst">${st.map(([k,v])=>`<div><dt>${k}</dt><dd>${v!=null?esc(v):rd.sb||rd.old||rd.sbErr?'—':SK('48px',18)}</dd></div>`).join('')}</dl>
      ${rd.old||rd.sbErr&&!rd.sb?'':`<div class="rdb">${rdBody(p)}</div>`}</article>`;
  };
  // Abas com todos os jogadores do grupo na partida (sem rolar a página para achar alguém) e só o escolhido aberto abaixo.
  let tabs='', body='';
  if(!m){
    if(accsLoading){
      tabs=`<div class="rdtabs" aria-hidden="true">${[0,1,2].map(()=>`<div class="rdtab"><span class="pa">${SK('40px',40,10)}</span><b>${SK('100px',14)}</b><small>${SK('80px',12)}</small><span class="s">${SK('70px',12)}</span></div>`).join('')}</div>`;
      body=`<div class="rdp" aria-hidden="true"><div class="rdh"><div class="pa">${SK('52px',52,12)}</div><div class="nm">${SK('140px',18)}<br>${SK('110px',14)}</div><div class="rdtags">${SK('64px',24,999)}</div></div>${rdWait(t('Carregando a partida…'))}</div>`;
    }
  }else if(pl.length){
    const sel=rd.sel=rdPick(pl);
    if(pl.length>1) tabs=`<div class="rdtabs"><div class="rdtl" role="tablist" aria-label="${t('Jogadores do grupo na partida')}">${pl.map(p=>{
      const nm=p.a.persona||p.p.name, sp=p.sp, on=p.acc===sel;
      const sub=sp&&sp.hero?esc(sp.hero.name):rd.sb?t('Herói desconhecido'):rd.old||rd.sbErr?t('Herói indisponível'):SK('90px',12);
      return `<button type="button" class="rdtab" role="tab" id="rdt-${p.acc}" aria-selected="${on}" aria-controls="rdpanel" tabindex="${on?0:-1}" data-rd-sel="${p.acc}" title="${esc(nm+(nm!==p.p.name?` (${p.p.name})`:''))}"><span class="pa">${av(p,nm)}${hico(sp)}</span><b>${esc(nm)}</b><small>${sub}</small>${rdTabTag(p)||'<span class="s"></span>'}</button>`;
    }).join('')}</div>${!rd.old&&idle>1?rdAllCard(idle):''}</div>`;
    body=card(pl.find(p=>p.acc===sel));
  }
  const ae=document.activeElement, keep=ae&&v.contains(ae)&&(ae.classList.contains('rdtab')?'.rdtab[aria-selected="true"]':ae.classList.contains('rdall')?'.rdall':'');
  v.innerHTML=`<div class="rdtop"><a class="btn sm" href="#review">← ${t('Voltar à lista')}</a></div>
    <div class="rdhero ${r}"><div>${meta}</div><a class="btn sm" href="https://www.opendota.com/matches/${rd.id}" target="_blank" rel="noopener">${t('Abrir no OpenDota')} ${RD_IC.ext}</a></div>
    <p class="rdnote" aria-live="polite">${notes.join('<br>')}</p>
    ${tabs}<div class="rdlist">${body}</div>
    <p class="rdfoot">${t('Relatórios gerados pelo <a href="https://dota2.ai/" target="_blank" rel="noopener">dota2.ai</a> a partir do replay da partida, em inglês. Escolha para quem gerar; os relatórios prontos ficam salvos para o grupo e você pode sair desta tela enquanto eles são gerados.')}</p>`;
  if(keep){const b=v.querySelector(keep);if(b)b.focus({preventScroll:true})}
}
// "Gerar para todos" é um card do mesmo tamanho das abas. Para não gastar análises do dota2.ai com um clique sem querer,
// só gera depois de segurar (mouse, toque, Enter ou Espaço) até a barra encher. Soltar antes cancela.
const RD_HOLD_MS=1200, rdHold={t0:0,timer:0,hint:0};
function rdAllCard(n){
  const on=rdHold.t0>0, el=on?Math.min(RD_HOLD_MS,Date.now()-rdHold.t0):0;
  const s=on?t('Segurando…'):rdHold.hint>Date.now()?t('Segure até completar'):t('Segure para confirmar');
  return `<button type="button" class="rdtab rdall${on?' holding':''}" style="--hold:${RD_HOLD_MS}ms;--hold-d:-${el}ms" aria-label="${t('Gerar relatório para {n} jogadores. Segure para confirmar.',{n})}"><span class="ic" aria-hidden="true">${RD_IC.spark}</span><b>${t('Gerar para todos')}</b><small>${t('{n} sem relatório',{n})}</small><span class="s" aria-live="polite">${s}</span><i class="fill" aria-hidden="true"></i></button>`;
}
function rdHoldStart(){
  if(rdHold.t0) return;
  rdHold.t0=Date.now(); rdHold.hint=0; renderReport();
  rdHold.timer=setTimeout(()=>{rdHold.t0=0;try{navigator.vibrate&&navigator.vibrate(30)}catch(e){}rdGen(null)},RD_HOLD_MS);
}
function rdHoldEnd(){
  if(!rdHold.t0) return;
  clearTimeout(rdHold.timer); rdHold.t0=0; rdHold.hint=Date.now()+2500; renderReport();
  setTimeout(()=>{if(rdHold.hint&&rdHold.hint<=Date.now()){rdHold.hint=0;renderReport()}},2600);
}
$('rdView').addEventListener('pointerdown',e=>{if(e.button>0||!e.target.closest('.rdall'))return;e.preventDefault();rdHoldStart()});
$('rdView').addEventListener('contextmenu',e=>{if(e.target.closest('.rdall'))e.preventDefault()});
$('rdView').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.closest('.rdall')){e.preventDefault();if(!e.repeat)rdHoldStart()}});
['pointerup','pointercancel','blur'].forEach(k=>window.addEventListener(k,rdHoldEnd));
window.addEventListener('keyup',e=>{if(e.key==='Enter'||e.key===' ')rdHoldEnd()});
document.addEventListener('pointerout',e=>{if(rdHold.t0&&e.target.closest&&e.target.closest('.rdall')&&!(e.relatedTarget&&e.relatedTarget.closest&&e.relatedTarget.closest('.rdall')))rdHoldEnd()});
$('rdView').addEventListener('keydown',e=>{
  const b=e.target.closest('.rdtab[role="tab"]'); if(!b||!/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End)$/.test(e.key)) return;
  const all=[...$('rdView').querySelectorAll('.rdtab[role="tab"]')], i=all.indexOf(b), n=all.length;
  const k={ArrowLeft:i-1,ArrowUp:i-1,ArrowRight:i+1,ArrowDown:i+1,Home:0,End:n-1}[e.key];
  e.preventDefault(); rdSelect(Number(all[(k+n)%n].dataset.rdSel),true);
});
$('rdView').addEventListener('click',e=>{const s=e.target.closest('[data-rd-sel]');if(s){rdSelect(Number(s.dataset.rdSel));return}const b=e.target.closest('[data-rd-retry]');if(b)rdRetry(b.dataset.rdRetry||null);const g=e.target.closest('[data-rd-gen]');if(g)rdGen(g.dataset.rdGen||null)});
