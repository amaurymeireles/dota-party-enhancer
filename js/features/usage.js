// features/usage.js — Consumo (Usage), Novidades (changelog) e Sobre.
// Conteúdo extraído de js/app.js (seções Usage, Novidades e Sobre).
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
    if(!r.ok||!j.today) throw new Error(tw(j.error)||(r.ok?t('Worker desatualizado: publique o código novo do Worker'):t('Servidor respondeu {s}',{s:r.status})));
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
