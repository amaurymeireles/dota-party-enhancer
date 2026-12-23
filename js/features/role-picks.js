// features/role-picks.js — três heróis sugeridos para cada jogador da composição (Assistente de Funções).
// Meta, encaixe, conforto e equilíbrio vêm de js/core/picks.js, os mesmos do Assistente de Seleção.
const RP_DAYS=365;
let rpWait=null;
const rpKey=acc=>`${acc}:${state.settings.ranked?'r':'a'}`;
const rpHeroes=acc=>DRD.ph['y:'+rpKey(acc)];
// Jogadores da composição na tela, em ordem de posição.
const rpSlots=()=>last.sol[last.pick||0].a.map((pos,i)=>({pos,p:last.ps[i],acc:activeAcc(last.ps[i])?.accountId??null})).sort((a,b)=>a.pos-b.pos);
const rpReady=slots=>!!DRD.hs&&slots.every(s=>s.acc==null||['ok','err'].includes(rpHeroes(s.acc)?.st)&&DRD.rk[s.acc]?.st!=='load');
async function rpFetch(slots){
  await drLoadBase();
  if(!DRD.hs) return;
  await Promise.all(slots.filter(s=>s.acc!=null).flatMap(({p,acc})=>[pkRank(p,acc),
    drCached(DRD.ph,`${CACHE}ph365:${rpKey(acc)}`,PH_TTL,async()=>{
      const prm={date:RP_DAYS}; if(state.settings.ranked) prm.lobby_type=7; const m={};
      for(const y of await api(`/players/${acc}/heroes`,prm)||[]) if(y.games) m[y.hero_id]=[y.games,y.win];
      return m},'y:'+rpKey(acc))]));
}
const RP_FILL={Disabler:'controle',Initiator:'iniciação',Durable:'resistência',Nuker:'dano explosivo',Pusher:'pressão nas torres'};
function rpRow(x,hasData){
  const hs=DRD.hs[x.h], name=hs.n||HEROES.names[x.h]?.[1]||'';
  const games=x.g?tn(x.g,'{n} jogo','{n} jogos'):t('nunca jogou'), wr=x.g?Math.round(x.w/x.g*100):0;
  const why=!hasData?esc(t('pelo meta')):x.known?`${esc(games)} · ${wr}%<span class="wv"> ${t('vit.')}</span>`:esc(t('pouco jogado'));
  const tip=[name, hasData?(x.g?`${games} ${t('no último ano')}, ${t('{w}% de vitórias',{w:wr})}`:t('sem jogos no último ano')):t('sem dados deste jogador'),
    t('Meta na faixa de rank: {v}',{v:drNum(x.meta)}), x.fills?.length?t('Ajuda o time com {l}',{l:x.fills.map(f=>t(RP_FILL[f])).join(', ')}):''].filter(Boolean).join('\n');
  return `<li title="${esc(tip)}" aria-label="${esc(tip.replace(/\n/g,'. '))}"><img src="${heroIcon(hs.s)}" alt="" width="44" height="25" loading="lazy"><b>${esc(name)}</b><small>${why}</small></li>`;
}
const rpHead=()=>`<h4>${t('Heróis sugeridos')}</h4>`;
const rpSkel=()=>rpHead()+`<ul>${'<li class="ld">'.concat(SK('44px',25,4),SK('80%',11),SK('55%',9),'</li>').repeat(3)}</ul>`;
const rpErr=msg=>rpHead()+`<p class="rperr" role="alert">${t('Não foi possível buscar os heróis: {e}',{e:esc(msg)})}</p><button type="button" class="btn sm" data-rp-retry>${t('Tentar de novo')}</button>`;
// Preenche os blocos .picks dos cards que já estão na tela, sem redesenhar o resto.
function renderPicks(){
  if(!last) return;
  const slots=rpSlots(), box=s=>document.querySelector(`#board .picks[data-pos="${s.pos}"]`);
  const note=$('pkNote');
  note.textContent=t('Heróis sugeridos: meta recente na faixa de rank do time e o histórico de cada um no último ano. Ainda não consideram sinergia entre heróis: a coleta de partidas públicas está sem dados porque o OpenDota recusa as chamadas por limite.');
  const fill=(s,html)=>{const el=box(s);if(el)el.innerHTML=html};
  if(DRD.err&&!DRD.hs){slots.forEach(s=>fill(s,rpErr(DRD.err)));return}
  if(!rpReady(slots)){
    slots.forEach(s=>fill(s,rpSkel()));
    if(!rpWait) rpWait=rpFetch(slots).finally(()=>{rpWait=null;renderPicks()});
    return;
  }
  const b=pkBracket(slots.map(s=>s.acc)), ok=[], lists=[];
  for(const s of slots){
    const e=s.acc==null?null:rpHeroes(s.acc);
    if(e&&e.st==='err'){fill(s,rpErr(e.msg));continue}
    ok.push({...s,has:!!e});
    lists.push(pkCandidates(s.pos,e?e.v:null,data[s.p.id]?.accId===s.acc?data[s.p.id].an?.recs:null,b));
  }
  pkTeam(lists,null).forEach((picks,i)=>fill(ok[i],rpHead()+`<ul>${picks.map(x=>rpRow(x,ok[i].has)).join('')}</ul>`));
}
$('board').addEventListener('click',e=>{
  if(!e.target.closest('[data-rp-retry]')) return;
  DRD.err=null;
  for(const [k,v] of Object.entries(DRD.ph)) if(v.st==='err') delete DRD.ph[k];
  renderPicks();
});
