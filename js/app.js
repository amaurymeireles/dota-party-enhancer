// ---------- idioma (PT-BR padrão, EN opcional; a escolha fica salva neste navegador) ----------
// t('texto em português',{var}) devolve o texto no idioma escolhido: o português é a chave e a tradução fica em I18N_EN
// (no <script> acima). Termos técnicos do Dota e o nome Dota Tools não são traduzidos: Skill Rating, Carry, Mid,
// Offlane, Core, GPM, XPM, MMR, nomes de rank e de heróis. Menus e títulos seguem o idioma escolhido.
const EN=I18N_EN.dict, EN_RX=I18N_EN.rx, LANG_KEY='dota-roles-lang';
let LANG=(()=>{try{return localStorage.getItem(LANG_KEY)==='en'?'en':'pt'}catch(e){return 'pt'}})();
const LOC=()=>LANG==='en'?'en-US':'pt-BR';
const fill=(s,v)=>v?s.replace(/\{(\w+)\}/g,(m,k)=>v[k]!=null?v[k]:m):s;
function t(s,v){return fill(LANG==='en'&&EN[s]!=null?EN[s]:s,v)}
// Plural: tn(n,'{n} partida','{n} partidas'); {n} sai formatado no idioma.
const tn=(n,one,many,v)=>t(n===1?one:many,{...v,n:Number(n).toLocaleString(LOC())});
// Mensagens que o Worker devolve (sempre em português): tradução exata ou por padrão (I18N_EN.rx).
function tw(s){
  if(LANG!=='en'||!s) return s; s=String(s);
  if(EN[s]!=null) return EN[s];
  for(const [re,f] of EN_RX){const m=s.match(re);if(m)return f(m,tw)}
  return s;
}
// Objeto cujos textos saem traduzidos na leitura (POS[1], SVC_TXT.ok…).
// Ordinal: 1ª/1º em português, 1st em inglês.
const ord=(n,g)=>LANG==='en'?n+(({1:'st',2:'nd',3:'rd'})[[11,12,13].includes(n%100)?0:n%10]||'th'):n+(g==='m'?'º':'ª');
const trObj=o=>new Proxy(o,{get:(x,k)=>typeof x[k]==='string'?t(x[k]):x[k]});
// Textos fixos do HTML: traduzidos pelo conteúdo (innerHTML ou texto) e atributos, guardando o original para voltar.
// As áreas preenchidas pelo JavaScript ficam de fora (já usam t()).
const I18N_SKIP='script,style,#roster,#dots,#count,#progLabel,#progEta,#status,#board,#total,#alts,#matrix,#stats,#rvFilter,#rvSum,#rvMsg,#rvRows,#rdView,#editor,#edMsg,#drRoot,#ugrid,#uNote,#utip,#uCount,#uAt,#uDayPct,#abWeights,#abScale,#abPref,#abConf,#clog,#rotX,#synX,#tokWarn,#sync,[data-svc],[data-ver],[data-lang],[data-ab]';
const I18N_ATTR=['title','aria-label','placeholder','alt'];
const i18nOrig=new WeakMap();
const norm=s=>String(s).replace(/\s+/g,' ').trim();
function trStatic(el){
  let o=i18nOrig.get(el);
  if(!o){o={html:el.innerHTML,attr:{}};for(const a of I18N_ATTR)if(el.hasAttribute(a))o.attr[a]=el.getAttribute(a);i18nOrig.set(el,o)}
  for(const a in o.attr){const k=norm(o.attr[a]);el.setAttribute(a,LANG==='en'&&EN[k]!=null?EN[k]:o.attr[a])}
  if(el.matches(I18N_SKIP)) return;
  const k=norm(o.html);
  if(EN[k]!=null){el.innerHTML=LANG==='en'?EN[k]:o.html;return}
  for(const n of [...el.childNodes]){
    if(n.nodeType===1) trStatic(n);
    else if(n.nodeType===3){
      let ot=i18nOrig.get(n); if(ot==null){ot=n.data;i18nOrig.set(n,ot)}
      const tk=norm(ot); if(!tk||EN[tk]==null) continue;
      n.data=LANG==='en'?ot.match(/^\s*/)[0]+EN[tk]+ot.match(/\s*$/)[0]:ot;
    }
  }
}
const POS=trObj({1:'Carry',2:'Mid',3:'Offlane',4:'Suporte 4',5:'Suporte 5'});
const PREF_W=[1,.85,.6,.25,0];
const IMPACT={1:1,2:1,3:.75,4:.45,5:.3};
const MEDALS=['','Herald','Guardian','Crusader','Archon','Legend','Ancient','Divine','Immortal'];
const API='https://api.opendota.com/api';
const STORE='dota-roles-v2', CACHE='dota-roles-cache:';
const TTL=6*3600e3, NAME_TTL=24*3600e3, OFFSET=76561197960265728n;

// Lista padrão de jogadores (base de segurança). A lista em uso fica no banco D1 do Worker e é
// editada por qualquer pessoa em "Gerenciar jogadores". Se o banco estiver vazio (por exemplo, após
// `DELETE FROM players;` no console do D1), o app recria a lista a partir daqui.
const DEFAULT_PLAYERS=[
 {name:'Alef',prefs:[1,3,2,4,5],accounts:[
   {url:'https://steamcommunity.com/id/maybemeaning/'},
   {url:'https://steamcommunity.com/profiles/76561198336088202/'},
   {url:'https://steamcommunity.com/profiles/76561198057147682/'}]},
 {name:'Amaury',prefs:[4,3,2,5,1],accounts:[{url:'https://steamcommunity.com/profiles/76561198087424639/'}]},
 {name:'Atleta',prefs:[5,1,4,3,2],accounts:[{url:'https://steamcommunity.com/profiles/76561198036234287/'}]},
 {name:'Bernardo',prefs:[4,5,2,3,1],accounts:[{url:'https://steamcommunity.com/profiles/76561198070067697/'}]},
 {name:'Daniel',prefs:null,accounts:[{url:'https://steamcommunity.com/profiles/76561198094572313/'}]},
 {name:'Fred',prefs:null,accounts:[{url:'https://steamcommunity.com/profiles/76561198051125930/'}]},
 {name:'Lua',prefs:[5,4,3,1,2],accounts:[{url:'https://steamcommunity.com/profiles/76561198149527799/'}]},
 {name:'Mainarti',prefs:[2,4,5,1,3],accounts:[{url:'https://steamcommunity.com/id/titiomainarti/'}]},
 {name:'Mario',prefs:[3,4,2,5,1],accounts:[{url:'https://steamcommunity.com/id/astopho/'}]},
 {name:'Olavo',prefs:[5,4,3,2,1],accounts:[{url:'https://steamcommunity.com/id/olavohaase/'}]},
 {name:'Thales',prefs:[4,1,2,3,5],accounts:[{url:'https://steamcommunity.com/id/SpaceAndroid2/'}]},
 {name:'Zanadreis',prefs:[2,4,5,3,1],accounts:[{url:'https://steamcommunity.com/id/zanadreis/'}]}
];
// Versão do app: atualizada a cada mudança publicada (MAJOR.MINOR.PATCH) e mostrada no rodapé.
const APP_VERSION='2.39.3', APP_DATE='2026-12-05';
// Configuração (só pelo código-fonte)
const STEAM_PROXY='https://steam-proxy.amaurymeireles.workers.dev'; // Cloudflare Worker em worker/steam-proxy.js
const OPENDOTA_KEY=''; // opcional; a página é pública, então qualquer chave aqui fica visível
const DEFAULT_SETTINGS={w:{pref:35,perf:25,exp:20,rank:10,rot:10,syn:10},days:90,limit:100,ranked:true,rot:false,syn:false};

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
const clone=o=>JSON.parse(JSON.stringify(o));
const uid=()=>Math.random().toString(36).slice(2,9);
const load=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const to32=id64=>Number(BigInt(id64)-OFFSET);
const to64=id32=>String(BigInt(id32)+OFFSET);

