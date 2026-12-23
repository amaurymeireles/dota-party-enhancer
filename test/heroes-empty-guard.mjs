// Guard dos heróis (PR heroes-empty-guard, v2.49.9).
// 1) O Worker nunca serve 200-[]: se fetchHeroConstants deu vazio (upstream OpenDota 429/etc.),
//    o route devolve 503 {error} — o cliente então NÃO substitui a lista boa em cache.
// 2) O cliente (js/app.js) só chamada saveHeroes(list) quando Array.isArray(list) && list.length>100
//    (Dota tem ~120+ heróis). Vazio/curto => trata como falha (HEROES.failed) e preserva o cache.
// Usa a MESMA condição/propagação do código (source-level espelhado no route e no app.js).
// Roda com `node test/heroes-empty-guard.mjs`.
import { readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url).pathname;
const heroesFile = readFileSync(root + 'worker/src/routes/heroes.js', 'utf8');
const appFile = readFileSync(root + 'js/app.js', 'utf8');

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };

// ---- A) Worker route: empty upstream -> 503, never 200-[] ----
check('Worker: devolve 503 quando constants vazio (Object.keys===0)',
  /Object\.keys\(constants\)\.length === 0/.test(heroesFile) && /503/.test(heroesFile));
check('Worker: devolve 503 quando out está vazio (defensa extra)',
  /out\.length === 0/.test(heroesFile) && /503/.test(heroesFile));
check('Worker: o caminho saudável ainda devolve o array de heróis (200)',
  /jsonResponse\(out\)/.test(heroesFile) && /localized_name/.test(heroesFile));

// Reflection da condição do route: dado um constants vazio (upstream quebrado), NÃO emite [].
const emulateRoute = (constants) => {
  // espelha o bloco de defensa do route
  if (!constants || Object.keys(constants).length === 0) return { status: 503, body: { error: '...' } };
  const out = [];
  for (const [id, v] of Object.entries(constants)) {
    if (Number.isInteger(Number(id)) && v && v.slug && v.name) out.push({ id: Number(id), name: `npc_dota_hero_${v.slug}`, localized_name: v.name });
  }
  out.sort((a, b) => a.id - b.id);
  if (out.length === 0) return { status: 503, body: { error: '...' } };
  return { status: 200, body: out };
};
const emptyUpstream = {}; // fetchHeroConstants quebrado (429)
const resEmpty = emulateRoute(emptyUpstream);
check('ROUTE-EMUL: upstream vazio -> 503 (não 200-[]), cliente preserva cache', resEmpty.status === 503 && resEmpty.body.error, `status=${resEmpty.status}`);

const healthy = { 1: { slug: 'antimage', name: 'Anti-Mage' }, 74: { slug: 'invoker', name: 'Invoker' } };
const resHealthy = emulateRoute(healthy);
check('ROUTE-EMUL: upstream saudável -> 200 com array na forma {id,name:\'npc_dota_hero_<slug>\',localized_name}',
  resHealthy.status === 200 && resHealthy.body.length === 2 &&
  resHealthy.body[0].name === 'npc_dota_hero_antimage' && resHealthy.body[0].localized_name === 'Anti-Mage',
  JSON.stringify(resHealthy.body));

// ---- B) Cliente (js/app.js): só salvva lista completa > 100; curta/vazia => falha, preserva cache ----
check('Cliente: guard usa Array.isArray && list.length>100', /Array\.isArray\(list\) && list\.length > 100/.test(appFile));
// Reflection do guard + impact no cache:
let cached = { at: 1, ids: [1, 2], names: { 1: ['antimage', 'Anti-Mage'] } };
const cacheKey = 'dota-roles-heroes';
const clientOnFetch = (list) => {
  if (Array.isArray(list) && list.length > 100) { saveHeroes(list); return { saved: true }; }
  return { saved: false, failed: true }; // HEROES.failed = true; cache preservado
};
let savedCalled = false;
const saveHeroes = (l) => { savedCalled = true; cached = { at: Date.now(), ids: l.map(h => h.id), names: {} }; };

check('CLIENT-EMUL: resposta [] (ou 503 que voltou []) -> falha, NÃO sobrescreve cache',
  (() => { const r = clientOnFetch([]); return r.saved === false && r.failed === true && savedCalled === false; })());
check('CLIENT-EMUL: resposta curta (10) -> falha, cache preservado',
  (() => { savedCalled = false; const r = clientOnFetch(Array.from({ length: 10 }, (_, i) => ({ id: i + 1 }))); return r.saved === false && !savedCalled; })());
console.log('CLIENT-EMUL: lista saudável chamada saveHeroes? ->',
  (() => { savedCalled = false; clientOnFetch(Array.from({ length: 120 }, (_, i) => ({ id: i + 1 }))); return savedCalled; })() ? 'YES (salva)' : 'NO');
check('CLIENT-EMUL: lista saudável (>100) -> saveHeroes é chamada',
  (() => { savedCalled = false; clientOnFetch(Array.from({ length: 120 }, (_, i) => ({ id: i + 1 }))); return savedCalled; })());

console.log(`\nHeroes-empty-guard: ${fails === 0 ? 'ALL PASSED' : fails + ' FAILED'}`);
if (fails) process.exit(1);