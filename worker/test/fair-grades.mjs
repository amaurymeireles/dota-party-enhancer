// Notas mais justas (v2.50.0): amostra pequena, puxada para 50, duas letras e colisão de posição.
// Roda com `node test/fair-grades.mjs` (ou `npm test`).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { computeAccount, resolveCollisions, handleRatingsRequests, FORMULA_VERSION } from '../src/routes/ratings.js';

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };
const src = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const cut = (s, from, to) => s.slice(s.indexOf(from), s.indexOf(to, s.indexOf(from)));

// Funções do navegador, lidas do próprio código.
const model = src('js/core/model.js'), roles = src('js/features/roles.js');
const browser = vm.createContext({ t: s => s, matchMetrics: r => ({ score: r.score }) });
vm.runInContext(cut(model, 'function robust', 'function grade') + cut(model, 'function grade', '// ---------- sinergia') +
  cut(roles, 'const isLow', 'function confBars').replace(/const confBars[\s\S]*$/, '') +
  '\nthis.api={rate,gradeOf,isLow,gradeMarks,gradeText,gradeLegend,LOW_N};', browser);
const { rate, gradeOf, gradeMarks, gradeLegend, LOW_N } = browser.api;

// ---- A: amostra pequena ----
const letters = h => [...h.matchAll(/class="gr g([SABCDF])"/g)].map(m => m[1]).join('');
const low = gradeMarks({ skill: 91, srvSkill: 95, n: 9, srvN: LOW_N - 1 });
check('4 partidas: um "!" no lugar das duas letras', letters(low) === '' && />!<\/button>/.test(low));
check('"!" é um botão com explicação (toque e teclado)', /<button type="button"/.test(low) && /data-lowtip="Amostra pequena"/.test(low) && /aria-label="Amostra pequena"/.test(low));
check('5 partidas: letras', letters(gradeMarks({ skill: 91, srvSkill: 75, srvN: LOW_N })) === 'SB');
check('sem servidor usa as partidas do navegador', letters(gradeMarks({ skill: 91, srvSkill: null, srvN: null, n: 3 })) === '');
check('sem servidor: uma letra só', letters(gradeMarks({ skill: 91, srvSkill: null, srvN: null, n: 8 })) === 'S');

// ---- C: letra do número arredondado ----
check('69,6 é B e 69,4 é C', gradeOf(69.6) === 'B' && gradeOf(69.4) === 'C');
check('legenda diz qual letra é qual', /nota, depois skill/.test(gradeLegend([{ skill: 70, srvSkill: 60, srvN: 9 }])));

// ---- B: puxada para 50, com paridade Worker x navegador ----
const bench = { 1: { gpm: [[0, 0], [1, 1000]], xpm: [], lhpm: [], kpm: [], hdpm: [], hhpm: [], td: [] } };
const row = (o = {}) => ({ hero_id: 1, pos: 1, gpm: 900, duration: 2400, player_slot: 0, radiant_win: 1, ...o });
const skillOf = m => Math.max(0, Math.min(100, 50 + (m - .5) * 125));
for (const N of [1, 3, 40]) {
  const w = computeAccount(Array.from({ length: N }, () => row()), bench);
  const adj = (N * .9 + 8 * .5) / (N + 8), prior = adj - .04;
  const b = rate({ recs: Array.from({ length: N }, () => ({ pos: 1, score: .9, hero: 1, win: 1 })) });
  check(`N=${N}: posição sem jogos parte do nível geral puxado para 50`, Math.abs(w.pos[3].skill - skillOf(prior)) < 1e-9, w.pos[3].skill.toFixed(2));
  check(`N=${N}: navegador igual ao Worker`, [1, 2, 3, 4, 5].every(p => Math.abs(w.pos[p].skill - b.pos[p].skill) < 1e-9));
}