function parseAccount(s){
  s=String(s||'').trim(); if(!s) return null; let m;
  if(/^\d{1,10}$/.test(s)) return {id:Number(s)};
  if(/^7656119\d{10}$/.test(s)) return {id:to32(s)};
  if(m=s.match(/profiles\/(7656119\d{10})/)) return {id:to32(m[1])};
  if(m=s.match(/(?:dotabuff\.com|opendota\.com|stratz\.com)\/players\/(\d+)/)) return {id:Number(m[1])};
  if(m=s.match(/\/id\/([^\/?#]+)/)) return {vanity:m[1]};
  return null;
}
function mkAccount(a,prev){
  const r=parseAccount(a.url)||{};
  const keep=prev&&prev.url===a.url?prev:null;
  return {url:a.url||'',accountId:r.id??keep?.accountId??a.accountId??null,
    persona:keep?.persona??a.persona??'',avatar:keep?.avatar??a.avatar??'',nameAt:keep?.nameAt??a.nameAt??0,failed:false};
}
// Normaliza um link de perfil da Steam; devolve null se não for um.
function steamUrl(s){
  const m=String(s||'').trim().match(/^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(id|profiles)\/([^\/?#\s]+)/i);
  if(!m) return null;
  if(m[1].toLowerCase()==='profiles'&&!/^7656119\d{10}$/.test(m[2])) return null;
  return `https://steamcommunity.com/${m[1].toLowerCase()}/${m[2]}/`;
}
const shortAcc=u=>{const m=String(u).match(/\/(id|profiles)\/([^\/]+)/);return m?(m[1]==='id'?m[2]:'…'+m[2].slice(-5)):u};
const slug=n=>String(n).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,30)||uid();
const byName=(a,b)=>a.name.localeCompare(b.name,'pt-BR');
const vetosOf=X=>(Array.isArray(X)?[...new Set(X.map(Number).filter(n=>n>=1&&n<=5))].slice(0,2):[]);
const normPlayers=list=>list.map(p=>({id:p.id||slug(p.name),name:p.name,prefs:p.prefs&&p.prefs.length===5?p.prefs:null,vetos:vetosOf(p.vetos),accounts:(p.accounts||[]).map(a=>mkAccount(a))}));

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
  if(!('gc' in j)) Object.assign(D2,{st:'unk',txt:'Indisponível',msg:'O Worker publicado ainda não tem a rota /dota2. Publique o código atual de worker/steam-proxy.js.'});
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
  const prm={project:FIELDS}; if(days) prm.date=days; if(limit) prm.limit=limit; if(state.settings.ranked) prm.lobby_type=7;
  let matches=await api(`/players/${id}/matches`,prm);
  let source='matches';
  if(matches.length&&matches.every(m=>m.gold_per_min==null&&m.last_hits==null)){
    const cut=days?Date.now()/1e3-days*86400:0;
    matches=(await api(`/players/${id}/recentMatches`)).filter(m=>m.start_time>=cut&&(!state.settings.ranked||m.lobby_type===7)); source='recent';
  }
  if(!acc.persona&&prof.profile){acc.persona=prof.profile.personaname||'';acc.avatar=prof.profile.avatarmedium||acc.avatar;acc.nameAt=Date.now();persist()}
  const out={at:Date.now(),source,rank_tier:prof.rank_tier??null,leaderboard:prof.leaderboard_rank??null,
    matches:matches.map(m=>FIELDS.map(f=>m[f]??null))};
  cacheSave(key,out); return out;
}

const periodTxt=()=>{const d=state.settings.days;return !d?t('no histórico todo'):d===180?t('em 6 meses'):d%365===0?tn(d/365,'em {n} ano','em {n} anos'):t('em {n} dias',{n:d})};
// ---------- análise (posição estimada pelas estatísticas do OpenDota) ----------
// ---------- referências de desempenho por herói ----------
// Lista de heróis do OpenDota (id → [slug, nome]), guardada no navegador; usada nos ícones do Match Review.
let HEROES=load('dota-roles-heroes',{}).names?load('dota-roles-heroes',{}):{names:null};
function saveHeroes(list){
  const names={}; for(const h of list) if(h&&h.id&&h.name) names[h.id]=[String(h.name).replace('npc_dota_hero_',''),h.localized_name||''];
  HEROES={at:Date.now(),ids:list.map(h=>h.id).filter(Boolean),names}; save('dota-roles-heroes',HEROES); return HEROES;
}
const heroIcon=slug=>`https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/${encodeURIComponent(slug)}.png`;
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
    let heroes=load('dota-roles-heroes',null);
    if(!heroes||Date.now()-heroes.at>BENCH_TTL){heroes=saveHeroes(await api('/heroes'))}
    let todo=heroes.ids.filter(h=>!isFresh(h));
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
function matchMetrics(r){
  const b=BENCH[r.hero]; if(!b||!r.dur||r.dur<MIN_DUR) return null;
  const mins=r.dur/60;
  const c={farm:avgN([pct(b.gpm,r.gpm),pct(b.lhpm,r.lh!=null?r.lh/mins:null)]), xp:pct(b.xpm,r.xpm),
    fight:avgN([pct(b.kpm,r.k!=null?r.k/mins:null),pct(b.hdpm,r.hd!=null?r.hd/mins:null)]), push:pct(b.td,r.td),
    heal:b.hhpm&&b.hhpm.length&&b.hhpm[b.hhpm.length-1][1]>1?pct(b.hhpm,r.hh!=null?r.hh/mins:null):null};
  const W=COMP_W[r.pos]; let s=0,w=0;
  for(const k of ['farm','xp','fight','push']) if(W[k]&&c[k]!=null){s+=W[k]*c[k];w+=W[k]}
  if(!w) return null;
  c.score=s/w; return c;
}
// Média robusta: com 10+ partidas, descarta os 10% extremos de cada lado (partidas atípicas).
function robust(a){
  if(!a.length) return null;
  const v=a.slice().sort((x,y)=>x-y), cut=a.length>=10?Math.floor(a.length*.1):0, m=v.slice(cut,v.length-cut);
  return m.reduce((s,x)=>s+x,0)/m.length;
}
const toScale=m=>Math.max(0,Math.min(100,50+(m-.5)*125)); // percentil médio .5 → 50, .7 → 75, .82 → 90
function grade(n){return n>=90?'S':n>=80?'A':n>=70?'B':n>=60?'C':n>=50?'D':'F'}
// Classes: cor + estilo do selo (classe .g{X}), sem repetir as cores das posições (--p1..--p5).
// S diamante · A ouro metálico · B contorno dourado metálico · C contorno prata metálico · D contorno cobre metálico · F tracejado.
const GRADE_C={S:'#a8e6ff',A:'#f2c53d',B:'#f0c93c',C:'#c4ccd6',D:'#d98c5f',F:'#7d8695'};
const SHRINK_K=8, NEW_POS_PENALTY=.04, CONF_K=10, WR_K=10;
// Gera os três indicadores por posição (Skill Rating, Confidence, Win Contribution) e o radar.
function rate(an){
  if(!an) return null;
  const by={1:[],2:[],3:[],4:[],5:[]};
  for(const r of an.recs){ r.m=matchMetrics(r); if(r.pos) by[r.pos].push(r) }
  const scored=an.recs.filter(r=>r.m&&r.pos);
  const overall=scored.length?robust(scored.map(r=>r.m.score)):.5;
  const pos={};
  for(const p of [1,2,3,4,5]){
    const all=by[p], sc=all.filter(r=>r.m).map(r=>r.m.score), n=sc.length, g=all.length, w=all.reduce((s,r)=>s+r.win,0);
    // Encolhimento bayesiano: com poucas partidas, a nota se aproxima do nível geral do jogador
    // (um pouco abaixo, pela falta de experiência na posição).
    const prior=overall-NEW_POS_PENALTY, m=n?(n*robust(sc)+SHRINK_K*prior)/(n+SHRINK_K):prior;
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
// Insígnia original do app para o rank (cor por faixa + estrelas); não usa a arte oficial do jogo.
const TIER_C=['#5b6573','#9a7b55','#8fa0ad','#4fae7f','#3d8fd8','#33b8a8','#d1a93a','#9f8cf0','#e0553a'];
function medal(tr,lb){
  const tier=tr?Math.floor(tr/10):0, star=tr?tr%10:0, c=TIER_C[Math.min(tier,8)], name=tier?MEDALS[tier]:t('Sem rank');
  const L=tier?name[0]:'?';
  const hex=(r)=>[0,1,2,3,4,5].map(k=>{const a=Math.PI/3*k-Math.PI/2;return `${(24+r*Math.cos(a)).toFixed(1)},${(24+r*Math.sin(a)).toFixed(1)}`}).join(' ');
  const svg=`<svg viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="mg${tier}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".55"/></linearGradient></defs><polygon points="${hex(22)}" fill="url(#mg${tier})"/><polygon points="${hex(16.5)}" fill="#12161c" stroke="${c}" stroke-width="1.2" stroke-opacity=".6"/><text x="24" y="24" dy=".36em" text-anchor="middle" font-family="Barlow Condensed,Arial Narrow,sans-serif" font-weight="700" font-size="17" fill="${c}">${L}</text></svg>`;
  const stars=tier&&tier<8?`<span class="stars">${[1,2,3,4,5].map(k=>`<i class="${k<=star?'on':''}"></i>`).join('')}</span>`:tier>=8&&lb?`<small>${t('#{lb} no ranking',{lb})}</small>`:'';
  return `<span class="medal" style="--mc:${c}" title="${esc(rankName(tr,lb))}"><span class="mt"><b>${esc(name)}</b>${stars}</span>${svg}</span>`;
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
  return {total:skill+prefPts+rotPts,skill,pref,prefPts,rotPts,conf:sk?sk.conf:0,g:sk?sk.g:0,n:sk?sk.n:0,winc:sk?sk.winc:null};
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

// ---------- roster ----------
const selected=()=>state.players.filter(p=>state.sel[p.id]);
const accIdx=p=>Math.min(state.acc[p.id]||0,Math.max(0,p.accounts.length-1));
const activeAcc=p=>p.accounts[accIdx(p)];
// Bloco de carregamento (skeleton). Use sempre que um dado ainda não chegou.
const SK=(w='100%',h=12,r=6,blk)=>`<span class="sk${blk?' blk':''}" style="width:${w};height:${h}px;border-radius:${r}px" aria-hidden="true"></span>`;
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
  const prm={limit:STREAK_N,project:['start_time','radiant_win','player_slot']}; if(ranked) prm.lobby_type=7;
  const list=(await api(`/players/${a.accountId}/matches`,prm)).sort((x,y)=>y.start_time-x.start_time);
  // conta a sequência a partir da partida mais recente: vitórias (n) ou derrotas (l); só uma delas passa de 0
  const won=m=>m.radiant_win==null?null:(m.player_slot<128)===m.radiant_win, first=list.length?won(list[0]):null;
  let s=0; if(first!=null) for(const m of list){if(won(m)!==first) break; s++}
  const n=first===true?s:0, l=first===false?s:0;
  STREAK[k]={at:Date.now(),n,l,more:s>=STREAK_N&&list.length>=STREAK_N,last:list[0]?.start_time||null,r:ranked};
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
  for(const p of okIds){data[p.id].an=analyze(data[p.id].raw);data[p.id].rt=rate(data[p.id].an)}
  if(state.settings.rot){progLabel(t('Lendo o histórico do rodízio…'));await loadHistory(true);if(stale())return}
  running=false; progEnd();
  const errs=ps.filter(p=>data[p.id]?.status!=='ok').length;
    setStatus(errs?tn(errs,'{n} jogador sem dados: usando só preferência para ele.','{n} jogadores sem dados: usando só preferência para eles.'):benchMissing?t('Referências de desempenho: {ok} de {n} heróis prontos. O restante está sendo baixado em segundo plano e entra no próximo cálculo; até lá, essas partidas contam só para jogos e vitórias.',{ok:bench.total-benchMissing,n:bench.total}):t('Dados atualizados ({s}).',{s:'OpenDota'}),!!errs);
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
const gradeChip=n=>{const g=grade(n);return `<span class="gr g${g}" style="--gc:${GRADE_C[g]}">${g}</span>`};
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
      <dl class="kv"><dt>${t('Confiança')}</dt><dd>—</dd><dt>${t('Preferência')}</dt><dd>—</dd><dt>${t('Jogos')}</dt><dd>—</dd></dl><div class="tags"><span>${t('completada no matchmaking')}</span></div></div>`;
    const p=ps[i], sc=scores[i][r], rk=p.prefs?p.prefs.indexOf(r)+1:null, g=grade(sc.skill);
    const tags=[p.lock?`<span>${t('fixado')}</span>`:'', last.def&&last.def[i]>=.2?`<span class="rot">${t('prioridade de rodízio')}</span>`:''].join('');
    return `<div class="slot fresh t${g}" style="--c:var(--p${r});--gc:${GRADE_C[g]};--d:${(r-1)*.08}s"><span class="pos">Pos ${r} · ${POS[r]}</span><span class="who" title="${esc(p.name)}">${esc(p.name)}</span>
      <div class="rt" title="${t('Skill Rating {v} de 100 · classe {g}',{v:Math.round(sc.skill),g})}"><b data-v="${Math.round(sc.skill)}">${Math.round(sc.skill)}</b>${gradeChip(sc.skill)}</div>
      ${skBar(sc.skill)}
      <dl class="kv"><dt>${t('Confiança')}</dt><dd>${confBars(sc.conf)}${confShort(sc.conf)}</dd>
        <dt>${t('Preferência')}</dt><dd>${rk?ord(rk):t('a definir')}</dd>
        <dt>${t('Jogos')}</dt><dd>${sc.g?nf(sc.g):t('nenhum')}</dd></dl>
      <div class="tags">${tags}</div></div>`;
  }).join('');
  countUp($('board'));
  const CP={1:'Carry',2:'Mid',3:'Off',4:'Sup 4',5:'Sup 5'};
  const txt=best.a.map((r,i)=>({r,n:ps[i].name})).sort((a,b)=>a.r-b.r).map(x=>`${CP[x.r]} - ${x.n}`).join('\n');
  const teamSkill=best.a.reduce((s,r,i)=>s+scores[i][r].skill,0)/ps.length;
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
  const tg=grade(teamSkill), cpI='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>', okI='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  $('total').innerHTML=`<div class="tm fresh t${tg}" style="--gc:${GRADE_C[tg]};--d:.45s"><div class="tmr"><span class="lbl">${t('Skill médio do time')}</span>
      <div class="rt" title="${t('Média de {v} de 100 · classe {g}',{v:Math.round(teamSkill),g:tg})}"><b data-v="${Math.round(teamSkill)}">${Math.round(teamSkill)}</b>${gradeChip(teamSkill)}</div>${skBar(teamSkill)}</div>
    <div class="tma"><button class="btn sm cp" id="copyRes"><span class="ci">${cpI}<svg class="ck" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span class="cl"><span>${t('Copiar')}</span><span aria-hidden="true">${t('Copiado')}</span></span><span class="srh" id="copyLive" aria-live="polite"></span></button><button type="button" class="btn sm drgo" id="drGo" style="--hold:${DR_HOLD_MS}ms" aria-label="${t('Escolher composição: segure para abrir o Assistente de Seleção com estes jogadores.')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h6v7H4zM14 13h6v7h-6z"/><path d="M14 4h6v5h-6zM4 15h6v5H4z" opacity=".6"/></svg><span class="hl"><span>${t('Escolher composição')}</span><span aria-hidden="true">${t('Segurando…')}</span><span aria-hidden="true">${t('Segure até completar')}</span></span><i class="fill" aria-hidden="true"></i></button>${state.settings.rot?`<button class="btn sm cf${last.confirmed?' ok':''}" id="confirmRes" ${last.confirmed?'disabled':''}>${okI}<span>${last.confirmed?t('Composição confirmada ✓'):t('Confirmar composição')}</span></button>`:''}<span class="mute" id="copyMsg" aria-live="polite"></span></div></div>${synHtml}`;
  countUp($('total'));
  holdButton($('drGo'),DR_HOLD_MS,drFromRoles);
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
    const tip=t('Skill {s} ({g}) · {r} no grupo · Confiança {c}% ({n} partidas avaliadas) · Preferência {p}',{s:Math.round(s.skill),g:grade(s.skill),r:ord(groupRank[i][r],'m'),c:Math.round(s.conf*100),n:s.n,p:(s.prefPts>=0?'+':'')+Math.round(s.prefPts)})+(s.rotPts?' · '+t('Rodízio +{v}',{v:Math.round(s.rotPts)}):'')+' · '+t('Pontuação na distribuição {v}',{v:Math.round(s.total)});
    const g=grade(s.skill), top=Math.round(s.skill)===colTop[r];
    return `<td class="${sol[last.pick||0].a[i]===r?'best':''}${top?' top':''}" style="--gc:${GRADE_C[g]};--a:${Math.round(6+s.skill*.2)}%;--c:var(--p${r})" title="${tip}">${top?`<svg class="star" viewBox="0 0 24 24" role="img" aria-label="${t('Maior nota da posição')}"><title>${t('Maior nota da posição')}</title><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>`:''}<span class="mc"><b>${Math.round(s.skill)}</b>${gradeChip(s.skill)}</span></td>`}).join('')}</tr>`).join('')+'</tbody>';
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
    else if(d.status==='err') body=`<p class="err">${esc(d.msg)}</p>`;
    else if(d.status==='ok'){
      const an=d.an, raw=d.raw, rt=d.rt;
      const wrp=Math.round(an.wr*100);
      const facts=[`<span><b>${nf(an.tot)}</b> ${tn(an.tot,'partida','partidas')} ${periodTxt()}</span>`,`<span><b>${nf(rt.scoredN)}</b> ${tn(rt.scoredN,'avaliada','avaliadas')}</span>`,an.tot?`<span class="${wrp>=50?'up':'dn'}">${t('{p}% vitórias',{p:wrp})}</span>`:''].join('');
      const notes=[an.unk?t('{n} sem lane (posição estimada)',{n:an.unk}):'',raw.source==='recent'?t('só últimas 20'):'',raw.truncated?t('limitado às 3.000 mais recentes'):''].filter(Boolean).join(' · ');
      const meta=`<div class="facts">${facts}</div><p class="meta">${notes}</p>`;
      const bestR=an.tot?[1,2,3,4,5].reduce((b,r)=>rt.pos[r].skill>rt.pos[b].skill?r:b,1):0;
      const table=an.tot?`<table class="pt"><tr><th>Pos</th><th>${t('Jogos')}</th><th title="${t('Skill Rating: 0–100 contra quem joga o mesmo herói (50 = típico)')}">Skill</th><th title="${t('Confiança da nota, pelo número de partidas avaliadas')}">${t('Conf.')}</th><th title="${t('Contribuição para vitórias: taxa de vitória ajustada para poucas partidas')}">${t('Vit. aj.')}</th></tr>${[1,2,3,4,5].map(r=>{const s=rt.pos[r];return `<tr style="--c:var(--p${r});--gc:${GRADE_C[grade(s.skill)]}"${r===bestR?` class="top" title="${t('Melhor posição')}"`:''}><td><span class="pn">${POS[r]}</span></td><td>${nf(s.g)}</td><td><span class="sv"><b>${Math.round(s.skill)}</b>${gradeChip(s.skill)}<i style="--v:${Math.round(s.skill)}%"></i></span></td><td>${confBars(s.conf)}</td><td>${Math.round(s.winc*100)}%</td></tr>`}).join('')}</table>`:`<p class="mute">${t('Sem partidas no período (perfil privado ou inativo). Skill fica em 50 com confiança zero.')}</p>`;
      const radar=rt.scoredN?`<div class="radar">${radarSVG(rt.radar)}<small>${t('Perfil em todas as partidas avaliadas.')} ${rt.radar.Supporting==null?t('Supporting: sem dados suficientes (visão não está disponível; só cura é medida).'):t('Supporting mede só cura.')}</small></div>`:'';
      body=meta+`<div class="stbody"><div>${table}</div>${radar}</div>`;
    }
    const av=a?.avatar?`<img src="${esc(a.avatar)}" alt="" loading="lazy">`:esc(p.name.slice(0,1).toUpperCase());
    return `<div class="card st"><div class="sth"><span class="av">${av}</span><div class="nm"><b title="${esc(p.name)}">${esc(p.name)}</b><small>${esc(a?.persona||'')}</small></div>${d.raw&&d.accId===a?.accountId?medal(d.raw.rank_tier,d.raw.leaderboard):''}</div><div class="links">${links}</div>${body}</div>`;
  }).join('');
}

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
    if(!Array.isArray(j.rows)) throw Object.assign(new Error(t('Worker desatualizado: publique o código novo de worker/steam-proxy.js')),{old:true});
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

// ---------- Match Review ----------
// Partidas ranqueadas dos últimos 14 dias de todas as contas do grupo (a Valve guarda os replays por cerca de 2 semanas), sem duplicar (chave: Match Id).
// O navegador busca no OpenDota (1 chamada por conta) e envia ao Worker, que guarda o histórico do grupo no D1.
// Formato de cada partida (igual ao do Worker): [match_id, início (s), radiant venceu 0/1, nível médio (rank_tier) | null, [[account_id, radiant 0/1, hero_id | null, posição 1-5 | null], ...]]
// Jogadores de fora do grupo no time do grupo entram com account_id negativo (-1 a -10, pelo slot na partida): a conta deles não é guardada.
const RV_DAYS=14, RV_KEY='dota-roles-review', RV_AVG_PER_RUN=10, RV_POS_PER_RUN=10;
var rv={remote:null,local:[],err:'',old:false,busy:false,msg:'',at:0,avgTried:new Set(),req:new Set()};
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
    for(const p of m[4]){const x=o[4].find(x=>x[0]===p[0]); if(!x) o[4].push(p.slice()); else{if(x[2]==null&&p[2]!=null) x[2]=p[2]; if(x[3]==null&&p[3]!=null) x[3]=p[3]}}
  }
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
    return `<li class="${o?'':'none'}" style="--c:var(--p${k})"><span class="n">${k}</span><span class="lb">${POS[k]}<small>${o?tn(o.g,'{n} jogo','{n} jogos'):t('sem jogos')}</small></span><span class="rvbar" style="--v:${v??0};--bc:${v==null?'transparent':v>=50?'var(--good)':'#ff8a78'}"><i></i></span><span class="v">${v==null?'—':v+'%'}</span></li>`}).join('')}</ol></section>`;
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
function rvHeroHTML(h){
  if(h==null) return `<i class="hx nd" title="${t('Herói ainda não buscado. Clique em Atualizar.')}">?</i>`;
  const n=HEROES.names&&HEROES.names[h];
  if(!n) return HEROES.names||HEROES.failed?`<i class="hx nd" title="${t('Herói desconhecido')}">?</i>`:SK('34px',20,5);
  return `<img class="hx" src="${heroIcon(n[0])}" alt="${esc(n[1])}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'hx nd',textContent:'?',title:this.alt}))">`;
}
// Ícone genérico de perfil para quem jogou no time do grupo sem ser do grupo.
const RV_USER='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4 20.5c.6-4 3.9-6.5 8-6.5s7.4 2.5 8 6.5z"/></svg>';
// Quem aparece no card: os jogadores do grupo e, nos times em que o grupo jogou, quem é de fora (com o herói).
// Partida analisada (alguma posição conhecida): ordena por posição, 1 a 5 (em partidas divididas, primeiro o lado do primeiro
// jogador do grupo). Sem posição nenhuma, mantém a ordem em que os jogadores foram guardados.
function rvLineup(m,accs){
  const sides=new Set(m[4].filter(p=>accs.has(p[0])).map(p=>p[1]));
  const list=m[4].filter(p=>accs.has(p[0])||(p[0]<0&&sides.has(p[1])));
  if(!list.some(p=>p[3]!=null)) return list;
  const first=list.find(p=>accs.has(p[0]))[1];
  return list.map((p,i)=>({p,i})).sort((a,b)=>(a.p[1]!==first)-(b.p[1]!==first)||(a.p[3]??9)-(b.p[3]??9)||a.i-b.i).map(x=>x.p);
}
function rvCard({m,who,r,sel},accs){
  const [id,start,,avg]=m;
  const nm=x=>x.a.persona||x.p.name;
  const ppl=rvLineup(m,accs).map(([acc,,h,pos])=>{const x=accs.get(acc), hn=h!=null&&HEROES.names&&HEROES.names[h]?HEROES.names[h][1]:'';
    const c=pos!=null?` style="--c:var(--p${pos})"`:'', pl=pos!=null?`Pos ${pos} · ${POS[pos]}`:t('Posição desconhecida');
    if(!x) return `<div class="rvpl ext${sel?' dim':''}"${c} title="${esc(t('Jogador de fora do grupo')+(hn?' · '+hn:'')+' · '+pl)}"><div class="rvph">${rvHeroHTML(h)}</div><div class="rvwho"><i class="av" role="img" aria-label="${esc(t('Jogador de fora do grupo')+' · '+pl)}">${RV_USER}</i><span class="rvnm">${t('Aleatório')}</span></div></div>`;
    return `<div class="rvpl${sel&&!sel.has(acc)?' dim':''}"${c} title="${esc(x.p.name+(x.a.persona&&x.a.persona!==x.p.name?` (${x.a.persona})`:'')+(hn?' · '+hn:'')+' · '+pl)}"><div class="rvph">${rvHeroHTML(h)}</div><div class="rvwho">${x.a.avatar?`<img class="av" src="${esc(x.a.avatar)}" alt="${esc(nm(x)+' · '+pl)}" loading="lazy">`:`<i class="av" role="img" aria-label="${esc(nm(x)+' · '+pl)}">${esc(nm(x).slice(0,1).toUpperCase())}</i>`}<span class="rvnm">${esc(nm(x))}</span></div></div>`}).join('');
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
  $('rvRows').innerHTML=days.map(g=>{const w=g.list.filter(x=>x.r==='w').length, l=g.list.filter(x=>x.r==='l').length;
    return `<h3 class="rvday">${esc(g.label)} <span>${tn(g.list.length,'{n} partida','{n} partidas')}</span><span class="rec" aria-label="${t('{w} vitórias e {l} derrotas',{w,l})}"><span class="w">${w}${t('V')}</span> · <span class="l">${l}${t('D')}</span></span></h3><div class="rvg">${g.list.map(x=>rvCard(x,accs)).join('')}</div>`}).join('');
}
async function loadReviews(){
  try{const j=await workerGet('/reviews');
    if(!Array.isArray(j.rows)){rv.old=true;rv.remote=null}else{rv.old=false;rv.remote=rvFresh(j.rows);rv.at=rv.at||Date.now()}
    rv.err='';
  }catch(e){rv.err=e.message}
  renderReview();
}
async function refreshReviews(){
  if(rv.busy) return; rv.busy=true; rv.msg=''; renderReview();
  const say=t=>{rv.msg=t;renderReview()};
  try{
    if(state.players.some(p=>p.accounts.some(a=>a.accountId==null))){say(t('Conferindo as contas da Steam…'));await hydrate(false)}
    const accs=[...rvAccounts().keys()];
    if(!accs.length) throw new Error(t('Nenhuma conta do grupo tem ID da Steam resolvido. Confira os links em Jogadores.'));
    const got=[], fails=[]; let k=0;
    for(const acc of accs){
      say(t('Buscando partidas no OpenDota: conta {i} de {n}…',{i:++k,n:accs.length}));
      try{
        const list=await api(`/players/${acc}/matches`,{date:RV_DAYS,lobby_type:7,project:['match_id','start_time','radiant_win','player_slot','average_rank','hero_id']});
        for(const m of list||[]){
          if(!m.match_id||!(m.start_time>=rvCut())||m.radiant_win==null) continue;
          const avg=Number.isInteger(m.average_rank)&&m.average_rank>=10?m.average_rank:null;
          got.push([m.match_id,m.start_time,m.radiant_win?1:0,avg,[[acc,m.player_slot<128?1:0,Number.isInteger(m.hero_id)&&m.hero_id>0?m.hero_id:null]]]);
        }
      }catch(e){fails.push(rvAccounts().get(acc).p.name);if(e.rate){fails.push(...accs.slice(k).map(x=>rvAccounts().get(x).p.name));break}}
    }
    let all=rvMerge(rv.remote||[],rv.local,got).filter(m=>m[1]>=rvCut());
    // Nível médio que o OpenDota não trouxe na lista: calcula pelos ranks dos jogadores da partida (poucas por vez).
    const noAvg=all.filter(m=>m[3]==null&&!rv.avgTried.has(m[0])).slice(0,RV_AVG_PER_RUN);
    let n=0;
    for(const m of noAvg){
      say(t('Calculando o nível médio: partida {i} de {n}…',{i:++n,n:noAvg.length})); rv.avgTried.add(m[0]);
      try{const d=await api(`/matches/${m[0]}`);
        const t=Number.isInteger(d.average_rank)&&d.average_rank>=10?d.average_rank:tierFromMmr(avgN((d.players||[]).map(p=>mmr(p.rank_tier))));
        if(t){m[3]=t;const g=got.find(x=>x[0]===m[0]);if(g)g[3]=t;else got.push([m[0],m[1],m[2],t,m[4].filter(p=>p[0]>0).slice(0,1)])}
      }catch(e){if(e.rate)break}
    }
    // Posição de cada conta (OpenDota position_est) e quem completou o time sem ser do grupo: confere o /matches só das
    // partidas mais recentes ainda incompletas (sem posição ou com menos de 5 jogadores guardados no lado do grupo).
    // Se não analisada (has_parsed !== true), pede a análise (POST /request); a posição aparece na próxima visita.
    const fresh=rvMerge(got).filter(m=>m[1]>=rvCut());
    const grp=rvAccounts();
    const full=m=>{const sides=new Set(m[4].filter(p=>p[0]>0).map(p=>p[1]));return [...sides].every(sd=>m[4].filter(p=>p[1]===sd).length>=5)};
    const done=new Set(all.filter(m=>m[4].every(p=>p[3]!=null)&&full(m)).map(m=>m[0]));
    const needPos=fresh.filter(m=>!done.has(m[0])).slice(0,RV_POS_PER_RUN);
    const okPos=x=>Number.isInteger(x)&&x>=1&&x<=5?x:null;
    let np=0;
    for(const m of needPos){
      say(t('Conferindo posições: partida {i} de {n}…',{i:++np,n:needPos.length}));
      try{
        const d=await api(`/matches/${m[0]}`);
        const od=d&&d.od_data, parsed=!!(od&&od.has_parsed===true);
        const dp=(d.players||[]).filter(x=>Number.isInteger(x.player_slot));
        const rad=x=>x.player_slot<128?1:0, slot=x=>x.player_slot<128?x.player_slot+1:x.player_slot-127;
        // jogador do grupo na partida: pela conta ou, se o perfil for privado, pelo lado + herói
        const used=new Set();
        for(const p of m[4]){
          const x=dp.find(x=>x.account_id===p[0])||dp.find(x=>x.account_id==null&&rad(x)===p[1]&&p[2]!=null&&x.hero_id===p[2]&&!used.has(x));
          if(!x) continue; used.add(x);
          if(p[2]==null&&x.hero_id>0) p[2]=x.hero_id;
          if(parsed&&p[3]==null) p[3]=okPos(x.position_est);
        }
        // de fora do grupo, no mesmo time do grupo: guarda só o slot (como id negativo), o herói e a posição
        const sides=new Set(m[4].map(p=>p[1]));
        for(const x of dp){
          if(used.has(x)||!sides.has(rad(x))||(x.account_id!=null&&grp.has(x.account_id))) continue;
          m[4].push([-slot(x),rad(x),x.hero_id>0?x.hero_id:null,parsed?okPos(x.position_est):null]);
        }
        if(!parsed&&!rv.req.has(m[0])){
          // não analisada: pede a análise e marca como pedida nesta sessão para não repetir
          const t0=performance.now();
          try{await fetch(`${API}/request/${m[0]}`,{method:'POST'})}catch(e){}
          callDone(performance.now()-t0); odCount(); rv.req.add(m[0]);
        }
      }catch(e){if(e.rate)break}
    }
    // envia ao Worker só o que é novo ou mudou
    const known=new Map((rv.remote||[]).map(m=>[m[0],m]));
    const send=fresh.filter(m=>{const o=known.get(m[0]);return !o||(m[3]!=null&&o[3]==null)||m[4].some(p=>{const x=o[4].find(x=>x[0]===p[0]);return !x||(p[2]!=null&&x[2]==null)||(p[3]!=null&&x[3]==null)})});
    rv.local=rvMerge(rv.local,fresh).filter(m=>m[1]>=rvCut()); save(RV_KEY,rv.local);
    let saveErr='';
    if(send.length&&!rv.old){
      try{const t0=performance.now(); let r,j;
        try{r=await fetch(WORKER+'/reviews',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({matches:send})});j=await r.json().catch(()=>({}))}finally{callDone(performance.now()-t0)}
        if(!r.ok) throw new Error(tw(j.error)||t('Worker respondeu {s}',{s:r.status}));
        if(j.saved==null) rv.old=true;
      }catch(e){saveErr=e.message}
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

// ---------- Usage ----------
const LIMITS={steam:100000,req:100000,d1r:5000000,d1w:100000,od:2000};
const nf=n=>Number(n||0).toLocaleString(LOC());
const ICONS={
  steam:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="15" cy="10" r="2.5"/><path d="M5 14.5l6 2.5"/><circle cx="10.5" cy="16.5" r="1.5"/></svg>',
  cf:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18h10.5a3.5 3.5 0 0 0 .4-7A6 6 0 0 0 6.3 10 4 4 0 0 0 7 18z"/></svg>',
  db:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/></svg>',
  od:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/></svg>',
  ai:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h4"/></svg>'};
const usage={data:null,err:'',timer:null,tick:null,at:0};
function status(pct){return pct==null?['st-na',t('Indisponível')]:pct<.5?['st-ok',t('Tranquilo')]:pct<.8?['st-warn',t('Atenção')]:['st-bad',t('Crítico')]}
function meter(v,lim,unit,small){
  const pct=v==null?null:Math.min(1,v/lim);
  const c=pct==null?'var(--line2)':pct<.5?'var(--good)':pct<.8?'var(--warn)':'#ff6b57';
  return `<div class="met${small?' small':''}"><div class="v"><b>${v==null?'—':nf(v)}</b><span>${t('de {n} {u}',{n:nf(lim),u:t(unit)})}</span><em>${pct==null?'':(pct*100).toLocaleString(LOC(),{maximumFractionDigits:pct<.01?2:1})+'%'}</em></div><div class="bar2"><i style="width:${pct==null?0:Math.max(pct*100,.5)}%;--c:${c}"></i></div></div>`;
}
const WD=trObj(['dom','seg','ter','qua','qui','sex','sáb']);
function hist(series,unit){ // series: [{day,v}] últimos 7 dias UTC, o último é hoje
  if(!series.length) return '';
  const max=Math.max(1,...series.map(x=>x.v));
  return `<div class="hist"><span class="cap">${t('Últimos 7 dias')}</span><div class="bars">${series.map((x,i)=>`<span class="${i===series.length-1?'today':''}" style="height:${Math.max(4,x.v/max*100)}%" data-tip="${t('{d}/{m}',{d:x.day.slice(8,10),m:x.day.slice(5,7)})}: ${nf(x.v)} ${t(unit)}"></span>`).join('')}</div><div class="days">${series.map((x,i)=>`<span>${i===series.length-1?t('hoje'):WD[new Date(x.day+'T12:00:00Z').getUTCDay()]}</span>`).join('')}</div></div>`;
}
function last7(get){const out=[];for(let k=6;k>=0;k--){const d=utcDay(Date.now()-k*864e5);out.push({day:d,v:get(d)||0})}return out}
function card(key,icon,title,sub,pct,body,src,st){
  const [cls,lab]=st||status(pct);
  return `<article class="uc"><header><span class="lg">${icon}</span><div><h3>${title}</h3><small>${sub}</small></div><span class="st-pill ${cls}"><i></i>${lab}</span></header>${body}<p class="src">${src}</p></article>`;
}
function usageSkeleton(){
  return Array.from({length:6},()=>`<article class="uc loading" aria-hidden="true"><header><span class="lg">${SK('100%',34,10,1)}</span><div style="flex:1;display:grid;gap:6px">${SK('60%',18)}${SK('40%',12)}</div>${SK('86px',24,999)}</header>
    <div style="display:grid;gap:8px">${SK('55%',32,8)}${SK('100%',8,8)}</div><div class="bars">${[40,55,30,65,45,70,90].map(h=>SK('100%',Math.round(h*.54),4)).join('')}</div>${SK('80%',12)}</article>`).join('');
}
// dota2.ai: não há limite diário publicado; o que importa é o limite por intervalo (o site responde 429).
// O status mostra "Limite atingido" se o Worker recebeu algum 429 hoje.
function aiCard(td,H,d,na){
  const sub=t('Relatórios da Análise de Partidas');
  const src=t('API pública e gratuita, sem chave. O site limita os pedidos por IP em intervalos curtos (cerca de 5 relatórios a cada 10 minutos, segundo terceiros) e não publica limite diário. Relatórios guardados não chamam o dota2.ai de novo.');
  if(na) return card('ai',ICONS.ai,'dota2.ai',sub,null,na,src);
  if(td.d2rv===undefined) return card('ai',ICONS.ai,'dota2.ai',sub,null,`<p class="warn" style="margin:0">${t('O Worker publicado ainda não conta o uso do dota2.ai. A contagem começa quando a nova versão do Worker for publicada.')}</p>`,src);
  const st=td.d2lim?['st-warn',t('Limite atingido')]:['st-ok',t('Tranquilo')];
  const kv=[['Relatórios pedidos',td.d2rv],['Chamadas ao site',td.d2ai],['Vezes no limite',td.d2lim],['Guardados no banco',d.d2ai_reports??null]];
  return card('ai',ICONS.ai,'dota2.ai',sub,null,
    `<span class="mute" style="font-size:13px">${t('Hoje (UTC), pelo Worker do grupo')}</span><dl class="aikv">${kv.map(([k,v])=>`<div><dt>${t(k)}</dt><dd>${v==null?'—':nf(v)}</dd></div>`).join('')}</dl>`+hist(last7(x=>H[x]?.d2rv),'relatórios pedidos'),src,st);
}
function renderUsage(){
  if(!usage.at&&!usage.err){$('ugrid').innerHTML=usageSkeleton();$('uNote').textContent='';return}
  const d=usage.data, td=d?.today, H=d?Object.fromEntries((d.history||[]).map(r=>[r.day,r])):{};
  const od=load(OD_USE,{}), odToday=od.days?.[utcDay()]||0;
  const na=usage.err?`<p class="err" style="margin:0">${esc(usage.err)}</p>`:'';
  $('ugrid').innerHTML=[
    card('steam',ICONS.steam,'Steam Web API',t('Chamadas feitas pelo Worker'),td?td.steam/LIMITS.steam:null,
      (na||meter(td?.steam,LIMITS.steam,'chamadas'))+(td?hist(last7(x=>H[x]?.steam),'chamadas'):''),t('Limite dos termos de uso da Steam: 100.000 chamadas por dia, por chave.')),
    card('cf',ICONS.cf,'Cloudflare Workers',t('Requisições ao Worker'),td?td.req/LIMITS.req:null,
      (na||meter(td?.req,LIMITS.req,'requisições'))+(td?hist(last7(x=>H[x]?.req),'requisições'):''),t('Plano gratuito: 100.000 requisições por dia, zeradas às 00:00 UTC.')),
    card('d1',ICONS.db,'Cloudflare D1',t('Banco da lista de jogadores'),td?Math.max(td.d1r/LIMITS.d1r,td.d1w/LIMITS.d1w):null,
      (na||meter(td?.d1w,LIMITS.d1w,'linhas gravadas',true)+meter(td?.d1r,LIMITS.d1r,'linhas lidas',true))+(td?hist(last7(x=>H[x]?.d1w),'linhas gravadas'):''),t('Plano gratuito: 100.000 linhas gravadas e 5 milhões lidas por dia.')),
    card('od',ICONS.od,'OpenDota',t('Chamadas deste navegador'),odToday/LIMITS.od,
      meter(odToday,LIMITS.od,'chamadas')+(od.remDay!=null&&utcDay(od.remAt)===utcDay()?`<span class="mute" style="font-size:13px">${t('O OpenDota informa {n} chamadas restantes hoje.',{n:nf(od.remDay)})}</span>`:'')+hist(last7(x=>od.days?.[x]),'chamadas'),
      t('Sem chave, o limite é de 2.000 chamadas por dia e 60 por minuto, contados por IP. Cada pessoa tem o próprio limite, então o número é deste navegador.')),
    aiCard(td,H,d,na)
  ].join('');
  $('uNote').textContent=usage.at?t('Dados do Worker atualizados às {h}. Atualiza sozinho a cada 30 s.',{h:new Date(usage.at).toLocaleTimeString(LOC())}):'';
}
function tickReset(){
  const now=Date.now(), next=new Date(now); next.setUTCHours(24,0,0,0);
  const left=Math.max(0,next-now), h=Math.floor(left/36e5), m=Math.floor(left%36e5/6e4), sec=Math.floor(left%6e4/1e3);
  $('uCount').textContent=[h,m,sec].map(x=>String(x).padStart(2,'0')).join(':');
  $('uAt').textContent=t('às {h} no seu horário',{h:next.toLocaleTimeString(LOC(),{hour:'2-digit',minute:'2-digit'})});
  const pct=1-left/864e5; $('uDay').style.width=(pct*100).toFixed(2)+'%'; $('uDayPct').textContent=t('{p}% do dia',{p:Math.round(pct*100)});
  if(left<1000) setTimeout(loadUsage,3000);
}
async function loadUsage(){
  try{const r=await fetch(STEAM_PROXY.replace(/\/+$/,'')+'/usage',{cache:'no-store'});const j=await r.json().catch(()=>({}));
    if(!r.ok||!j.today) throw new Error(tw(j.error)||(r.ok?t('Worker desatualizado: publique o código novo de worker/steam-proxy.js'):t('Servidor respondeu {s}',{s:r.status})));
    usage.data=j;usage.err='';usage.at=Date.now()}
  catch(e){usage.err=t('Sem dados do Worker: {e}',{e:e.message})}
  renderUsage();
}
function usageOn(on){
  clearInterval(usage.timer);clearInterval(usage.tick);
  if(!on) return;
  tickReset();renderUsage();loadUsage();
  usage.tick=setInterval(tickReset,1000);usage.timer=setInterval(()=>{if(document.visibilityState==='visible')loadUsage()},30000);
}
$('uRefresh').onclick=loadUsage;
$('ugrid').addEventListener('pointerover',e=>{const b=e.target.closest('[data-tip]'),t=$('utip');if(!b){t.hidden=true;return}t.textContent=b.dataset.tip;t.hidden=false;const r=b.getBoundingClientRect();t.style.left=Math.min(innerWidth-t.offsetWidth-8,Math.max(8,r.left+r.width/2-t.offsetWidth/2))+'px';t.style.top=(r.top-t.offsetHeight-8)+'px'});
$('ugrid').addEventListener('pointerleave',()=>{$('utip').hidden=true});

// ---------- Novidades (changelog): lê o CHANGELOG.md e desenha a lista ----------
const clog={html:null,err:false,loading:false};
function clogInline(s){
  s=esc(s);
  s=s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>');
  s=s.replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>');
  s=s.replace(/`([^`]+)`/g,'<code>$1</code>');
  return s;
}
function clogMd(md){
  const out=[]; let list=null, ver=false;
  const flush=()=>{if(list){out.push(`</${list}>`);list=null}};
  const endVer=()=>{flush();if(ver)out.push('</div>');ver=false};
  for(const raw of md.split(/\r?\n/)){
    const t=raw.replace(/\s+$/,'').trim();
    if(!t) continue;
    if(t.startsWith('# ')) continue; // título do arquivo (o h1 fica na tela)
    if(t.startsWith('## ')){
      endVer();
      const m=t.slice(3).trim().match(/^\[([^\]]+)\]\s*-\s*(.+)$/);
      out.push(`<div class="clv"><h2>${clogInline(m?m[1]:t.slice(3).trim())}${m?`<span>${esc(m[2])}</span>`:''}</h2>`);
      ver=true; continue;
    }
    if(t.startsWith('### ')){flush();out.push(`<h3>${clogInline(t.slice(4).trim())}</h3>`);continue}
    if(/^[-*]\s+/.test(t)){if(list!=='ul'){flush();out.push('<ul>');list='ul'}out.push(`<li>${clogInline(t.slice(2).trim())}</li>`);continue}
    if(/^\d+\.\s+/.test(t)){if(list!=='ol'){flush();out.push('<ol>');list='ol'}out.push(`<li>${clogInline(t.replace(/^\d+\.\s+/,''))}</li>`);continue}
    flush(); out.push(`<p>${clogInline(t)}</p>`);
  }
  endVer();
  return out.join('');
}
const clogSkeleton=()=>Array.from({length:4},()=>`<div class="clv" aria-hidden="true" style="display:grid;gap:10px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px">${SK('150px',20)}${SK('84px',12)}</div>${SK('100%',12)}${SK('94%',12)}${SK('88%',12)}</div>`).join('');
async function loadChangelog(){
  clog.loading=true;
  try{clog.html=clogMd(await getText('CHANGELOG.md'))}
  catch(e){clog.err=true}
  finally{clog.loading=false;if(!$('view-changelog').hidden)renderChangelog()}
}
function renderChangelog(){
  const box=$('clog'); if(!box) return;
  if(clog.html!=null){box.innerHTML=clog.html;return}
  if(clog.err){box.innerHTML=`<div class="card"><p class="err" style="margin:0">${t('Não foi possível carregar o histórico de versões.')}</p><button type="button" class="btn sm" id="clogRetry" style="margin-top:12px">${t('Tentar de novo')}</button></div>`;return}
  box.innerHTML=clogSkeleton();
  if(clog.loading) return;
  loadChangelog();
}
$('clog').addEventListener('click',e=>{if(e.target.closest('#clogRetry')){clog.err=false;clog.loading=false;renderChangelog()}});

