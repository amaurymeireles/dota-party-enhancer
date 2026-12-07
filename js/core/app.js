// core/app.js — estado compartilhado do app + status dos serviços + perfil Steam
// Conteúdo extraído de js/app.js (seções de estado/roda-pé/Steam).
let state=load('dota-roles-v3',null);
const SHARED=STEAM_PROXY.replace(/\/+$/,'')+'/players';
if(!state) state={players:normPlayers(DEFAULT_PLAYERS),settings:clone(load(STORE,{}).settings||DEFAULT_SETTINGS),sel:{},acc:{}};
state.settings={...clone(DEFAULT_SETTINGS),...state.settings,w:{...DEFAULT_SETTINGS.w,...(state.settings||{}).w}};
state.sel=state.sel||{}; state.acc=state.acc||{};
const persist=()=>save('dota-roles-v3',state);
const data={};
let last=null;
// ---------- status dos serviços (rodapé) ----------
// Mostra o resultado das chamadas que o app já faz. Ao abrir, o Worker é testado pela sincronização
// de jogadores e o OpenDota por uma chamada leve (/heroes); a Steam só depois do primeiro uso.
const SVC_SLOW=4000; // acima disso (ms) o serviço aparece como lento
const SVC={
  od:{n:'OpenDota',d:'Estatísticas das partidas'},
  worker:{n:'Worker',d:'Servidor do grupo (Cloudflare Worker e banco D1)'}
};
const SVC_TXT=trObj({ok:'Funcionando',slow:'Lento',limit:'Limite atingido',err:'Com erro',down:'Fora do ar',idle:'Não usado'});
const svc={od:{st:'wait'},steam:{st:'idle'},worker:{st:'wait'}}; // a Steam segue registrada, mas não aparece no rodapé
// Disponibilidade do Dota 2: o Worker pergunta ao Game Coordinator pela API oficial da Valve (rota /dota2).
const D2={st:'wait',txt:'',msg:'',at:0,ms:0}, D2_EVERY=5*60e3;
async function checkDota(){
  const t0=performance.now(); let r,j;
  try{r=await fetch(WORKER+'/dota2',{cache:'no-store'});j=await r.json().catch(()=>({}))}
  catch(e){Object.assign(D2,{st:'unk',txt:'Sem dados',msg:'O Worker não respondeu, então não foi possível consultar a Valve.',at:Date.now(),ms:0});renderSvc();return}
  finally{callDone(performance.now()-t0)}
  if(!('gc' in j)) Object.assign(D2,{st:'unk',txt:'Indisponível',msg:'O Worker publicado ainda não tem a rota /dota2. Publique o código atual do Worker.'});
  else if(j.gc===true) Object.assign(D2,{st:j.ms>SVC_SLOW?'slow':'ok',txt:j.ms>SVC_SLOW?'Lento':'Online',msg:j.ms>SVC_SLOW?'O Game Coordinator respondeu, mas demorou.':'O Game Coordinator respondeu normalmente.'});
  else if(j.gc===false) Object.assign(D2,{st:'err',txt:'Com problemas',msg:'O Game Coordinator respondeu com falha. A busca de partidas pode não funcionar.'});
  else Object.assign(D2,{st:'down',txt:'Fora do ar',msg:'A API da Valve não respondeu. O Game Coordinator pode estar fora do ar ou em manutenção.'});
  Object.assign(D2,{at:Date.now(),ms:j.ms||0}); renderSvc();
}
function d2Tip(){
  if(D2.st==='wait') return t('Verificando.');
  const h=new Date(D2.at).toLocaleTimeString(LOC());
  return `${t(D2.msg)} ${t('Última verificação às {h}',{h})}${D2.ms?t(', em {ms} ms',{ms:D2.ms.toLocaleString(LOC())}):''}.`;
}
function svcMark(k,st,ms,msg){
  Object.assign(svc[k],{st:st==='ok'&&ms>SVC_SLOW?'slow':st,ms:Math.round(ms||0),at:Date.now(),msg:msg||''});
  renderSvc();
}
function svcTip(k){
  const s=svc[k], d=t(SVC[k].d);
  if(s.st==='wait') return `${d}. ${t('Verificando.')}`;
  if(s.st==='idle') return `${d}. ${t('O app ainda não precisou deste serviço nesta visita.')}`;
  const h=new Date(s.at).toLocaleTimeString(LOC());
  return `${d}. ${SVC_TXT[s.st]}${s.msg?` (${tw(s.msg)})`:''}. ${t('Última verificação às {h}',{h})}${s.ms?t(', em {ms} ms',{ms:s.ms.toLocaleString(LOC())}):''}.`;
}
function renderSvc(){
  const d2t=esc(d2Tip());
  const html=`<div class="d2" data-st="${D2.st}" title="${d2t}" aria-label="Dota 2: ${D2.st==='wait'?'':esc(t(D2.txt))}. ${d2t}"><i aria-hidden="true"></i><span class="n">Dota 2</span><span class="s">${D2.st==='wait'?SK('56px',10,5):t(D2.txt)}</span></div><h4>${t('Serviços')}</h4><ul>${Object.keys(SVC).map(k=>{const s=svc[k],t=esc(svcTip(k));
    return `<li data-st="${s.st}" title="${t}" aria-label="${esc(SVC[k].n)}: ${t}"><i aria-hidden="true"></i><span class="n">${SVC[k].n}</span><span class="s">${s.st==='wait'?SK('62px',10,5):SVC_TXT[s.st]}</span></li>`}).join('')}</ul>`;
  document.querySelectorAll('[data-svc]').forEach(e=>{e.innerHTML=html});
}

