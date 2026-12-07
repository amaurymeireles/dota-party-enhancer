// features/draft.js — Assistente de Seleção (Draft Assistant) e plano de jogo.
// Conteúdo extraído de js/app.js (seções do Assistente de Seleção).
const DR_ROUNDS=[2,2,1];
const DR_KEY='dota-roles-draft', HS_KEY='dota-roles-hstats', LN_KEY='dota-roles-lanes', MU_KEY='dota-roles-mu';
const HS_TTL=24*3600e3, MU_TTL=7*864e5, PH_TTL=6*3600e3, RK_TTL=24*3600e3, DR_HOLD_MS=1200;
// side: lado do mapa do seu time nesta partida ('radiant' ou 'dire'); cada partida nova pergunta de novo.
const drNew=k=>({v:2,side:null,comp:k?.comp||{1:null,2:null,3:null,4:null,5:null},src:k?.src||'hand',seq:[],bans:[],arm:null,banArm:false});
let dr=load(DR_KEY,null);
if(!dr||!dr.comp||!Array.isArray(dr.seq)) dr=drNew();
if(dr.v!==2) dr=drNew(dr); // seleção salva no formato antigo (com Captains Mode): recomeça, mantendo a composição
dr.bans=[]; dr.banArm=false; // a marcação de heróis banidos saiu na v2.39.3
const drSave=()=>save(DR_KEY,dr);
const drTaken=()=>new Set([...dr.seq.map(x=>x.h),...dr.bans.map(x=>x.h)]);
const drOurs=()=>dr.seq.filter(x=>x.s==='us');
const drTheirs=()=>dr.seq.filter(x=>x.s==='them');
const drOpenPos=()=>{const o=drOurs();return [1,2,3,4,5].filter(p=>!o.some(x=>x.pos===p))};
// "Outro": alguém de fora do grupo que completa o time de 5 (sem dados de jogador).
const DR_OTHER='~outro';
// Cada posição guarda a conta Steam escolhida: "idDoJogador#índiceDaConta" (seleções antigas, só com o id, usam a conta ativa do jogador).
const drSel=pos=>{const v=dr.comp[pos];if(!v||v===DR_OTHER)return null;const [id,k]=String(v).split('#');const p=state.players.find(x=>x.id===id);if(!p)return null;
  const i=k!=null&&p.accounts[+k]?+k:accIdx(p);return {p,a:p.accounts[i],k:`${p.id}#${i}`}};
