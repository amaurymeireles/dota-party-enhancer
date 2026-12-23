// Guard de cache-busting (PR cache-busting-version).
// Garante que a versão dos assets locais é fonte única (window.APP_V no <head> do index.html),
// que APP_VERSION em js/core/config.js acompanha (mesmo fallback), e que NÃO há query ?v= literais
// hard-coded nos tags (o ?v= antigo, preso em ?v=2.49.1, que deixou browsers com cache velho).
//
// Falha somente quando há divergência — o que acontece se alguém volta a hard-codar um ?v= nos tags
// OU edita a versão em só um dos dois lugares (index.html vs config.js). Roda com `node test/cache-busting-version.mjs`.
import { readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url).pathname;
const html = readFileSync(root + 'index.html', 'utf8');
const cfg = readFileSync(root + 'js/core/config.js', 'utf8');

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };

// 1) window.APP_V definido no index.html.
const appV = (() => {
  const m = /window\.APP_V\s*=\s*'([^']+)'/.exec(html);
  return m ? m[1] : null;
})();
check('index.html define window.APP_V (fonte única)', appV !== null, appV ? `window.APP_V=${appV}` : 'não achou');

// 2) APP_VERSION em config.js tem o mesmo fallback (mesma versão).
const cfgV = (() => {
  const m = /APP_VERSION\s*=\s*[\s\S]*?\|\|\s*'([^']+)'/.exec(cfg);
  return m ? m[1] : null;
})();
check('config.js APP_VERSION fallback == window.APP_V', cfgV != null && cfgV === appV,
  cfgV && appV ? `${cfgV} vs ${appV}` : (cfgV ? 'cfg ok, appV null' : 'não achou fallback'));

// 3) Não há ?v= literal hard-coded nos tags (src/href). O só ?v= permitido é o dinâmico ('?v='+v).
//    Procuramos attributos com um ?v=<versão literal> ou ?v=2.49.1 em qualquer src/href.
const staleAssign = /(src|href)\s*=\s*"[^"]*\?v=\d+\.\d+\.\d+/;
const stale = staleAssign.exec(html);
check('Nenhum tag com ?v= literal hard-coded', !stale, stale ? `achou: ${stale[0]}` : 'ok');

// 4) O bootstrap dinâmico existe e usa ?v=<window.APP_V> (css e js).
check('Bootstrap <head> injeta CSS e define window.APP_V', /window\.APP_V/.test(html) && /app\.css\?v='\s*\+\s*v/.test(html));
check('Injeção <body> usa \'?v=\'+v em cada script', /\.src\s*=\s*p\s*\+\s*'\?v='\s*\+\s*v/.test(html));

const localAssets = ['css/app.css', 'js/core/i18n.js', 'js/core/config.js', 'js/core/dom.js', 'js/core/model.js',
  'js/core/app.js', 'js/core/router.js', 'js/features/roles.js', 'js/features/players.js', 'js/features/match-review.js',
  'js/features/usage.js', 'js/features/draft.js', 'js/app.js'];
for (const a of localAssets) check(`asset presente: ${a}`, html.includes(a));

console.log(`\nCache-busting-version guard: ${fails === 0 ? 'ALL PASSED' : fails + ' FAILED'}`);
if (fails) process.exit(1);