// ---------- Sobre (figuras geradas a partir das constantes do modelo) ----------
function renderAbout(){
  const CC={farm:'#e39a3b',xp:'#4f8fe6',fight:'#e2564a',push:'#3fb58e'}, CN=trObj({farm:'Farm',xp:'Experiência',fight:'Luta',push:'Push'});
  $('abWeights').innerHTML=[1,2,3,4,5].map(p=>`<div class="cwr" style="--c:var(--p${p})"><span>${POS[p]}</span><div class="cwb">${Object.entries(COMP_W[p]).filter(([,w])=>w>0).map(([k,w])=>`<i style="flex:${w};background:${CC[k]}" title="${CN[k]} ${Math.round(w*100)}%">${w>=.15?`${CN[k]} ${Math.round(w*100)}%`:Math.round(w*100)+'%'}</i>`).join('')}</div></div>`).join('')+
    `<div class="cwl">${Object.keys(CC).map(k=>`<span style="--c:${CC[k]}">${CN[k]}</span>`).join('')}</div>`;
  $('abScale').innerHTML=[['S','90–100'],['A','80–89'],['B','70–79'],['C','60–69'],['D','50–59'],['F','0–49']].map(([g,r])=>`<div style="--gc:${GRADE_C[g]}"><b class="gr g${g}">${g}</b><small>${r}</small></div>`).join('');
  $('abPref').innerHTML=PREF_W.map((w,i)=>{const v=PREF_PTS*(w-.5);return `<div class="cwr" style="--c:#e39a3b"><span>${t('{o} pref.',{o:ord(i+1)})}</span><div class="cwb" style="background:none"><i style="flex:none;width:${Math.abs(v)/15*50}%;margin-left:${v<0?50-Math.abs(v)/15*50:50}%;background:${v>=0?'#e39a3b':'#5b6573'};color:${v>=0?'#0d1015':'#e9ecf1'}">${v>0?'+':''}${(Math.round(v*10)/10).toLocaleString(LOC())}</i></div></div>`}).join('');
  document.querySelectorAll('[data-ab=rot]').forEach(e=>e.textContent=ROT_PTS);
  document.querySelectorAll('[data-ab=syn]').forEach(e=>e.textContent=SYN_PTS/2);
  // curva de confiança
  const W=520,H=170,L=56,B=140,T=14,Rr=500,xmax=60, X=n=>L+(Rr-L)*n/xmax, Y=c=>B-(B-T)*c;
  let d=''; for(let n=0;n<=xmax;n++) d+=(n?'L':'M')+X(n).toFixed(1)+' '+Y(n/(n+CONF_K)).toFixed(1);
  const marks=[10,30].map(n=>{const c=n/(n+CONF_K);return `<circle cx="${X(n)}" cy="${Y(c)}" r="5" fill="#e0553a"/><text x="${X(n)+8}" y="${Y(c)+16}" class="hl">${t('{n} partidas → {p}%',{n,p:Math.round(c*100)})}</text>`}).join('');
  $('abConf').innerHTML=`${[0,.25,.5,.75,1].map(c=>`<line x1="${L}" x2="${Rr}" y1="${Y(c)}" y2="${Y(c)}" stroke="#2a313c"/><text x="${L-8}" y="${Y(c)+4}" text-anchor="end">${c*100}%</text>`).join('')}
    ${[0,20,40,60].map(n=>`<text x="${X(n)}" y="${B+18}" text-anchor="middle">${n}</text>`).join('')}
    <text x="${(L+Rr)/2}" y="${B+40}" text-anchor="middle">${t('partidas avaliadas')}</text>
    <path d="${d}" fill="none" stroke="#4f8fe6" stroke-width="3" stroke-linecap="round"/>${marks}`;
}
renderAbout();

