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
// Bloco de carregamento (skeleton). Use sempre que um dado ainda não chegou.
const SK=(w='100%',h=12,r=6,blk)=>`<span class="sk${blk?' blk':''}" style="width:${w};height:${h}px;border-radius:${r}px" aria-hidden="true"></span>`;

// Explicação do "!" (amostra pequena): aparece com mouse, toque e teclado.
(function(){
  let tip=null;
  const hide=()=>{if(tip){tip.remove();tip=null}};
  const show=el=>{hide();tip=document.createElement('div');tip.className='lowtip';tip.setAttribute('role','tooltip');tip.textContent=el.dataset.lowtip;document.body.appendChild(tip);
    const r=el.getBoundingClientRect(), w=tip.offsetWidth;
    tip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';tip.style.top=Math.max(8,r.top-tip.offsetHeight-6)+'px'};
  const hit=e=>e.target.closest&&e.target.closest('[data-lowtip]');
  for(const ev of ['mouseover','focusin']) document.addEventListener(ev,e=>{const el=hit(e);if(el)show(el)});
  for(const ev of ['mouseout','focusout']) document.addEventListener(ev,e=>{if(hit(e))hide()});
  // captura: o toque no "!" só mostra a explicação, sem acionar o que está em volta (abrir o card).
  document.addEventListener('click',e=>{const el=hit(e);if(el){e.preventDefault();e.stopPropagation();show(el)}else hide()},true);
  addEventListener('keydown',e=>{if(e.key==='Escape')hide()});
  addEventListener('scroll',hide,true);
})();