const drPl=pos=>drSel(pos)?.p||null;
const drAccId=pos=>{const a=drSel(pos)?.a;return a&&a.accountId!=null?a.accountId:null};
// Rótulo da conta, nunca o nome do jogador: apelido na Steam; sem ele, o nome do link (/id/...) ou o Friend ID.
const drAccLabel=(p,a,i)=>a?.persona||(a?.url||'').match(/\/id\/([^/?#]+)/)?.[1]||(a?.accountId!=null?`ID ${a.accountId}`:t('Conta {n}',{n:i+1}));
const DR_SIDE={radiant:'Radiant',dire:'Dire'};
// Radiant: safe lane embaixo (bot) e offlane em cima (top); Dire: o contrário.
const drLaneTB=lane=>dr.side?(lane==='safe')===(dr.side==='radiant')?'bot':'top':'';
const drPlName=pos=>{if(dr.comp[pos]===DR_OTHER)return t('Outro');const x=drSel(pos);return x?drAccLabel(x.p,x.a,+x.k.split('#')[1]):''};
// Etapa atual do fluxo: lado do mapa (Radiant ou Dire) → jogadores → (nossos picks do round → picks do inimigo no round) × 3 → fim.
function drPhase(){if(!dr.side)return 'side';if(drEdit||[1,2,3,4,5].some(p=>!dr.comp[p]))return 'players';if(drRound()<0)return 'done';return drSide()==='them'?'them':'us'}
let drStep=null, drScr=null, drEdit=false, drMore=false, drPend=false, drSwap=null; // drEdit: revendo os jogadores; drMore: lista completa aberta na vez do seu time // etapa da última tela desenhada: ao mudar, a seção da nova etapa vai para o topo
const drCum=r=>DR_ROUNDS.slice(0,r+1).reduce((a,b)=>a+b,0);
// Round atual (0, 1 ou 2): o primeiro em que algum time ainda não completou os picks; -1 = seleção concluída.
function drRound(){const u=drOurs().length,t=drTheirs().length;for(let r=0;r<DR_ROUNDS.length;r++)if(u<drCum(r)||t<drCum(r))return r;return -1}
// Picks que cada time ainda tem no round atual.
const drLeft=side=>{const r=drRound();return r<0?0:Math.max(0,drCum(r)-(side==='us'?drOurs():drTheirs()).length)};
const drLeftInRound=()=>drLeft('us');
const drEnemyPicksLeft=()=>5-drTheirs().length;
// Para quem vai o próximo herói: o fluxo é fixo, primeiro os picks do seu time no round e depois os do inimigo.
const drSide=()=>drLeft('us')?'us':drLeft('them')?'them':null;

// ---------- dados (OpenDota) ----------
// heroStats: vitórias por faixa de rank; scenarios/laneRoles: em que lane cada herói é jogado; heroes/{id}/matchups: confrontos;
// players/{id}/heroes: heróis de cada jogador. Tudo fica em cache no navegador para respeitar o limite gratuito.
const DRD={hs:null,lanes:null,fit:null,avg:null,mu:{},ph:{},rk:{},err:null,base:null};
async function drLoadBase(){
  if(DRD.hs||DRD.base) return DRD.base;
  DRD.err=null;
  DRD.base=(async()=>{
    let hs=load(HS_KEY,null);
    if(!hs||!hs.h||Date.now()-hs.at>HS_TTL){
      try{
        const list=await api('/heroStats'), h={};
        for(const x of list||[]){if(!x||!x.id)continue;
          h[x.id]={s:String(x.name||'').replace('npc_dota_hero_',''),n:x.localized_name||'',r:x.roles||[],a:x.primary_attr||'',t:x.attack_type||'',
            b:[1,2,3,4,5,6,7,8].map(k=>[x[k+'_pick']||0,x[k+'_win']||0]),pp:x.pub_pick||0,pw:x.pub_win||0}}
        if(!Object.keys(h).length) throw new Error(t('O OpenDota não devolveu a lista de heróis.'));
        hs={at:Date.now(),h}; save(HS_KEY,hs);
      }catch(e){if(!hs||!hs.h) throw e} // cache vencido continua valendo se o OpenDota falhar
    }
    let ln=load(LN_KEY,null);
    if(!ln||!ln.l||Date.now()-ln.at>MU_TTL){
      try{
        const l={};
        for(const lr of [1,2,3,4]){const a=await api('/scenarios/laneRoles',{lane_role:lr});for(const r of a||[])(l[r.hero_id]=l[r.hero_id]||[0,0,0,0])[lr-1]+=Number(r.games)||0}
        ln={at:Date.now(),l}; save(LN_KEY,ln);
      }catch(e){if(!ln||!ln.l) ln={at:0,l:{}}} // sem lanes, a posição vem só dos papéis do herói
    }
    DRD.lanes=ln.l; DRD.hs=hs.h; drFitCalc();
  })().catch(e=>{DRD.err=e.message||t('Falha de rede')}).finally(()=>{DRD.base=null;renderDraft()});
  return DRD.base;
}
// Ajuste manual: heróis que o OpenDota não marca como Support, mas que no pub são quase sempre Suporte 4/5 (0 = suporte, 1 = core).
const DR_CORE={9:.4,14:.4,33:.4,45:.4,51:.4,62:.2,65:.45,71:.3,88:.15,96:.7,97:.5,98:.75,100:.2,103:.2,105:.2,107:.25,128:.3,137:.7};
// Encaixe 0–1 de cada herói em cada posição: lanes mais jogadas (OpenDota) × quanto o herói é core ou suporte (papéis),
// misturado com as posições em que o próprio grupo joga o herói, quando há partidas suficientes.
// Posição provável de cada herói do inimigo: a combinação de posições, sem repetir, com o maior encaixe somado
// (lanes em que o herói é jogado hoje no OpenDota × papéis core/suporte). Até 5 heróis: no máximo 120 combinações.
// best.sure[k]: a posição do herói k é confiável? Não é quando outra distribuição, com ele em outra posição, fica quase tão boa
// (ex.: dois ou mais heróis que só jogam de carry). Nesse caso a tela mostra "?" no lugar do número.
const DR_SURE=.35;
function drEnemyPos(hs){
  const F=DRD.fitPub; if(!F||!hs.length) return null;
  let best=null, bs=-Infinity; const all=[];
  const go=(i,used,acc,sc)=>{
    if(i===hs.length){all.push([acc.slice(),sc]);if(sc>bs){bs=sc;best=acc.slice()}return}
    for(const p of [1,2,3,4,5]) if(!used.has(p)){used.add(p);acc.push(p);go(i+1,used,acc,sc+Math.log((F[hs[i]]?.[p]??.2)+.05));acc.pop();used.delete(p)}
  };
  go(0,new Set(),[],0);
  best.sure=hs.map((_,k)=>{let alt=-Infinity;for(const [pm,sc] of all)if(pm[k]!==best[k]&&sc>alt)alt=sc;return bs-alt>=DR_SURE});
  return best;
}
function drFitCalc(){
  const fit={}, grp={}, pub={};
  for(const d of Object.values(data)) for(const r of d?.an?.recs||[]) if(r.pos){(grp[r.hero]=grp[r.hero]||{1:0,2:0,3:0,4:0,5:0,n:0})[r.pos]++;grp[r.hero].n++}
  let sp=Array(8).fill(0), sw=Array(8).fill(0), pp=0, pw=0;
  for(const [id,h] of Object.entries(DRD.hs)){
    h.b.forEach(([p,w],k)=>{sp[k]+=p;sw[k]+=w}); pp+=h.pp; pw+=h.pw;
    const L=DRD.lanes[id]||[0,0,0,0], tot=L[0]+L[1]+L[2]+L[3], ci=h.r.indexOf('Carry'), si=h.r.indexOf('Support');
    const core=DR_CORE[id]??(ci>=0&&si<0?1:si>=0&&ci<0?0:ci>=0?(ci<si?.7:.3):.6);
    const [l1,l2,l3]=tot>=30?[(L[0]+L[3]*.5)/tot,L[1]/tot,(L[2]+L[3]*.5)/tot]:[.4,.2,.4];
    const f={1:l1*core,2:l2*core,3:l3*core,4:l3*(1-core)+l2*(1-core)*.5,5:l1*(1-core)};
    const mx=Math.max(...Object.values(f))||1, o={};
    pub[id]=Object.fromEntries([1,2,3,4,5].map(p=>[p,f[p]/mx])); // só dados públicos: usado para estimar as posições do inimigo
    for(const p of [1,2,3,4,5]){o[p]=f[p]/mx;const g=grp[id];if(g&&g.n>=5)o[p]=.5*o[p]+.5*g[p]/Math.max(...[1,2,3,4,5].map(q=>g[q]))}
    fit[id]=o;
  }
  DRD.fit=fit; DRD.fitPub=pub; DRD.avg=sp.map((p,k)=>p?sw[k]/p:.5); DRD.avgPub=pp?pw/pp:.5;
}
// Carrega em segundo plano o que a recomendação precisa: confrontos dos heróis escolhidos, heróis e rank de cada jogador.
function drCached(store,key,ttl,fetcher,id){
  const cur=store[id]; if(cur&&(cur.st==='load'||cur.st==='ok'||cur.st==='err')) return;
  const c=load(key,null); if(c&&Date.now()-c.at<ttl){store[id]={st:'ok',v:c.v};return}
  store[id]={st:'load'};
  fetcher().then(v=>{store[id]={st:'ok',v};cacheSave(key,{at:Date.now(),v})})
    .catch(e=>{store[id]=c?{st:'ok',v:c.v}:{st:'err',msg:e.message||t('Falha de rede')}}).finally(renderDraft);
}
function drFetchNeeded(){
  for(const x of dr.seq.filter(x=>x.k==='p')) drCached(DRD.mu,`${MU_KEY}:${x.h}`,MU_TTL,async()=>{
    const m={}; let g=0,w=0; for(const y of await api(`/heroes/${x.h}/matchups`)||[]){m[y.hero_id]=[y.games_played,y.wins];g+=y.games_played;w+=y.wins}
    return {m,base:g?w/g:.5}},x.h);
  for(const pos of [1,2,3,4,5]){
    const p=drPl(pos), acc=drAccId(pos); if(acc==null) continue;
    const rk=data[p.id]?.accId===acc?data[p.id].raw?.rank_tier:load(cacheKey('opendota',acc),null)?.rank_tier;
    if(rk!=null&&!DRD.rk[acc]) DRD.rk[acc]={st:'ok',v:rk};
    drCached(DRD.rk,`${CACHE}rk:${acc}`,RK_TTL,async()=>(await api(`/players/${acc}`)).rank_tier??0,acc);
    drCached(DRD.ph,`${CACHE}ph:${acc}:${state.settings.ranked?'r':'a'}`,PH_TTL,async()=>{
      const prm={}; if(state.settings.ranked) prm.lobby_type=7; const m={};
      for(const y of await api(`/players/${acc}/heroes`,prm)||[]) if(y.games) m[y.hero_id]=[y.games,y.win];
      return m},acc);
  }
}
// Faixa de rank do time (mediana das medalhas conhecidas; 0 = sem rank conhecido, usa todas as faixas).
function drBracket(){
  const v=[1,2,3,4,5].map(drAccId).filter(a=>a!=null).map(a=>DRD.rk[a]).filter(x=>x&&x.st==='ok'&&x.v).map(x=>Math.min(8,Math.floor(x.v/10))).sort((a,b)=>a-b);
  return v.length?v[Math.floor((v.length-1)/2)]:0;
}

// ---------- pontuação ----------
// Tudo em pontos percentuais de chance de vitória (estimados), para os componentes poderem ser somados:
// meta da faixa de rank + vantagem contra os heróis inimigos + equilíbrio do time + conforto do jogador + encaixe na posição.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const DR_NEED=[['Disabler',2],['Initiator',1],['Durable',1],['Nuker',1],['Pusher',1]];
function drMeta(h,b){
  const x=DRD.hs[h]; let p=x.pp,w=x.pw,avg=DRD.avgPub;
  if(b&&x.b[b-1][0]>=300){[p,w]=x.b[b-1];avg=DRD.avg[b-1]}
  if(!p) return 0;
  return clamp(((w+200*avg)/(p+200)-avg)*100,-6,6);
}
// Confronto: de quanto o herói inimigo e vence o candidato h, comparado ao quanto e vence em geral (com encolhimento).
function drVs(e,h){
  const mu=DRD.mu[e]; if(!mu||mu.st!=='ok') return null;
  const x=mu.v.m[h]; if(!x||!x[0]) return 0;
  const base=mu.v.base, ew=(x[1]+40*base)/(x[0]+40);
  return clamp((base-ew)*100,-5,5); // positivo = h leva vantagem contra e
}
function drBalance(h,allies){
  if(allies.length<2) return {v:0,fills:[]};
  const cnt={}; allies.forEach(a=>(DRD.hs[a]?.r||[]).forEach(r=>cnt[r]=(cnt[r]||0)+1));
  const me=DRD.hs[h], fills=[]; let v=0;
  for(const [r,n] of DR_NEED) if((cnt[r]||0)<n&&me.r.includes(r)){v+=.8;fills.push(r)}
  const melee=allies.filter(a=>DRD.hs[a]?.t==='Melee').length;
  if(allies.length>=3){if(melee>=3&&me.t==='Ranged')v+=.4;if(allies.length-melee>=3&&me.t==='Melee')v+=.4}
  return {v:Math.min(v,2.4)*Math.min(1,allies.length/3),fills};
}
function drComfort(h,pos,p){
  const acc=drAccId(pos); if(acc==null||!p) return null;
  const ph=DRD.ph[acc], [g,w]=ph&&ph.st==='ok'&&ph.v[h]?ph.v[h]:[0,0];
  let gp=0,wp=0; const an=data[p.id]?.accId===acc?data[p.id].an:null;
  if(an) for(const r of an.recs) if(r.hero==h&&r.pos===pos){gp++;wp+=r.win}
  let v=3*Math.min(1,Math.log(1+g)/Math.log(31))+clamp(((w+10*.5)/(g+10)-.5)*50,-4,4);
  if(!g&&pos<=3) v-=1.5;
  if(gp>=3) v+=clamp(((wp+5*.5)/(gp+5)-.5)*30,-2,2);
  return {v,g,w,gp,wp};
}
function drScore(h,pos,ctx){
  const f=DRD.fit[h]?.[pos]??0, p=drPl(pos), cf=drComfort(h,pos,p);
  const per=ctx.enemies.map(e=>[e,drVs(e,h)]).filter(x=>x[1]!=null);
  const ct=per.reduce((s,x)=>s+x[1],0)*.6, bal=drBalance(h,ctx.allies), meta=drMeta(h,ctx.b), fitP=-(1-f)*6;
  return {h,pos,f,meta,ct,per,bal,cf,fitP,total:meta+ct+bal.v+(cf?cf.v:0)+fitP};
}
// Candidatos de uma posição: heróis livres que encaixam nela (ou que o jogador já joga bastante ali).
function drCands(pos,ctx,taken){
  const p=drPl(pos), out=[];
  for(const id of Object.keys(DRD.hs)){
    const h=+id; if(taken.has(h)) continue;
    const f=DRD.fit[h]?.[pos]??0;
    if(f<.45){const c=drComfort(h,pos,p);if(!c||c.gp<3)continue}
    out.push(drScore(h,pos,ctx));
  }
  return out.sort((a,b)=>b.total-a.total);
}
// Melhor jogada agora: as melhores escolhas em posições diferentes para os picks que restam no round.
// Enquanto o inimigo ainda tem picks, Mid e Offlane ficam um pouco para depois, para responder ao que ele escolher.
function drNowPicks(rows,n,enemyLeft){
  const pool=rows.flatMap(r=>r.list.slice(0,6).map(x=>({...x,adj:x.total-(enemyLeft&&(x.pos===2||x.pos===3)?.8:0)}))).sort((a,b)=>b.adj-a.adj);
  const out=[], usedP=new Set(), usedH=new Set();
  for(const x of pool){if(out.length>=n)break;if(usedP.has(x.pos)||usedH.has(x.h))continue;out.push(x);usedP.add(x.pos);usedH.add(x.h)}
  return out;
}
function drBestPos(h,open){
  if(!DRD.fit) return open[0];
  const ctx=drCtx(); let best=open[0],bv=-1e9;
  for(const p of open){const s=drScore(h,p,ctx);if(s.total>bv){bv=s.total;best=p}}
  return best;
}
const drCtx=()=>({enemies:drTheirs().map(x=>x.h),allies:drOurs().map(x=>x.h),b:drBracket()});

// ---------- ações ----------
function drAdd(h,pos,side){
  h=Number(h); if(!h||drTaken().has(h)) return;
  side=side||drSide(); if(!side||!drLeft(side)) return;
  const e={h,k:'p',s:side};
  if(side==='us'){const open=drOpenPos();e.pos=open.includes(pos)?pos:open.includes(dr.arm)?dr.arm:drBestPos(h,open);dr.arm=null}
  dr.seq.push(e); drSave(); drFetchNeeded();
  const q=$('drQ'); if(q&&q.value){q.value='';drFilter()}
  renderDraft();
}
function drUndo(){if(!dr.seq.length)return;dr.seq.pop();dr.arm=null;drSave();renderDraft()}
function drReset(){dr=drNew(dr);drSave();renderDraft()}
// Chamado pelo botão "Escolher composição" do Assistente de Funções: leva a composição e começa uma seleção nova.
function drFromRoles(){
  if(!last) return;
  const best=last.sol[last.pick||0], comp={1:null,2:null,3:null,4:null,5:null};
  best.a.forEach((r,i)=>{const p=last.ps[i];comp[r]=`${p.id}#${accIdx(p)}`});
  for(const k of [1,2,3,4,5]) if(!comp[k]) comp[k]=DR_OTHER;
  dr={...drNew(dr),comp,src:'roles'}; drSave();
  location.hash='#draft';
}

// ---------- tela ----------
const drRM=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function vt(fn,el){
  if(drRM()){fn();return}
  if(document.startViewTransition){const tr=document.startViewTransition(fn);[tr.ready,tr.finished,tr.updateCallbackDone].forEach(p=>p.catch(()=>{}));return}
  fn(); const e=typeof el==='function'?el():el; if(e){e.classList.remove('vin');void e.offsetWidth;e.classList.add('vin')}
}
const drHeroName=h=>DRD.hs?.[h]?.n||HEROES.names?.[h]?.[1]||'#'+h;
const drHeroSlug=h=>DRD.hs?.[h]?.s||HEROES.names?.[h]?.[0]||'';
const drImg=(h,cls='')=>`<img${cls?` class="${cls}"`:''} src="${heroIcon(drHeroSlug(h))}" alt="" loading="lazy">`;
const drNum=v=>(v>=0?'+':'−')+Math.abs(v).toLocaleString(LOC(),{minimumFractionDigits:1,maximumFractionDigits:1});
const DR_IC={
  ban:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/></svg>',
  users:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-2.5-5.1"/></svg>',
  undo:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  reset:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v5h5"/></svg>'
};
const DR_ATTR=[['str','Força'],['agi','Agilidade'],['int','Inteligência'],['all','Universal']];
function drCard(x,now,pick){
  const tags=[], cls=(v,k=.4)=>v>=k?'up':v<=-k?'dn':'';
  // dois selos no máximo (o que não couber some inteiro): conforto do jogador e, depois, counter ou meta
  if(x.cf) tags.push(`<span class="${x.cf.g>=10&&x.cf.w/x.cf.g>=.5?'up':!x.cf.g&&x.pos<=3?'dn':''}">${x.cf.g?tn(x.cf.g,'{n} jogo','{n} jogos'):t('nunca jogou')}</span>`);
  if(x.per&&x.per.length) tags.push(`<span class="${cls(x.ct)}">${t('Counter {v}',{v:drNum(x.ct)})}</span>`);
  tags.push(`<span class="${cls(x.meta)}">${t('Meta {v}',{v:drNum(x.meta)})}</span>`);
  if(x.bal&&x.bal.fills.length) tags.push(`<span class="up">${esc(x.bal.fills[0])}</span>`);
  const tip=[t('{h}: {v} pontos estimados de chance de vitória',{h:drHeroName(x.h),v:drNum(x.total)}),
    t('Meta na faixa de rank: {v}',{v:drNum(x.meta)}),
    ...(x.per||[]).map(([e,v])=>t('Contra {h}: {v}',{h:drHeroName(e),v:drNum(v)})),
    x.bal?t('Equilíbrio do time: {v}',{v:drNum(x.bal.v)})+(x.bal.fills.length?` (${x.bal.fills.join(', ')})`:''):'',
    x.cf?t('Conforto do jogador: {v} ({g} jogos, {w}% de vitórias; {gp} recentes na posição)',{v:drNum(x.cf.v),g:x.cf.g,w:x.cf.g?Math.round(x.cf.w/x.cf.g*100):0,gp:x.cf.gp}):'',
    x.fitP!=null?t('Encaixe na posição: {p}% ({v})',{p:Math.round(x.f*100),v:drNum(x.fitP)}):''].filter(Boolean).join('\n');
  const attr=pick?`data-dr-rec="${x.h}" data-pos="${x.pos||''}"`:'aria-disabled="true"';
  return `<button type="button" class="drc${now?' now':''}" ${attr} title="${esc(tip)}" aria-label="${esc(tip.replace(/\n/g,'. '))}">${now?`<span class="nw">${t('Agora')}</span>`:''}${drImg(x.h)}<span class="hn">${esc(drHeroName(x.h))}</span><span class="sc${x.total<0?' neg':''}">${drNum(x.total)}</span><span class="tg">${tags.join('')}</span></button>`;
}
function drRecHtml(){
  if(DRD.err&&!DRD.hs) return `<section class="drrec"><h2>${t('Melhores picks')}</h2><p class="drmsg err">${t('Não foi possível carregar os dados dos heróis no OpenDota: {e}. Tente de novo em alguns minutos.',{e:esc(DRD.err)})}</p><button type="button" class="btn sm" data-dr-retry>${t('Tentar de novo')}</button></section>`;
  const open=drOpenPos(), skRows=n=>Array.from({length:n},()=>`<div class="drrow"><div class="who">${SK('30px',30,8)}${SK('60%',14)}</div><div class="drcs">${Array.from({length:4},()=>SK('100%',76,11,1)).join('')}</div></div>`).join('');
  // espera o que falta: dados base, confrontos dos heróis escolhidos e dados dos jogadores
  const picked=dr.seq.filter(x=>x.k==='p').map(x=>x.h);
  const accs=[1,2,3,4,5].map(drAccId).filter(a=>a!=null);
  const loading=!DRD.hs||picked.some(h=>!DRD.mu[h]||DRD.mu[h].st==='load')||accs.some(a=>!DRD.ph[a]||DRD.ph[a].st==='load'||!DRD.rk[a]||DRD.rk[a].st==='load');
  const foc=drPhase()==='us', pill=foc?`<span class="drpill" data-s="us">${t('Sua vez')}</span>`:'';
  const head=(h,sub)=>`<h2 tabindex="-1">${pill}${h}${sub?` <small>${sub}</small>`:''}</h2>`;
  if(!open.length) return '';
  if(loading) return `<section class="drrec${foc?' drfoc':''}" aria-busy="true">${head(t('Melhores picks'))}<div class="drnow" aria-hidden="true">${SK('180px',22)}${SK('100%',76,11,1)}</div><div class="drrows">${skRows(open.length)}</div></section>`;
  const ctx=drCtx(), taken=drTaken(), b=ctx.b;
  const fails=[...picked.filter(h=>DRD.mu[h]?.st==='err').map(h=>drHeroName(h)),...[1,2,3,4,5].filter(p=>drAccId(p)!=null&&DRD.ph[drAccId(p)]?.st==='err').map(drPlName)];
  const rows=open.map(pos=>({pos,list:drCands(pos,ctx,taken)}));
  const ourTurn=drLeft('us')>0;
  const nowP=ourTurn?drNowPicks(rows,Math.min(drLeftInRound(),open.length),drEnemyPicksLeft()>0):[];
  const nowKey=new Set(nowP.map(x=>x.h+':'+x.pos));
  let top='';
  if(ourTurn&&nowP.length)
    top=`<div class="drnow"><b>${nowP.length>1?t('Peguem agora ({n} picks)',{n:nowP.length}):t('Peguem agora')}</b>${nowP.map(x=>drCard(x,true,true)).join('')}<p class="why">${drEnemyPicksLeft()>0?t('Mid e Offlane costumam ficar para os últimos rounds, quando já dá para ver mais heróis do inimigo.'):t('O inimigo já fechou os picks: escolham o que mais vence contra os 5 heróis dele.')}</p></div>`;
  const bName=b?MEDALS[b]:t('todas as faixas');
  const sub=ourTurn?'':t('prévia para o próximo round');
  return `<section class="drrec${foc?' drfoc':''}">${head(t('Melhores picks por posição'),sub)}${top}<div class="drrows">${rows.map(({pos,list})=>{
    const p=drPl(pos);
    return `<div class="drrow"><div class="who"><span class="dpc" style="--c:var(--p${pos})">${pos}</span><span><b>${esc(POS[pos])}</b><small>${esc(drPlName(pos))}</small></span></div><div class="drcs">${list.slice(0,4).map(x=>drCard(x,nowKey.has(x.h+':'+pos),ourTurn)).join('')||`<p class="drmsg">${t('Nenhum herói livre encaixa nesta posição.')}</p>`}</div></div>`}).join('')}</div>
    <p class="drnote">${t('Pontos estimados de chance de vitória, somando: meta na faixa {b} (OpenDota), confrontos contra os heróis inimigos, equilíbrio do time, heróis que cada jogador mais joga e vence, e encaixe na posição. Passe o mouse ou segure um card para ver a conta.',{b:esc(bName)})}</p>
    ${fails.length?`<p class="drmsg err">${t('Sem dados do OpenDota para: {l}. Esses itens ficam de fora da conta.',{l:esc(fails.join(', '))})}</p>`:''}</section>`;
}
// ---------- sinergia, counter e chance de vitória da seleção concluída ----------
// O Worker coleta partidas ranqueadas All Pick do OpenDota a cada minuto e devolve, para os 10 heróis, as partidas e vitórias
// de cada herói, de cada par do mesmo time e de cada confronto, com cada herói do lado em que está nesta seleção (rota /duos).
// Sinergia e counter em pontos percentuais de vitória acima do esperado pelas taxas de cada herói naquele lado.
// Enquanto o Worker tem poucas partidas (ou é a versão anterior), o counter usa os confrontos gerais (sem lado) e a sinergia avisa.
const DRX={}, DRX_TTL=3600e3, DRX_MIN=2000;
let drFoc=null, drRT=null, drWinPrev=null;
function drRxKey(){
  if(drRound()>=0||!dr.side) return null;
  return `${dr.side[0]}|${drOurs().map(x=>+x.h).join('.')}|${drTheirs().map(x=>+x.h).join('.')}`;
}
function drRxFetch(){
  const k=drRxKey(); if(!k) return;
  const [sd,us,them]=k.split('|');
  drCached(DRX,`${CACHE}rx2:${k}`,DRX_TTL,async()=>{
    let r,j;
    try{r=await fetch(`${WORKER}/duos?side=${sd}&us=${us}&them=${them}`,{cache:'no-store'});j=await r.json().catch(()=>({}))}
    catch(e){throw new Error(t('O Worker não respondeu.'))}
    if('steamid' in j||r.status===404) return {old:true}; // Worker anterior: a rota cai no perfil da Steam
    if(!r.ok) throw new Error(tw(j.error)||t('Worker respondeu {s}',{s:r.status}));
    return j},k);
}
// Valores do ponto de vista de cada herói: sinergia com um aliado e vantagem contra um inimigo; chance de vitória do seu time.
function drRates(){
  const k=drRxKey(); if(!k) return null;
  const x=DRX[k], raw=x&&x.st==='ok'?x.v:null, v=raw&&!raw.old&&raw.n>=DRX_MIN?raw:null;
  const ours=drOurs().map(e=>+e.h), theirs=drTheirs().map(e=>+e.h), isUs=h=>ours.includes(h);
  const wr=(gw,n,base)=>gw&&gw[0]?(gw[1]+n*base)/(gw[0]+n):base;
  const base=h=>wr(v.b[h],100,.5);
  const syn=(a,b)=>{if(!v)return null;const gw=v.p[Math.min(a,b)+'.'+Math.max(a,b)];if(!gw)return null;const ex=base(a)+base(b)-.5;return clamp((wr(gw,150,ex)-ex)*100,-10,10)};
  const vsUs=(o,e)=>{ // vantagem do nosso herói o contra o herói e do inimigo
    if(v){const gw=v.c[o+'.'+e];if(!gw)return null;const ex=base(o)-base(e)+.5;return clamp((wr(gw,150,ex)-ex)*100,-10,10)}
    const a=drVs(e,o), b=drVs(o,e), l=[a,b==null?null:-b].filter(z=>z!=null); return l.length?l.reduce((s,z)=>s+z,0)/l.length:null};
  const ctr=(h,e)=>{const c=isUs(h)?vsUs(h,e):vsUs(e,h);return c==null?null:isUs(h)?c:-c};
  const avg=l=>{l=l.filter(z=>z!=null);return l.length?l.reduce((s,z)=>s+z,0)/l.length:null};
  const avgs={};
  for(const h of [...ours,...theirs]){const al=(isUs(h)?ours:theirs).filter(y=>y!==h), en=isUs(h)?theirs:ours;
    avgs[h]={s:avg(al.map(a=>syn(h,a))),c:avg(en.map(e=>ctr(h,e)))}}
  // Chance de vitória (estimativa): força de cada herói (no lado dele, ou geral na faixa de rank) + sinergia dos pares + confrontos.
  let win=null;
  if(raw||x?.st==='err'){
    const b=drBracket(), heroDev=h=>v?(base(h)-.5)*100:(DRD.hs?.[h]?drMeta(h,b):0);
    const pairSum=l=>{let s=0;for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)s+=syn(l[i],l[j])||0;return s};
    let ct=0; for(const o of ours) for(const e of theirs) ct+=vsUs(o,e)||0;
    const pp=ours.reduce((s,h)=>s+heroDev(h),0)-theirs.reduce((s,h)=>s+heroDev(h),0)+(pairSum(ours)-pairSum(theirs))*.35+ct*.3;
    win=clamp(50+pp*.6,15,85);
  }
  return {st:x?x.st:'load',old:!!raw?.old,n:raw?.n??0,side:!!v,avgs,syn,ctr,isUs,win};
}
const DRX_IC={s:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  c:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6M16 16l4 4M19 21l2-2"/></svg>'};
// word: texto curto antes do número (no modo de foco), para não depender da cor
function drChip(kind,v,lab,word){
  if(v==null) return `<i class="rc na" title="${esc(lab)}: ${t('sem dados')}" aria-label="${esc(lab)}: ${t('sem dados')}">${DRX_IC[kind]}${word?`<span>${t('sem dados')}</span>`:'–'}</i>`;
  const n=drNum(v), cl=v>=.5?'up':v<=-.5?'dn':'';
  const w=word?`<span>${kind==='c'?(v>=.5?t('vantagem'):v<=-.5?t('desvantagem'):t('equilibrado')):(v>=.5?t('combina'):v<=-.5?t('não combina'):t('neutro'))}</span>`:'';
  return `<i class="rc ${cl}" title="${esc(lab)}: ${n} pp" aria-label="${esc(lab)}: ${n} ${t('pontos percentuais')}">${DRX_IC[kind]}${w}${n}</i>`;
}
// Chips do herói. Sem foco: as médias dele na partida. Com um herói em foco (mouse, toque ou teclado), cada outro card mostra o
// valor DO PONTO DE VISTA DO HERÓI EM FOCO: com um aliado, a sinergia; com um inimigo, a vantagem do herói em foco contra ele.
function drRtHtml(h,f){
  const R=drRT; if(!R) return '';
  if(R.st==='load') return `<span class="sk" style="width:84px;height:16px;border-radius:5px"></span>`;
  if(f==null||f===h){const a=R.avgs[h]||{};return (R.side?drChip('s',a.s,t('Sinergia média com os aliados')):'')+drChip('c',a.c,t('Vantagem média contra o time inimigo'))}
  const fn=drHeroName(f);
  if(R.isUs(h)===R.isUs(f)) return R.side?drChip('s',R.syn(f,h),t('Sinergia de {f} com {h}',{f:fn,h:drHeroName(h)}),1):'';
  return drChip('c',R.ctr(f,h),t('Vantagem de {f} contra {h}',{f:fn,h:drHeroName(h)}),1);
}
function drHeroCell(h,ph){
  if(ph!=='done') return `<span class="drh">${drImg(h)}<b>${esc(drHeroName(h))}</b></span>`;
  return `<span class="drh">${drImg(h)}<span class="drhn"><b>${esc(drHeroName(h))}</b><span class="drrt" data-rt="${h}">${drRtHtml(+h,null)}</span></span></span>`;
}
// Barra da chance de vitória, acima dos times.
function drWinHtml(){
  const R=drRT; if(!R) return '';
  const lab=`<span>${t('Chance de vitória pela composição')}<small>${t('estimativa')}</small></span>`;
  if(R.win==null) return `<div class="drwin" aria-busy="true">${lab}<span class="sk" style="width:100%;height:28px;border-radius:8px"></span></div>`;
  const u=Math.round(R.win), e=100-u, an=drWinPrev!==u; drWinPrev=u; // anima só quando o valor muda
  return `<div class="drwin" role="img" aria-label="${esc(t('Chance de vitória estimada: seu time {u}%, inimigo {e}%',{u,e}))}">${lab}<div class="wb${an?' an':''}" style="--u:${u}%"><b class="us">${t('Seu time')} ${u}%</b><b class="them">${e}% ${t('Inimigo')}</b></div></div>`;
}
// Legenda abaixo dos times: o que os números significam (muda com o herói em foco) e de onde vêm os dados.
function drRxNote(){
  const R=drRT; if(!R) return '';
  const f=drFoc, ic=k=>`<i class="li">${DRX_IC[k]}</i>`;
  const what=f!=null?(()=>{const fn=esc(drHeroName(f));return t('Do ponto de vista de {h}: nos inimigos, verde é vantagem de {h} contra aquele herói e vermelho é desvantagem; nos aliados, verde é que combinam bem.',{h:`<b>${fn}</b>`})})()
    :`${ic('s')} ${t('sinergia média com os aliados')} · ${ic('c')} ${t('vantagem média contra o time inimigo')}. ${t('Em pontos percentuais de vitória. Passe o mouse ou toque em um herói para ver como ele se sai contra cada inimigo e com cada aliado.')}`;
  let src='';
  if(R.st==='err') src=`<span class="err">${t('Não foi possível buscar as partidas no Worker. A vantagem usa os confrontos gerais, sem o lado, e a sinergia fica de fora.')}</span> <button type="button" class="btn sm" data-dr-rxretry>${t('Tentar de novo')}</button>`;
  else if(R.old) src=t('O Worker publicado ainda não coleta as partidas para a sinergia. Ele é atualizado sozinho quando esta versão entrar na main; até lá, a vantagem usa os confrontos gerais, sem o lado.');
  else if(R.st==='ok'&&!R.side) src=t('Coletando partidas para a sinergia: {n} de {m} necessárias. Até lá, a vantagem usa os confrontos gerais, sem o lado.',{n:nf(R.n),m:nf(DRX_MIN)});
  else if(R.side) src=t('{n} partidas ranqueadas All Pick dos últimos dias, com cada herói do lado em que está nesta partida (seu time de {s}).',{n:nf(R.n),s:DR_SIDE[dr.side]});
  return `<p class="drrtn" id="drRtn" aria-live="polite">${what}${src?` <span class="src">${src}</span>`:''}</p>`;
}
function drFocus(f){
  drFoc=f; const root=$('drRoot');
  root.querySelectorAll('.drs[data-h]').forEach(el=>{const h=+el.dataset.h;el.classList.toggle('foc',f!=null&&h===f);el.classList.toggle('rel',f!=null&&h!==f);
    const rt=el.querySelector('.drrt');if(rt)rt.innerHTML=drRtHtml(h,f)});
  const n=$('drRtn'); if(n) n.outerHTML=drRxNote();
}
$('drRoot').addEventListener('pointerover',e=>{if(e.pointerType!=='mouse')return;const c=e.target.closest('.drs[data-h]');if(c&&+c.dataset.h!==drFoc)drFocus(+c.dataset.h)});
$('drRoot').addEventListener('pointerout',e=>{if(e.pointerType!=='mouse'||drFoc==null)return;const c=e.target.closest('.drs[data-h]');if(c&&!c.contains(e.relatedTarget)&&!e.relatedTarget?.closest?.('.drs[data-h]'))drFocus(null)});
$('drRoot').addEventListener('focusin',e=>{const c=e.target.closest('.drs[data-h]');if(c)drFocus(+c.dataset.h)});
$('drRoot').addEventListener('focusout',e=>{if(e.target.closest('.drs[data-h]')&&!e.relatedTarget?.closest?.('.drs[data-h]'))drFocus(null)});
// toque: tocar no herói fixa o foco; tocar de novo (ou fora) solta
// (o foco do teclado chega antes do clique: vale o herói que estava em foco quando o dedo encostou)
let drPtr='mouse', drFocDown=null; $('drRoot').addEventListener('pointerdown',e=>{drPtr=e.pointerType||'mouse';drFocDown=drFoc});
$('drRoot').addEventListener('click',e=>{if(drPtr==='mouse')return;const c=e.target.closest('.drs[data-h]');if(!c){if(drFoc!=null&&!e.target.closest('button'))drFocus(null);return}const h=+c.dataset.h;drFocus(drFocDown===h?null:h)});

// ---------- plano de jogo (Claude, pelo Worker) ----------
// No fim da seleção: um plano geral do time e até 3 dicas por jogador, escritos pelo Claude com os créditos da organização
// do grupo na Anthropic. O plano fica guardado no Worker pela chave da seleção; abrir de novo não gasta nada.
// Só gera depois de segurar o botão, para ninguém gastar créditos sem querer.
const DRP_IC={spark:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" opacity=".7"/></svg>'};
let drp={key:null,st:null,plan:null,err:'',configured:null,left:null,max:null,gen:0};
// Pedido da seleção atual: seu time na ordem das posições, inimigo na posição estimada; null enquanto faltam dados das contas.
function drPlanReq(){
  if(drRound()>=0||!DRD.hs) return null;
  const ours=drOurs(), theirs=drTheirs(), ePos=drEnemyPos(theirs.map(x=>x.h));
  const them=ePos?[1,2,3,4,5].map(p=>theirs[ePos.indexOf(p)]):theirs.slice(0,5);
  if(them.some(x=>!x)) return null;
  const us=[];
  for(const pos of [1,2,3,4,5]){
    const e=ours.find(x=>x.pos===pos); if(!e) return null;
    const acc=drAccId(pos);
    if(acc!=null&&(!DRD.ph[acc]||!DRD.rk[acc])){drFetchNeeded();return null} // contas que chegaram depois de abrir a tela
    if(acc!=null&&(DRD.ph[acc].st==='load'||DRD.rk[acc].st==='load')) return null;
    const g=acc!=null&&DRD.ph[acc].st==='ok'?DRD.ph[acc].v[e.h]:null;
    us.push({hero:+e.h,acc:acc!=null?+acc:0,games:g?g[0]:0,wins:g?g[1]:0,rank:acc!=null&&DRD.rk[acc].st==='ok'?DRD.rk[acc].v||0:0});
  }
  const lang=LANG==='en'?'en':'pt', bracket=drBracket(), side=dr.side||'';
  const legacy=`${lang}|${us.map(x=>x.hero).join('.')}|${them.map(x=>+x.h).join('.')}|${us.map(x=>x.acc).join('.')}|${bracket}`;
  // o lado entra na chave: a mesma seleção do outro lado do mapa tem outro plano (lanes top/bot trocadas)
  const sureOf=x=>!ePos||ePos.sure[theirs.indexOf(x)];
  return {lang,bracket,side,us,them:them.map(x=>sureOf(x)?{hero:+x.h}:{hero:+x.h,sure:false}),key:side?`${legacy}|${side[0]}`:legacy,legacy};
}
async function drPlanCall(body,key){
  const t0=performance.now(); let r,j;
  try{r=await fetch(WORKER+'/plan'+(body?'':'?k='+encodeURIComponent(key)),body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});j=await r.json().catch(()=>({}))}
  catch(e){svcMark('worker','down',0,'sem resposta');throw new Error(t('O Worker não respondeu.'))}
  finally{callDone(performance.now()-t0)}
  if('steamid' in j){const e=new Error('old');e.old=true;throw e} // Worker anterior: a rota cai no perfil da Steam
  svcMark('worker',r.status!==500?'ok':'err',performance.now()-t0,r.ok?'':j.error||`respondeu ${r.status}`);
  if(!r.ok){const e=new Error(tw(j.error)||t('Worker respondeu {s}',{s:r.status}));e.unconf=j.status==='unconfigured';throw e}
  return j;
}
function drPlanSet(j){drp.configured=j.configured??drp.configured;if(j.status==='ready'){drp.st='ready';drp.plan=j.plan}else{drp.st='none';drp.left=j.left??null;drp.max=j.max??null}}
function drPlanLoad(req){
  const g=++drp.gen; drp={...drp,key:req.key,st:'load',plan:null,err:'',gen:g};
  // Worker anterior não aceita a chave com o lado (responde 400): consulta pela chave antiga
  drPlanCall(null,req.key).catch(e=>{if(req.key!==req.legacy&&/inválida|invalid/i.test(e.message))return drPlanCall(null,req.legacy);throw e})
    .then(j=>{if(drp.gen===g)drPlanSet(j)})
    .catch(e=>{if(drp.gen!==g)return;if(e.old)drp.st='old';else{drp.st='err';drp.err=e.message}})
    .finally(()=>{if(drp.gen===g)renderDraft()});
}
function drPlanGen(){
  const req=drPlanReq(); if(!req||drp.st==='gen') return;
  const g=++drp.gen; drp={...drp,key:req.key,st:'gen',err:'',gen:g,anim:true}; renderDraft();
  const {key,legacy,...body}=req;
  drPlanCall(body).then(j=>{if(drp.gen===g){drPlanSet(j);if(drp.st==='ready')drp.anim=true}})
    .catch(e=>{if(drp.gen!==g)return;if(e.old)drp.st='old';else{drp.st='none';drp.err=e.message;if(e.unconf)drp.configured=false}})
    .finally(()=>{if(drp.gen===g)renderDraft()});
}
function drPlanHtml(){
  const req=drPlanReq(), an=drp.anim&&!drRM()?' anim':''; drp.anim=false;
  const head=(sub)=>`<h2>${t('Plano de jogo')}${sub?` <small>${sub}</small>`:''}</h2>`;
  const sk=(busy)=>`<section class="drplan${busy?' gen'+an:''}" aria-busy="true">${head('')}${busy?`<p class="drmsg" aria-live="polite">${t('Gerando o plano de jogo. Leva até 1 minuto.')}</p>`:''}<div class="dpteam">${SK('100%',14,6,1)}${SK('92%',14,6,1)}${SK('70%',14,6,1)}</div><div class="dpgrid">${[1,2,3,4,5].map(i=>`<div class="dpp" style="--i:${i}">${SK('100%',36,8,1)}<div class="dpsk">${SK('45%',16,6,1)}${SK('100%',13,6,1)}${SK('88%',13,6,1)}${SK('94%',13,6,1)}</div></div>`).join('')}</div></section>`;
  if(!req) return sk(false); // ainda chegando: heróis, rank e heróis das contas
  if(drp.key!==req.key&&drp.st!=='gen'){drPlanLoad(req);return sk(false)}
  if(drp.st==='load') return sk(false);
  if(drp.st==='gen'){const h=sk(true);return h}
  if(drp.st==='old') return `<section class="drplan">${head('')}<p class="drmsg">${t('O Worker publicado ainda não tem o plano de jogo. Ele é atualizado sozinho quando esta versão entrar na main.')}</p></section>`;
  if(drp.st==='err') return `<section class="drplan">${head('')}<p class="drmsg err">${t('Não foi possível consultar o plano de jogo: {e}',{e:esc(drp.err)})}</p><button type="button" class="btn sm" data-dr-planretry>${t('Tentar de novo')}</button></section>`;
  if(drp.st==='ready'&&drp.plan){
    const P=drp.plan, ours=drOurs();
    const cards=[1,2,3,4,5].map(pos=>{const x=P.players.find(y=>y.pos===pos)||{tips:[]}, e=ours.find(y=>y.pos===pos), acc=drPlName(pos);
      return `<article class="dpp" style="--c:var(--p${pos});--i:${pos}"><header><span class="dpc">${pos}</span>${e?drImg(e.h):''}<span class="nm"><b title="${esc(e?drHeroName(e.h):'')}">${esc(e?drHeroName(e.h):'')}</b><small title="${esc(acc)}">${esc(acc)}</small></span></header><p class="job" title="${esc(x.job)}">${esc(x.job)}</p><ul>${x.tips.map(s=>`<li>${esc(s)}</li>`).join('')}</ul></article>`}).join('');
    return `<section class="drplan${an}">${head(t('escrito pelo Claude · salvo para o grupo'))}<div class="dpteam"><p class="dpmain">${esc(P.team.plan)}</p><div class="dpkv"><div><span>${t('Como vencer')}</span><p>${esc(P.team.win)}</p></div><div><span>${t('Maior ameaça')}</span><p>${esc(P.team.watch)}</p></div></div></div><div class="dpgrid">${cards}</div></section>`;
  }
  // nenhum plano guardado para esta seleção
  if(drp.configured===false) return `<section class="drplan">${head('')}<p class="drmsg">${t('O plano de jogo ainda não foi configurado: falta a chave da Anthropic no Worker.')}</p></section>`;
  const out=drp.left===0;
  return `<section class="drplan">${head('')}<p class="dpintro">${t('Um plano para esta seleção: o que o time deve buscar e até 3 dicas para cada jogador.')}</p>
    ${drp.err?`<p class="drmsg err">${esc(drp.err)}</p>`:''}
    <button type="button" class="btn drgo" id="drPlanGo" style="--hold:${DR_HOLD_MS}ms" ${out?'disabled':''} aria-label="${t('Gerar plano de jogo: segure para confirmar.')}">${DRP_IC.spark}<span class="hl"><span>${t('Gerar plano de jogo')}</span><span aria-hidden="true">${t('Segurando…')}</span><span aria-hidden="true">${t('Segure até completar')}</span></span><i class="fill" aria-hidden="true"></i></button>
    <p class="drnote">${out?t('Limite de planos novos de hoje atingido. Volta a liberar à meia-noite (UTC).'):t('Usa os créditos do grupo na Anthropic. O plano fica salvo e não gasta de novo para esta seleção.')}${!out&&drp.left!=null?' '+tn(drp.left,'Resta {n} plano novo hoje.','Restam {n} planos novos hoje.'):''}</p></section>`;
}
function renderDraft(){
  const root=$('drRoot'); if(!root||$('view-draft').hidden) return;
  const r=drRound(), side=drSide(), started=dr.seq.length>0||dr.bans.length>0, ours=drOurs(), theirs=drTheirs();
  const bar=`<span class="drbtns">${drPhase()==='players'?'':`<button type="button" class="btn sm" data-dr-players title="${t('Rever quem joga em cada posição')}" aria-label="${t('Rever quem joga em cada posição')}">${DR_IC.users}</button>`}<button type="button" class="btn sm" data-dr-undo ${dr.seq.length?'':'disabled'} title="${t('Desfazer o último herói')}" aria-label="${t('Desfazer o último herói')}">${DR_IC.undo}</button>
    <button type="button" class="btn sm" data-dr-reset ${started?'':'disabled'} title="${t('Recomeçar a seleção')}" aria-label="${t('Recomeçar a seleção')}">${DR_IC.reset}</button></span>`;
  // linha do tempo: 3 rounds, com os picks dos dois times lado a lado (são feitos ao mesmo tempo)
  const chip=(sd,e,cur)=>{const lab=`${t(sd==='us'?'Seu time':'Inimigo')} · Pick${e?': '+drHeroName(e.h):''}`;
    return `<span class="drst p${e?' f':''}${cur?' cur':''}" data-s="${sd}" title="${esc(lab)}" role="img" aria-label="${esc(lab)}">${e?drImg(e.h):''}</span>`};
  const tl=`<div class="drtl" id="drTl" aria-label="${t('Ordem de seleção')}">${DR_ROUNDS.map((n,k)=>{const c0=drCum(k)-n;
    const row=(sd,list)=>Array.from({length:n},(_,j)=>chip(sd,list[c0+j],k===r&&side===sd&&!dr.banArm&&c0+j===list.length)).join('');
    const rl=`${t('Round {n}',{n:k+1})} · ${n} + ${n}`;
    return `<div class="drrd${k===r?' on':''}"><span class="rn" title="${esc(rl)}" aria-label="${esc(rl)}">${k+1}</span><div>${row('us',ours)}<i class="drvs" aria-hidden="true"></i>${row('them',theirs)}</div></div>`}).join('')}</div>`;
  let turn;
  const tb=(st,b,sm)=>`<div class="drturn"${st?` data-s="${st}"`:''}><i></i><span><b>${b}</b><small>${sm}</small></span></div>`;
  if(r<0) turn=tb('',t('Seleção concluída.'),t('Boa partida!'));
  else turn=tb(side||'us',`${t('Round {n} de 3',{n:r+1})} · ${side==='them'?t('Vez do inimigo'):t('Sua vez')}`,tn(drLeft(side||'us'),'falta {n} herói','faltam {n} heróis'));
  const ph0=drPhase(); if(ph0==='done') drRxFetch();
  drRT=ph0==='done'?drRates():null; if(ph0!=='done') drFoc=null;
  const cur=side, ourTurn=side==='us'&&!dr.banArm&&drPhase()!=='players', theirTurn=side==='them'&&!dr.banArm;
  const accOpts=state.players.flatMap(p=>p.accounts.map((a,i)=>({k:`${p.id}#${i}`,l:drAccLabel(p,a,i)}))).sort((a,b)=>a.l.localeCompare(b.l,undefined,{sensitivity:'base'}));
  const opts=pos=>{const cur=drSel(pos)?.k;return (dr.comp[pos]?'':`<option value="" selected disabled hidden>${t('Escolher conta')}</option>`)+accOpts.map(o=>`<option value="${esc(o.k)}"${cur===o.k?' selected':''}>${esc(o.l)}</option>`).join('')+`<option value="${DR_OTHER}"${dr.comp[pos]===DR_OTHER?' selected':''}>${t('Outro')}</option>`};
  const usRows=[1,2,3,4,5].map(pos=>{
    const e=ours.find(x=>x.pos===pos), armed=!e&&dr.arm===pos;
    // só a área do herói escolhe a posição do próximo pick; o seletor de jogador fica fora dela
    const wait=`<span class="ph">?</span><span class="wait">${armed?t('Próximo pick vai aqui'):ourTurn?t('Toque para escolher'):t('Aguardando pick')}</span>`;
    const hero=e?drHeroCell(e.h,ph0):ourTurn?`<button type="button" class="drh drarm" data-dr-arm="${pos}" aria-pressed="${armed}" aria-label="${t('Próximo pick na Pos {p}',{p:pos})}">${wait}</button>`:`<span class="drh">${wait}</span>`;
    // seletor só no passo dos jogadores; depois as posições já estão definidas e a conta aparece como texto, com o avatar
    const cur=drSel(pos), lbl=drPlName(pos);
    const sel=drPhase()==='players'?`<label class="sel"><select data-dr-pl="${pos}" aria-label="${t('Conta Steam na Pos {p}',{p:pos})}">${opts(pos)}</select></label>`
      :`<span class="dracc" title="${esc(lbl)}">${cur?.a?.avatar?`<img src="${esc(cur.a.avatar)}" alt="" loading="lazy">`:''}<b>${esc(lbl)}</b></span>`;
    return `<div class="drs us${armed?' arm':''}"${e&&ph0==='done'?` data-h="${e.h}" tabindex="0"`:''}><span class="dpc" style="--c:var(--p${pos})" title="Pos ${pos} · ${esc(POS[pos])}">${pos}</span>${sel}${hero}</div>`;
  }).join('');
  // inimigo: cada herói na posição mais provável (estimada); sem os dados de lane, na ordem em que foi escolhido
  const ePos=drEnemyPos(theirs.map(x=>x.h));
  const themRows=ePos?[1,2,3,4,5].map(p=>{const k=ePos.indexOf(p), e=k>=0?theirs[k]:null;
    const sure=k<0||ePos.sure[k];
    return `<div class="drs them est"${e&&ph0==='done'?` data-h="${e.h}" tabindex="0"`:''}>${sure?`<span class="dpc" style="--c:var(--p${p})" title="${esc(t('Pos {p} estimada · {n}',{p,n:POS[p]}))}">${p}</span>`:`<span class="dpc unk" title="${esc(t('Posição incerta: este herói pode jogar em outra posição'))}" aria-label="${esc(t('Posição incerta'))}">?</span>`}${e?drHeroCell(e.h,ph0):`<span class="drh"><span class="ph">?</span><span class="wait">${t('Aguardando pick')}</span></span>`}</div>`}).join('')
   :[0,1,2,3,4].map(k=>{const e=theirs[k];
    return `<div class="drs them"><span class="dpc">${k+1}</span>${e?`<span class="drh">${drImg(e.h)}<b>${esc(drHeroName(e.h))}</b></span>`:`<span class="drh"><span class="ph">?</span><span class="wait">${theirTurn&&k===theirs.length?t('Escolha o herói do inimigo'):t('Aguardando pick')}</span></span>`}</div>`}).join('');
  const usPanel=`<div class="drtm us"><h3>${t('Seu time')}${dr.side?`<span class="drsd" data-sd="${dr.side}">${DR_SIDE[dr.side]}</span>`:''}<small>${drPhase()!=='players'?t('conta Steam de cada posição'):dr.src==='roles'?t('composição do Assistente de Funções'):t('escolha quem joga em cada posição')}</small></h3><div class="drsl">${usRows}</div></div>`;
  const teams=`${ph0==='done'?drWinHtml():''}<div class="drteams">${usPanel}
    <div class="drtm them"><h3>${t('Inimigo')}<small>${ePos?t('posições estimadas pelas lanes e papéis de cada herói'):t('revelados no fim de cada round')}</small></h3><div class="drsl">${themRows}</div></div></div>${ph0==='done'?drRxNote():''}`;
  // lista de heróis (só é refeita quando muda o que está ocupado ou o idioma)
  const taken=drTaken(), recSet=new Set();
  let pick;
  if(!DRD.hs&&!HEROES.names) pick=`<div class="drgrid">${DRD.err?`<p class="drmsg err">${t('Não foi possível carregar a lista de heróis.')}</p>`:SK('100%',220,12,1)}</div>`;
  else{
    const src=DRD.hs?Object.entries(DRD.hs).map(([id,h])=>[+id,h.n,h.a]):Object.entries(HEROES.names).map(([id,n])=>[+id,n[1],'']);
    const groups=DRD.hs?DR_ATTR.map(([a,l])=>[l,src.filter(x=>x[2]===a)]):[[t('Heróis'),src]];
    pick=`<div class="drgrid" id="drGrid">${groups.map(([l,list])=>`<div class="drgrp"><span>${t(l)}</span><div>${list.sort((a,b)=>a[1].localeCompare(b[1])).map(([id,n])=>`<button type="button" class="drhx" data-dr-hero="${id}" data-n="${esc(n.toLowerCase())}" ${taken.has(id)||!cur&&!dr.banArm?'disabled':''} title="${esc(n)}">${drImg(id)}<span>${esc(n)}</span></button>`).join('')}</div></div>`).join('')}</div>`;
  }
  const q=$('drQ')?.value||'';
  const focus=document.activeElement&&root.contains(document.activeElement)?document.activeElement:null;
  const fsel=focus?.tagName==='H2'?'.drfoc h2':focus?.id==='drQ'?'#drQ':focus?.dataset?.drHero?`[data-dr-hero="${focus.dataset.drHero}"]`:null;
  // fluxo: a seção do passo atual fica no topo e o card de picks fica suspenso na parte inferior até o fim da seleção
  const ph=drPhase(), step=ph+':'+r, moved=drPend||drStep!=null&&drStep!==step; if(drStep!==step)drMore=false; drStep=step;
  const dock=`<div class="drdock${ph==='done'?' end':''}" id="drDock" role="region" aria-label="${esc(t('Picks da seleção'))}">${tl}${bar}</div>`;
  const gHead={them:[t('Heróis do inimigo'),t('Escolha os heróis que o inimigo pegou neste round, quando forem revelados.'),'them',t('Vez do inimigo')],
    us:[t('Todos os heróis'),t('Para escolher um herói que não está nas sugestões.'),'',''] }[ph]||[t('Todos os heróis'),'','',''];
  const gFoc=ph==='them';
  const grid=`<section class="drpick${gFoc?' drfoc':''}" data-s="${ph}"><div class="top"><h2 tabindex="-1">${gFoc?`<span class="drpill" data-s="${gHead[2]}">${gHead[3]}</span>`:''}${gHead[0]}${gHead[1]?`<small>${gHead[1]}</small>`:''}</h2><input type="search" id="drQ" placeholder="${t('Buscar herói')}" aria-label="${t('Buscar herói')}" autocomplete="off"></div>${pick}</section>`;
  const full=[1,2,3,4,5].every(p=>dr.comp[p]);
  const more=`<button type="button" class="btn sm drmore" data-dr-more aria-expanded="${drMore}">${drMore?t('Fechar a lista de heróis'):t('Escolher outro herói')}</button>`;
  let html;
  if(ph==='side') html=`<section class="drside drfoc"><h2 tabindex="-1"><span class="drpill" data-s="set">${t('Passo 1')}</span>${t('Lado do seu time')}</h2><p>${t('O mapa do Dota não é simétrico: o lado muda os confrontos, as lanes e o plano de jogo. Escolha de que lado seu time está nesta partida.')}</p>
    <div class="drsdb">${['radiant','dire'].map(k=>`<button type="button" class="drsdo" data-dr-side="${k}" data-sd="${k}"><b>${DR_SIDE[k]}</b><small>${t(k==='radiant'?'Base embaixo · safe lane no bot':'Base em cima · safe lane no top')}</small></button>`).join('')}</div></section>`;
  else if(ph==='players') html=`<section class="drply drfoc"><h2 tabindex="-1"><span class="drpill" data-s="set">${dr.seq.length?t('Jogadores'):t('Passo 2')}</span>${t('Quem joga em cada posição')}</h2><p>${t('Escolha a conta Steam de quem joga em cada posição, ou “Outro” para quem é de fora do grupo e completa o time de 5. As sugestões usam os heróis e o rank dessa conta.')}</p><div class="drteams">${usPanel}</div><div class="drplf">${drEdit?`<button type="button" class="btn drok" data-dr-plok ${full?'':'disabled'}>${t('Pronto')}</button>`:''}<button type="button" class="btn sm ghost" data-dr-sidechg>${t('Trocar o lado ({s})',{s:DR_SIDE[dr.side]})}</button></div></section>`+(dr.seq.length?dock:'');
  else if(ph==='done') html=dock+teams+drPlanHtml();
  else if(gFoc) html=grid+dock;
  else html=drRecHtml()+more+(drMore?grid:'')+dock;
  const swap=()=>{
    drPend=false;
    const y=scrollY; // trocar o conteúdo inteiro faz o navegador perder a posição da rolagem
    root.innerHTML=html;
    if(moved){
      const f=root.querySelector('.drfoc')||root.firstElementChild;
      const top=Math.max(0,root.getBoundingClientRect().top+scrollY-drHeadH()-12);
      drScr={top,until:performance.now()+1000};
      // com View Transitions a rolagem é instantânea: a própria transição anima a troca
      scrollTo({top,behavior:drRM()||document.startViewTransition?'auto':'smooth'});
      f?.querySelector('h2')?.focus({preventScroll:true});
    }else if(drScr&&performance.now()<drScr.until&&!document.startViewTransition) scrollTo({top:drScr.top,behavior:'smooth'}); // a rolagem até o passo ainda está em andamento
    else if(Math.abs(scrollY-y)>1) scrollTo(0,y);
    drTlCenter();
    if(q&&$('drQ')){$('drQ').value=q;drFilter()}
    if(fsel&&!moved){const el=root.querySelector(fsel);if(el)el.focus({preventScroll:true})}
    const pg=$('drPlanGo'); if(pg) holdButton(pg,DR_HOLD_MS,drPlanGen);
    if(drFoc!=null) drFocus(drFoc);
  };
  drSwap=swap; if(drPend) return; // uma transição já está a caminho e vai usar este desenho, o mais novo
  if(moved){drPend=true;vt(()=>drSwap(),()=>root.querySelector('.drfoc'))} else swap();
}
// No celular e em telas médias o cabeçalho do app fica fixo no topo: a rolagem para o passo atual desconta a altura dele.
function drHeadH(){const sd=document.querySelector('.side');return sd&&getComputedStyle(sd).position==='sticky'&&innerWidth<=900?sd.offsetHeight:0}
// Linha de picks estreita (celular): mostra o pick atual.
function drTlCenter(){const tl=document.querySelector('#drDock .drtl'),c=tl&&tl.querySelector('.drst.cur');if(c&&tl.scrollWidth>tl.clientWidth)tl.scrollLeft=Math.max(0,c.offsetLeft-tl.offsetLeft-tl.clientWidth/2+c.offsetWidth/2)}
addEventListener('resize',()=>{if(!$('view-draft').hidden)drTlCenter()});
function drFilter(){
  const q=($('drQ')?.value||'').trim().toLowerCase();
  document.querySelectorAll('#drGrid .drhx').forEach(b=>b.hidden=!!q&&!b.dataset.n.includes(q));
  document.querySelectorAll('#drGrid .drgrp').forEach(g=>g.hidden=![...g.querySelectorAll('.drhx')].some(b=>!b.hidden));
}
function drShow(){drStep=null;drEdit=false;drMore=false;drLoadBase();drFetchNeeded();renderDraft()}
$('drRoot').addEventListener('click',e=>{
  if(e.target.closest('select,.sel')) return;
  const el=e.target.closest('button'); if(!el||el.disabled) return;
  const d=el.dataset;
  if(d.drHero) drAdd(d.drHero);
  else if(d.drRec) drAdd(d.drRec,Number(d.pos)||null,'us');
  else if(d.drSide){dr.side=d.drSide==='dire'?'dire':'radiant';drSave();renderDraft()}
  else if('drSidechg' in d){dr.side=null;drSave();renderDraft()}
  else if(d.drArm){const p=Number(d.drArm);dr.arm=dr.arm===p?null:p;drSave();renderDraft()}
  else if('drUndo' in d) drUndo();
  else if('drPlayers' in d){drEdit=true;dr.banArm=false;drSave();renderDraft()}
  else if('drPlok' in d){drEdit=false;renderDraft()}
  else if('drMore' in d){drMore=!drMore;renderDraft();if(drMore){const g=root=>root&&root.getBoundingClientRect().top+scrollY-drHeadH()-12;const el=document.querySelector('#drRoot .drpick');if(el)scrollTo({top:g(el),behavior:drRM()?'auto':'smooth'})}}
  else if('drReset' in d) drReset();
  else if('drRetry' in d){DRD.err=null;drLoadBase();renderDraft()}
  else if('drRxretry' in d){delete DRX[drRxKey()];renderDraft()}
  else if('drPlanretry' in d){drp.key=null;renderDraft()}
});
$('drRoot').addEventListener('keydown',e=>{
  if(e.target.id==='drQ'&&e.key==='Enter'){const b=[...document.querySelectorAll('#drGrid .drhx')].find(b=>!b.hidden&&!b.disabled);if(b)drAdd(b.dataset.drHero)}});
$('drRoot').addEventListener('input',e=>{if(e.target.id==='drQ')drFilter()});
$('drRoot').addEventListener('change',e=>{const s=e.target.closest('[data-dr-pl]');if(!s)return;const pos=Number(s.dataset.drPl);
  // um jogador por posição: se ele já estava em outra, troca de lugar
  const prev=dr.comp[pos], v=s.value||null, who=x=>x&&x!==DR_OTHER?String(x).split('#')[0]:null;
  for(const k of [1,2,3,4,5]) if(k!==pos&&who(v)&&who(dr.comp[k])===who(v)) dr.comp[k]=prev;
  dr.comp[pos]=v; dr.src='hand'; drSave(); drFetchNeeded(); renderDraft()});

// Botão que só age depois de segurado (mouse, toque, Enter ou Espaço) até a barra encher; soltar antes cancela.
function holdButton(btn,ms,done){
  let timer=0, hint=0;
  const set=v=>{if(v)btn.dataset.st=v;else delete btn.dataset.st};
  const start=e=>{if(timer||btn.disabled)return;if(e&&e.type==='pointerdown'){if(e.button>0)return;e.preventDefault()}
    clearTimeout(hint);btn.classList.remove('hint');btn.classList.add('holding');set('hold');
    timer=setTimeout(()=>{timer=0;btn.classList.remove('holding');set('');try{navigator.vibrate&&navigator.vibrate(30)}catch(x){}done()},ms)};
  const end=()=>{if(!timer)return;clearTimeout(timer);timer=0;btn.classList.remove('holding');btn.classList.add('hint');set('hint');
    hint=setTimeout(()=>{btn.classList.remove('hint');set('')},2200)};
  btn.addEventListener('pointerdown',start);
  ['pointerup','pointerleave','pointercancel','blur'].forEach(k=>btn.addEventListener(k,end));
  btn.addEventListener('contextmenu',e=>e.preventDefault());
  btn.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)start()}});
  btn.addEventListener('keyup',e=>{if(e.key==='Enter'||e.key===' ')end()});
  btn.addEventListener('click',e=>e.preventDefault());
}

// Celular: folha "Mais" com Consumo, Sobre, status dos serviços e versão.
let sheetBack=null;
function sheet(open){
  const m=$('msheet'), b=$('navMore'); if(m.hidden===!open) return;
  m.hidden=!open; b.setAttribute('aria-expanded',open); document.body.classList.toggle('msopen',open);
  if(open){sheetBack=document.activeElement;m.querySelector('.msx').focus()}else if(sheetBack){sheetBack.focus?.();sheetBack=null}
}
$('navMore').addEventListener('click',()=>sheet($('msheet').hidden));
$('msheet').addEventListener('click',e=>{if(e.target.closest('[data-close]'))sheet(false);const a=e.target.closest('a[href]');if(a&&a.getAttribute('href')===location.hash)sheet(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('msheet').hidden)sheet(false)});
matchMedia('(min-width:701px)').addEventListener('change',e=>{if(e.matches)sheet(false)});
// Clicar em Roles Assistant no menu começa uma composição nova: limpa a seleção, as fixações e o resultado.
document.querySelector('#nav a[data-v=roles]').addEventListener('click',()=>{if(running)return;state.sel={};expanded.clear();persist();renderRoster();clearResults()});
$('calc').dataset.ic=$('calc').querySelector('.ic').innerHTML;