// ===================== Assistente de Seleção (Draft Assistant) =====================
// Ordem do Ranked All Pick (conferida em dez/2026): 16 heróis banidos antes (votação dos jogadores + bans automáticos)
// e 3 rounds de picks, 2-2-1 para cada time. Nos rounds os dois times escolhem ao mesmo tempo e os picks do
// inimigo só aparecem quando o round termina; por isso não existe "first pick".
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
function renderAll(){renderRoster();renderSettings();renderEditor()}
// ---------- seletor de idioma ----------
function renderVer(){const [y,m,d]=APP_DATE.split('-').map(Number);document.querySelectorAll('[data-ver]').forEach(e=>{e.textContent=t('Versão {v} · {d}',{v:APP_VERSION,d:new Date(y,m-1,d).toLocaleDateString(LOC(),{day:'2-digit',month:'2-digit',year:'numeric'})})})}
// Bandeiras desenhadas no próprio app (emojis de bandeira não aparecem no Windows).
const FLAG_BR='<svg class="flag" viewBox="0 0 20 14" aria-hidden="true"><rect width="20" height="14" fill="#009c3b"/><path d="M10 1.6 18.3 7 10 12.4 1.7 7z" fill="#ffdf00"/><circle cx="10" cy="7" r="3.2" fill="#002776"/><path d="M6.9 6.3c2.1-.4 4.3.1 6.1 1.4" stroke="#fff" stroke-width=".7" fill="none"/></svg>';
const FLAG_EN='<svg class="flag" viewBox="0 0 20 14" aria-hidden="true"><rect width="20" height="14" fill="#fff"/><path d="M0 0h20v1.08H0zM0 2.15h20v1.08H0zM0 4.31h20v1.08H0zM0 6.46h20v1.08H0zM0 8.62h20v1.08H0zM0 10.77h20v1.08H0zM0 12.92h20V14H0z" fill="#b22234"/><rect width="8.6" height="7.54" fill="#3c3b6e"/><g fill="#fff"><circle cx="1.6" cy="1.4" r=".45"/><circle cx="4.3" cy="1.4" r=".45"/><circle cx="7" cy="1.4" r=".45"/><circle cx="2.95" cy="3.1" r=".45"/><circle cx="5.65" cy="3.1" r=".45"/><circle cx="1.6" cy="4.8" r=".45"/><circle cx="4.3" cy="4.8" r=".45"/><circle cx="7" cy="4.8" r=".45"/><circle cx="2.95" cy="6.4" r=".45"/><circle cx="5.65" cy="6.4" r=".45"/></g></svg>';
function renderLang(){
  document.documentElement.lang=LANG==='en'?'en':'pt-BR';
  if(sync.txt==null) $('sync').lastElementChild.textContent=t('Sincronizando…');
  document.querySelectorAll('[data-lang]').forEach(e=>{e.innerHTML=`<span class="lsw" role="group" aria-label="${t('Idioma')}"><button type="button" data-setlang="pt" aria-pressed="${LANG==='pt'}" lang="pt-BR" title="Português (Brasil)">${FLAG_BR}PT-BR</button><button type="button" data-setlang="en" aria-pressed="${LANG==='en'}" lang="en" title="English">${FLAG_EN}EN</button></span>`});
}
function setLang(l){
  if(l===LANG) return;
  LANG=l; try{localStorage.setItem(LANG_KEY,l)}catch(e){}
  trStatic(document.body); renderLang(); renderVer(); renderSvc(); renderAll(); renderAbout();
  if(!prog.on) busy(false);
  if(sync.txt) setSync(sync.online,sync.txt);
  if(last){renderResult();renderMatrix();renderStats()}
  renderReview(); renderDraft();
  if(!$('view-changelog').hidden) renderChangelog();
  if(!$('view-usage').hidden){renderUsage();tickReset()}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-setlang]');if(b)setLang(b.dataset.setlang)});
if(LANG!=='pt') trStatic(document.body);
renderLang();
route();
renderVer();
renderSvc();
// Checagem leve do OpenDota ao abrir (1 chamada); a lista de heróis serve também às referências.
checkDota();setInterval(()=>{if(document.visibilityState==='visible')checkDota()},D2_EVERY);
api('/heroes').then(list=>{if(Array.isArray(list)){saveHeroes(list);renderReview()}}).catch(()=>{HEROES.failed=true;renderReview()});
renderAll();
loadStreaks();
pull().then(schedule);
hydrate(false).then(()=>{loadStreaks();setTimeout(warmBench,3000)});
window.__test={parseAccount,parseSteam,classify,analyze,solve};
