// core/match-list.js — a lista de partidas de cada conta (/players/{id}/matches), pedida uma vez e compartilhada
// entre o cálculo de funções, o selo de sequência, a Análise de Partidas e a atualização de partidas.
// Cada tela filtra e corta a lista por conta própria, para chegar ao mesmo resultado de um pedido só dela.
const ML_TTL=15*60e3, ML_MIN_DAYS=90;
// Colunas pedidas (e guardadas): as de FIELDS mais match_id e average_rank. `heroes` (os 10 da partida) é pesado,
// traz contas de estranhos e só é pedido por quem o lê; nunca é guardado no navegador.
const mlCols=()=>['match_id',...FIELDS,'average_rank'];
const mlFlight=new Map(); // conta:filtro → pedidos em andamento
const mlKey=(id,ranked)=>`${CACHE}ml1:${id}:${ranked?'r':'a'}`;

// days: janela que quem chama precisa · need: quantas das mais recentes precisa (Infinity = todas)
// force: botão apertado, não usa o guardado · heroes: precisa dos 10 heróis (nunca vem do guardado)
// Devolve {at, rows}. Erros (inclusive 429) não são guardados e chegam a quem chamou.
function matchList(id,{days=0,need=Infinity,force=false,heroes=false}={}){
  const ranked=!!state.settings.ranked, key=mlKey(id,ranked), win=Math.max(ML_MIN_DAYS,state.settings.days||0,days);
  if(!force&&!heroes){
    const c=load(key,null);
    // lista cortada só vale para quem precisa de no máximo o que foi guardado
    if(c&&Date.now()-c.at<ML_TTL&&c.days>=days&&(!c.cut||need<=c.n))
      return Promise.resolve({at:c.at,rows:c.rows.map(r=>Object.fromEntries(c.cols.map((f,i)=>[f,r[i]])))});
  }
  const fk=`${id}:${ranked}`, list=mlFlight.get(fk)||[];
  const same=list.find(f=>f.win>=win&&(f.heroes||!heroes));
  if(same) return same.p;
  const at=Date.now(), prm={date:win,project:heroes?[...mlCols(),'heroes']:mlCols()}; if(ranked) prm.lobby_type=7;
  const flight={win,heroes};
  flight.p=api(`/players/${id}/matches`,prm).then(rows=>{
    if(!Array.isArray(rows)) throw new Error(t('OpenDota respondeu {s}',{s:200}));
    mlStore(key,at,win,rows);
    return {at,rows};
  }).finally(()=>{const l=mlFlight.get(fk); l.splice(l.indexOf(flight),1); if(!l.length) mlFlight.delete(fk)});
  list.push(flight); mlFlight.set(fk,list);
  return flight.p;
}
// Guarda só as mais recentes que o cálculo (limite de partidas) e o selo de sequência usam. Sem limite, guarda
// todas; se não couber, não guarda nada (e não apaga os outros dados em cache para abrir espaço).
function mlStore(key,at,days,rows){
  const n=state.settings.limit?Math.max(state.settings.limit,STREAK_N):Infinity, cols=mlCols();
  const old=load(key,null); if(old&&old.at>at) return; // um pedido mais novo já respondeu
  const out={at,days,n:Number.isFinite(n)?n:null,cut:rows.length>n,cols,rows:rows.slice(0,n).map(m=>cols.map(f=>m[f]??null))};
  try{localStorage.setItem(key,JSON.stringify(out))}catch(e){try{localStorage.removeItem(key)}catch(e2){}}
}