// ---------- Steam ----------
const PROXIES=[
  u=>`https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  u=>`https://corsproxy.io/?url=${encodeURIComponent(u)}`,
  u=>`https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(u)}`
];
let goodProxy=0, proxiesDown=false;
async function getText(url,ms=9000){
  const c=new AbortController(), t=setTimeout(()=>c.abort(),ms), t0=performance.now();
  try{const r=await fetch(url,{signal:c.signal});if(!r.ok)throw new Error(r.status);return await r.text()}finally{clearTimeout(t);callDone(performance.now()-t0)}
}
function parseSteam(t){
  const id=(t.match(/<steamID64>(\d{17})<\/steamID64>/)||t.match(/"steamid":"(\d{17})"/)||[])[1];
  const name=(t.match(/<steamID><!\[CDATA\[([\s\S]*?)\]\]><\/steamID>/)||t.match(/"personaname":"((?:[^"\\]|\\.)*)"/)||[])[1];
  const avatar=(t.match(/<avatarMedium><!\[CDATA\[(.*?)\]\]>/)||[])[1];
  return id?{id64:id,name:name||'',avatar:avatar||''}:null;
}
async function steamProfile(path){
  const own=STEAM_PROXY.replace(/\/+$/,'');
  if(own){
    const t0=performance.now();
    try{const j=JSON.parse(await getText(`${own}?path=${encodeURIComponent(path)}`));const ms=performance.now()-t0;svcMark('worker','ok',ms);svcMark('steam','ok',ms);if(j.steamid)return {id64:j.steamid,name:j.name||'',avatar:j.avatar||''};return null}
    catch(e){/* cai para os proxies públicos */}
  }
  if(proxiesDown) throw new Error('proxies indisponíveis');
  const url=`https://steamcommunity.com/${path}/?xml=1`;
  for(let k=0;k<PROXIES.length;k++){
    const i=(goodProxy+k)%PROXIES.length;
    const t0=performance.now();
    try{const r=parseSteam(await getText(PROXIES[i](url)));goodProxy=i;svcMark('steam','ok',performance.now()-t0,'por um proxy público');return r}catch(e){}
  }
  svcMark('steam','down',0,'nem o Worker nem os proxies públicos responderam');
  proxiesDown=true; throw new Error('proxies indisponíveis');
}

// ---------- contagem local do OpenDota (o limite gratuito é por IP) ----------
const OD_USE='dota-roles-od-usage';
const utcDay=(t=Date.now())=>new Date(t).toISOString().slice(0,10);
function odCount(){
  const u=load(OD_USE,{}), d=utcDay(); u.days=u.days||{}; u.days[d]=(u.days[d]||0)+1;
  for(const k of Object.keys(u.days).sort().slice(0,-7)) delete u.days[k];
  save(OD_USE,u);
}
