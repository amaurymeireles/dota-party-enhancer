// app.js — iniciação do app e seletor de idioma (carregado por último).
// O core (js/core/) e as funcionalidades (js/features/) definem o que este arquivo usa.
// Conteúdo extraído do antigo js/app.js (seção seletor de idioma + sequência de inicialização).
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
// Renderiza as telas principais do app (chamado no arranque e ao trocar de idioma).
function renderAll(){renderRoster();renderSettings();renderEditor()}
// Checagem leve do OpenDota ao abrir (1 chamada); a lista de heróis serve também às referências.
checkDota();setInterval(()=>{if(document.visibilityState==='visible')checkDota()},D2_EVERY);
// Lista de heróis servida pelo Worker (PR 4e): evita chamar o OpenDota direto para /heroes (429 em
// primeira visita/perfil novo). O Worker reusa um só fetch do constants/heroes com cache Cloudflare.
// Guard (v2.49.9): só SAVE quando a lista vem completa (array com >100 heróis; Dota tem ~120+).
// Lista vazia ou curta (upstream 429 → Worker devolve 503/{error}[]) NÃO substitui a lista boa em
// cache: entra no caminho de falha (HEROES.failed) e a UI degrada como hoje.
//
// Cache-first (v2.49.10): a lista de heróis é servida do cache entre visitas; só re-fetch em
// background quando o cache está ausente/inválido OU velho > HEROES_TTL. Nunca sobrescreve um cache
// bom com uma resposta ruim, e falha de fetch (503/rede) mantém o cache em silêncio.
const HEROES_TTL = 30 * 864e5; // 30 dias: a lista de heróis muda raramente, TTL longo é ok
const heroCacheUsable = () => HEROES && HEROES.names && Object.keys(HEROES.names).length > 100;
const heroCacheFresh = () => heroCacheUsable() && Number.isInteger(HEROES.at) && (Date.now() - HEROES.at) < HEROES_TTL;
// (1) cache presente e válido (>= ~100 heróis): renderiza JÁ da cache, sem bloquear a UI em rede.
if (heroCacheUsable()) {
  renderReview(); // serve do cache, imediato
  // re-fetch em background apenas se estale; falha mantém o cache em silêncio.
  if (!heroCacheFresh()) {
    workerGet('/heroes')
      .then(list => { if (Array.isArray(list) && list.length > 100) { saveHeroes(list); renderReview(); } })
      .catch(() => {});
  }
} else {
  // (2)/(3) cache ausente/inválida: busca; guarda só em lista saudável, mantém cache em falha.
  workerGet('/heroes')
    .then(list => {
      if (Array.isArray(list) && list.length > 100) { saveHeroes(list); renderReview(); }
      else { HEROES.failed = true; renderReview(); }
    })
    .catch(() => { HEROES.failed = true; renderReview(); });
}
renderAll();
loadStreaks();
pull().then(schedule);
hydrate(false).then(()=>{loadStreaks();setTimeout(warmBench,3000)});
window.__test={parseAccount,parseSteam,classify,analyze,solve};