// ---- D: colisão de posição ----
const m = (id, o) => ({ account_id: id, match_id: 1, player_slot: id, pos: null, lane_role: 1, is_roaming: 0, gpm: 600, last_hits: 300, duration: 2400, ...o });
const guesses = rows => resolveCollisions(rows).map(r => r.pos ?? r.guess).join();
check('dois palpites 1: mais GPM fica, o outro vai para 5', guesses([m(1, { gpm: 500 }), m(2, { gpm: 700 })]) === '5,1');
check('dois palpites 3: o outro vai para 4', guesses([m(1, { lane_role: 3 }), m(2, { lane_role: 3, gpm: 500 })]) === '3,4');
check('dois palpites 2: o outro vai para 4', guesses([m(1, { lane_role: 2 }), m(2, { lane_role: 2, gpm: 500 })]) === '2,4');
const sup = o => ({ gpm: 250, last_hits: 40, ...o });
check('dois palpites 5: o outro vai para 4', guesses([m(1, sup()), m(2, sup({ gpm: 200 }))]) === '5,4');
check('dois palpites 4: o outro vai para 5', guesses([m(1, sup({ lane_role: 3 })), m(2, sup({ lane_role: 3, gpm: 200 }))]) === '4,5');
check('posição real vence mesmo com menos GPM', guesses([m(1, { pos: 1, gpm: 300 }), m(2, { gpm: 900 })]) === '1,5');
check('duas posições reais iguais não mudam', guesses([m(1, { pos: 1 }), m(2, { pos: 1 })]) === '1,1');
check('destino ocupado: fica como estava', guesses([m(1, {}), m(2, { gpm: 500 }), m(3, { pos: 5 })]) === '1,1,5');
check('times diferentes não colidem', guesses([m(1, {}), m(2, { player_slot: 130 })]) === '1,1');
check('partidas diferentes não colidem', guesses([m(1, {}), m(2, { match_id: 2 })]) === '1,1');

// ---- Servidor: tier do número, skill_tier do skill, v3 e colisão aplicada no recálculo ----
let saved = [];
const stats = [m(1, { gpm: 900 }), m(2, { gpm: 500 })].map(r => ({ ...r, hero_id: 1, radiant_win: 1 }));
const prepare = sql => {
  let args = [];
  const exec = () => {
    let results = [];
    if (/^INSERT INTO player_ratings/.test(sql)) saved.push(args);
    if (/^SELECT DISTINCT account_id/.test(sql)) results = [{ account_id: 1 }, { account_id: 2 }];
    if (/^SELECT s\.account_id/.test(sql)) results = /s\.match_id/.test(sql) ? stats : [];
    if (/FROM bench/.test(sql)) results = [{ hero: 1, data: JSON.stringify({ v: 2, gpm: [[0, 0], [1, 1000]] }), at: Date.now() }];
    if (/FROM player_ratings WHERE/.test(sql)) results = saved.filter(a => a[7] === args[0]).map(a => ({ player_id: a[0], pos: a[1], rating: a[2], tier: a[3], games: a[4], n_eff: a[5], skill: a[9] }));
    return { results, meta: {} };
  };
  const s = { bind: (...a) => { args = a; return s; }, all: async () => exec(), run: async () => exec(), exec };
  return s;
};
const env = { DB: { prepare, batch: async l => l.map(s => s.exec()) } };
const usage = () => ({ req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 });
const call = async (method, path) => { const url = new URL('https://x' + path); return (await handleRatingsRequests(new Request(url, { method }), env, url, usage())).json(); };
await call('POST', '/ratings/recompute');
check('versão da fórmula 5', FORMULA_VERSION === 5);
check('recálculo grava o palpite sem colisão (1 e 5)', saved.map(a => a[1]).join() === '1,5', saved.map(a => a[1]).join());
const got = (await call('GET', '/ratings')).ratings.flatMap(r => r.positions);
check('tier vem do número e skill_tier do skill', got.length === 2 && got.every(p => p.tier === gradeOf(p.rating) && p.skill_tier === gradeOf(p.skill)));

console.log(fails ? `\nFair grades: ${fails} FAILED` : '\nFair grades: ALL PASSED');
process.exit(fails ? 1 : 0);
