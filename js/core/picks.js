// core/picks.js — base de heróis do OpenDota e pontuação de heróis, comum ao Assistente de Seleção (features/draft.js)
// e às sugestões de heróis do Assistente de Funções (features/role-picks.js).
const HS_KEY='dota-roles-hstats', LN_KEY='dota-roles-lanes';
const HS_TTL=24*3600e3, MU_TTL=7*864e5, PH_TTL=6*3600e3, RK_TTL=24*3600e3;

// ---------- dados (OpenDota) ----------
// heroStats: vitórias por faixa de rank; scenarios/laneRoles: em que lane cada herói é jogado. Tudo fica em cache
// no navegador para respeitar o limite gratuito.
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
// Busca com cache no navegador; devolve a promessa da busca em andamento, para quem precisa esperar.
function drCached(store,key,ttl,fetcher,id){
  const cur=store[id]; if(cur&&(cur.st==='load'||cur.st==='ok'||cur.st==='err')) return cur.p;
  const c=load(key,null); if(c&&Date.now()-c.at<ttl){store[id]={st:'ok',v:c.v};return}
  const e=store[id]={st:'load'};
  return e.p=fetcher().then(v=>{store[id]={st:'ok',v};cacheSave(key,{at:Date.now(),v})})
    .catch(err=>{store[id]=c?{st:'ok',v:c.v}:{st:'err',msg:err.message||t('Falha de rede')}}).finally(renderDraft);
}
// Rank de um jogador: o que o cálculo já trouxe ou, na falta, /players/{id}.
function pkRank(p,acc){
  const rk=data[p.id]?.accId===acc?data[p.id].raw?.rank_tier:load(cacheKey('opendota',acc),null)?.rank_tier;
  if(rk!=null&&!DRD.rk[acc]) DRD.rk[acc]={st:'ok',v:rk};
  return drCached(DRD.rk,`${CACHE}rk:${acc}`,RK_TTL,async()=>(await api(`/players/${acc}`)).rank_tier??0,acc);
}
// Faixa de rank de um conjunto de contas (mediana; 0 = sem rank conhecido).
function pkBracket(accs){
  const v=accs.filter(a=>a!=null).map(a=>DRD.rk[a]).filter(x=>x&&x.st==='ok'&&x.v).map(x=>Math.min(8,Math.floor(x.v/10))).sort((a,b)=>a-b);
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
function drBalance(h,allies){
  if(allies.length<2) return {v:0,fills:[]};
  const cnt={}; allies.forEach(a=>(DRD.hs[a]?.r||[]).forEach(r=>cnt[r]=(cnt[r]||0)+1));
  const me=DRD.hs[h], fills=[]; let v=0;
  for(const [r,n] of DR_NEED) if((cnt[r]||0)<n&&me.r.includes(r)){v+=.8;fills.push(r)}
  const melee=allies.filter(a=>DRD.hs[a]?.t==='Melee').length;
  if(allies.length>=3){if(melee>=3&&me.t==='Ranged')v+=.4;if(allies.length-melee>=3&&me.t==='Melee')v+=.4}
  return {v:Math.min(v,2.4)*Math.min(1,allies.length/3),fills};
}
// Conforto do jogador com o herói. heroes: mapa herói → [jogos, vitórias] (ou null); recs: partidas analisadas do jogador.
function pkComfort(h,pos,heroes,recs){
  const [g,w]=heroes?.[h]||[0,0];
  let gp=0,wp=0;
  if(recs) for(const r of recs) if(r.hero==h&&r.pos===pos){gp++;wp+=r.win}
  let v=3*Math.min(1,Math.log(1+g)/Math.log(31))+clamp(((w+10*.5)/(g+10)-.5)*50,-4,4);
  if(!g&&pos<=3) v-=1.5;
  if(gp>=3) v+=clamp(((wp+5*.5)/(gp+5)-.5)*30,-2,2);
  return {v,g,w,gp,wp};
}

// ---------- sugestões para a composição ----------
// Três heróis por posição, sem repetir entre os jogadores. "Conhecido" = o jogador tem pelo menos PK_MIN jogos com o
// herói no período e vai bem com ele (taxa de vitória suavizada de PK_WR ou mais); os conhecidos vêm antes. Os demais,
// inclusive os muito jogados com resultado ruim, disputam as vagas que sobram só pela nota.
const PK_MIN=5, PK_WR=.47, PK_POOL=8;
const pkKnown=(g,w)=>g>=PK_MIN&&(w+10*.5)/(g+10)>=PK_WR;
// Candidatos de um jogador numa posição. heroes: mapa herói → [jogos, vitórias], ou null quando não há dados do jogador.
function pkCandidates(pos,heroes,recs,b){
  const out=[];
  for(const id of Object.keys(DRD.hs)){
    const h=+id, f=DRD.fit[h]?.[pos]??0, cf=pkComfort(h,pos,heroes,recs);
    if(f<.45&&cf.gp<3) continue;
    const meta=drMeta(h,b);
    out.push({h,pos,g:cf.g,w:cf.w,meta,known:pkKnown(cf.g,cf.w),base:meta+(heroes?cf.v:0)-(1-f)*6});
  }
  return out.sort((x,y)=>y.known-x.known||y.base-x.base);
}
// lists: candidatos de cada jogador (na ordem das posições). Escolhe o 1º herói de todos juntos (nota individual +
// equilíbrio do time + sinergia, quando houver) e depois duas alternativas para cada um, avaliadas contra os 1ºs
// dos outros. syn(a,b): pontos da dupla, ou null. Devolve, para cada jogador, até 3 heróis.
function pkTeam(lists,syn){
  const pair=(a,b)=>syn&&syn(a,b)||0;
  const pools=lists.map(l=>l.slice(0,PK_POOL));
  let best=null, bs=-Infinity; const cur=[], used=new Set();
  const go=(i,sc)=>{
    if(i===pools.length){
      cur.forEach((x,k)=>{sc+=drBalance(x.h,cur.filter((_,j)=>j!==k).map(y=>y.h)).v;for(let j=k+1;j<cur.length;j++)sc+=pair(x.h,cur[j].h)});
      if(sc>bs){bs=sc;best=cur.slice()} return;
    }
    for(const x of pools[i]){ if(used.has(x.h)) continue;
      used.add(x.h); cur.push(x); go(i+1,sc+x.base-(x.known?0:100)); cur.pop(); used.delete(x.h) }
  };
  go(0,0);
  if(!best) return lists.map(()=>[]);
  const firsts=best.map(x=>x.h), taken=new Set(firsts);
  const scored=lists.map((l,i)=>{const others=firsts.filter((_,j)=>j!==i);
    return l.map(x=>{const bal=drBalance(x.h,others);return {...x,fills:bal.fills,total:x.base+bal.v+others.reduce((s,o)=>s+pair(x.h,o),0)}})});
  const out=scored.map((l,i)=>[l.find(x=>x.h===firsts[i])]);
  scored.forEach(l=>l.sort((x,y)=>y.known-x.known||y.total-x.total));
  for(let k=1;k<3;k++) scored.forEach((l,i)=>{const x=l.find(y=>!taken.has(y.h));if(x){taken.add(x.h);out[i].push(x)}});
  return out;
}
