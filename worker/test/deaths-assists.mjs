// Mortes, assistências e partidas recentes (v2.51.0, fórmula 4).
// Roda com `node test/deaths-assists.mjs` (ou `npm test`).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { computeAccount, buildReference, handleRatingsRequests, FORMULA_VERSION } from '../src/routes/ratings.js';

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + d : ''}`); if (!ok) fails++; };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const scale = m => Math.max(0, Math.min(100, 50 + (m - .5) * 125));
const DAY = 86400, NOW = Date.UTC(2026, 11, 23), now = NOW / 1000;

const flat = [[0, 0], [1, 1000]];
const bench = { 1: { gpm: flat, xpm: flat, lhpm: [], kpm: [[0, 0], [1, 1]], hdpm: [], hhpm: [], td: flat }, 2: null };
bench[2] = bench[1];
const row = (o = {}) => ({ account_id: 1, match_id: 1, player_slot: 0, hero_id: 1, pos: 5, gpm: 500, xpm: 500, last_hits: 100, kills: 20, deaths: 5, assists: 10,
  hero_damage: 0, tower_damage: 500, hero_healing: 0, duration: 2400, radiant_win: 1, start_time: now, ...o });

// ---- Referência ----
const rows = [
  ...Array.from({ length: 20 }, () => row({ hero_id: 1, pos: 5, deaths: 8, assists: 20 })),
  ...Array.from({ length: 20 }, () => row({ hero_id: 2, pos: 1, deaths: 4, assists: 8 }))
];
const ref = buildReference(rows);
check('média por minuto da posição', near(ref.pos[5][0], 8 / 40) && near(ref.pos[1][1], 8 / 40));
check('herói típico da posição tem fator 1 (não soma o bônus de suporte duas vezes)', near(ref.hero[1][0], 1) && near(ref.hero[1][1], 1) && near(ref.hero[2][1], 1));
const odd = buildReference([...rows, ...Array.from({ length: 5 }, () => row({ hero_id: 3, pos: 1, deaths: 4, assists: 8 })), row({ hero_id: 4, pos: null })]);
check('fator do herói é puxado para 1', odd.hero[3] && odd.hero[3][0] > .9 && odd.hero[3][0] < 1.1);
check('jogo sem posição fica fora da referência', !(4 in odd.hero));
check('posição estimada entra', 5 in buildReference([row({ pos: null, guess: 5 })]).pos);

// ---- Mortes e assistências na nota ----
const one = (o, r = ref) => computeAccount([row(o)], bench, r, NOW).pos[5].skill;
check('menos mortes sobe a nota', one({ deaths: 2 }) > one({ deaths: 8 }) && one({ deaths: 8 }) > one({ deaths: 16 }));
check('mais assistências sobe a nota', one({ assists: 30 }) > one({ assists: 10 }));
check('sem referência, mortes e assistências não contam', near(one({ deaths: 0, assists: 40 }, null), one({ deaths: 30, assists: 0 }, null)));
// Com 1 jogo: farm .5, xp .5, luta = abates (20/40 = .5), suporte 5 ignora push.
const n1 = m => { const adj = (m + 8 * .5) / 9; return scale((m + 8 * (adj - .04)) / 9); };
check('pesos: mortes 10% e assistências 50% da luta no suporte', near(one({ deaths: 0, assists: 40 }), n1(.9 * (.2 * .5 + .45 * .5 + .35 * (.5 * .5 + .5 * 1)) + .1 * 1)), one({ deaths: 0, assists: 40 }).toFixed(3));

// ---- Partidas recentes ----
const old = now - 90 * DAY;
const win = computeAccount([row({ radiant_win: 1 }), row({ radiant_win: 0, start_time: old })], bench, null, NOW).pos[5];
check('vitória recente pesa o dobro de derrota de 90 dias, com 2 jogos reais', near(win.winc, (2 * (2 / 3) + 5) / 12) && near(win.wr, .5), win.winc.toFixed(4));
const mixed = computeAccount([row({ gpm: 900, xpm: 900 }), row({ gpm: 100, xpm: 100, start_time: old })], bench, null, NOW).pos[5];
const flipped = computeAccount([row({ gpm: 900, xpm: 900, start_time: old }), row({ gpm: 100, xpm: 100 })], bench, null, NOW).pos[5];
check('partida boa recente vale mais que a antiga', mixed.skill > flipped.skill && mixed.n === 2);
const stale = computeAccount([row({ start_time: old }), row({ start_time: old })], bench, ref, NOW).pos[5];
const fresh = computeAccount([row(), row()], bench, ref, NOW).pos[5];
check('só a diferença de idade importa', near(stale.skill, fresh.skill) && near(stale.winc, fresh.winc));

// ---- Paridade navegador x Worker ----
const model = readFileSync(new URL('../../js/core/model.js', import.meta.url), 'utf8');
const cut = (from, to) => model.slice(model.indexOf(from), model.indexOf(to, model.indexOf(from)));
const browser = vm.createContext({ BENCH: bench });
vm.runInContext(cut('const MIN_DUR', 'function grade') + cut('function grade', '// ---------- sinergia') + '\nthis.rate=rate;', browser);
const games = Array.from({ length: 14 }, (_, i) => row({ hero_id: 1 + i % 2, pos: i % 3 ? 5 : 1, gpm: 300 + i * 40, xpm: 700 - i * 30, kills: i, deaths: 14 - i, assists: 2 * i, radiant_win: i % 3 ? 1 : 0, start_time: now - i * 20 * DAY }));
const recs = games.map(r => ({ pos: r.pos, hero: r.hero_id, dur: r.duration, gpm: r.gpm, xpm: r.xpm, lh: r.last_hits, k: r.kills, d: r.deaths, a: r.assists, hd: r.hero_damage, td: r.tower_damage, hh: r.hero_healing, t: r.start_time, win: Number((r.player_slot < 128) === (r.radiant_win === 1)) }));
for (const [name, r] of [['com referência', ref], ['sem referência', null]]) {
  const w = computeAccount(games, bench, r, NOW), b = browser.rate({ recs: recs.map(x => ({ ...x })) }, r, NOW);
  check(`navegador igual ao Worker, ${name}`, [1, 2, 3, 4, 5].every(p => near(w.pos[p].skill, b.pos[p].skill)));
}

// ---- Recálculo grava a referência; GET devolve ----
let meta = null;
const prepare = sql => {
  let args = [];
  const exec = () => {
    let results = [];
    if (/INTO meta/.test(sql)) meta = args[0];
    if (/FROM meta/.test(sql)) results = meta ? [{ v: meta }] : [];
    if (/^SELECT DISTINCT account_id/.test(sql)) results = [{ account_id: 1 }];
    if (/^SELECT s\.account_id/.test(sql)) results = /m\.start_time FROM/.test(sql) ? [row()] : [];
    return { results, meta: {} };
  };
  const s = { bind: (...a) => { args = a; return s; }, all: async () => exec(), run: async () => exec(), exec };
  return s;
};
const env = { DB: { prepare, batch: async l => l.map(s => s.exec()) } };
const usage = () => ({ req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 });
const call = async (method, path) => { const url = new URL('https://x' + path); return (await handleRatingsRequests(new Request(url, { method }), env, url, usage())).json(); };
check('GET antes do recálculo: ref nula', (await call('GET', '/ratings')).ref === null);
await call('POST', '/ratings/recompute');
const got = (await call('GET', '/ratings')).ref;
check('GET devolve a referência do recálculo', got && got.v === FORMULA_VERSION && near(got.pos[5][0], 5 / 40));
meta = JSON.stringify({ v: FORMULA_VERSION - 1, pos: {}, hero: {} });
check('referência de outra versão é ignorada', (await call('GET', '/ratings')).ref === null);

console.log(fails ? `\nDeaths and assists: ${fails} FAILED` : '\nDeaths and assists: ALL PASSED');
process.exit(fails ? 1 : 0);
