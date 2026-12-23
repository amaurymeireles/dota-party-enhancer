// Segurança do recálculo: o D1 aceita no máximo 100 parâmetros por consulta, e o DELETE + INSERTs de
// player_ratings precisa ser tudo ou nada. Roda com `node test/ratings-safety.mjs` (ou `npm test`).
import { handleRatingsRequests, computeAccount, buildReference } from '../src/routes/ratings.js';
import { handleBenchRequests } from '../src/routes/bench.js';

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };

const HEROES = 250;
const pts = [[0.1, 100], [0.9, 900]];
const data = JSON.stringify({ v: 2, gpm: pts, xpm: pts });
// Uma partida por herói, divididas entre duas contas.
const stats = Array.from({ length: HEROES }, (_, i) => ({
  account_id: 1 + (i % 2), player_slot: 0, hero_id: i + 1, pos: 1 + (i % 5), lane_role: 1, is_roaming: 0,
  gpm: 200 + i, xpm: 300 + i, last_hits: 100, kills: 5, deaths: 3, assists: 7, hero_damage: 9000, tower_damage: 1000,
  hero_healing: 0, duration: 2400, radiant_win: i % 3 ? 1 : 0
}));

// D1 falso: recusa mais de 100 parâmetros e, como o D1, desfaz o batch inteiro se um comando falhar.
let ratings = [], failOnInsert = 0, batches = 0;
const prepare = sql => {
  let args = [];
  const exec = () => {
    if (/^DELETE FROM player_ratings/.test(sql)) ratings = [];
    if (/^INSERT INTO player_ratings/.test(sql)) {
      if (failOnInsert && --failOnInsert === 0) throw new Error('falha simulada');
      ratings.push(args);
    }
    let results = [];
    if (/^SELECT DISTINCT account_id/.test(sql)) results = [{ account_id: 1 }, { account_id: 2 }];
    if (/^SELECT s\.account_id/.test(sql)) results = stats;
    if (/^SELECT hero, data, at FROM bench/.test(sql)) results = args.map(hero => ({ hero, data, at: Date.now() }));
    return { results, meta: { rows_read: results.length, rows_written: /^(INSERT|DELETE)/.test(sql) ? 1 : 0 } };
  };
  const stmt = {
    bind: (...a) => { if (a.length > 100) throw new Error('D1_ERROR: too many SQL variables'); args = a; return stmt; },
    all: async () => exec(), exec
  };
  return stmt;
};
const env = { DB: { prepare, batch: async list => {
  batches++;
  const before = ratings.slice();
  try { return list.map(s => s.exec()); } catch (e) { ratings = before; throw e; }
} } };
const usage = () => ({ req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 });
const call = async (handler, method, path, u = usage()) => {
  const url = new URL('https://x' + path);
  return (await handler(new Request(url, { method }), env, url, u)).json();
};

const ids = Array.from({ length: 200 }, (_, i) => i + 1);
const bench = await call(handleBenchRequests, 'GET', '/bench?heroes=' + ids.join(','));
check('GET /bench devolve os 200 heróis pedidos', Object.keys(bench.heroes).length === 200 && bench.missing.length === 0);

const u = usage();
const res = await call(handleRatingsRequests, 'POST', '/ratings/recompute', u);
check('recompute com 250 heróis', res.recomputed === 2 && res.written === 10, JSON.stringify(res));
check('resposta mantém os mesmos campos', Object.keys(res).join() === 'recomputed,written,formula_version,recomputed_at');
check('DELETE e INSERTs num único batch', batches === 1);
check('uso do D1 contado no batch', u.d1w >= 11, `d1w=${u.d1w}`);

const table = Object.fromEntries(ids.concat(Array.from({ length: 50 }, (_, i) => 201 + i)).map(h => [h, { gpm: pts, xpm: pts, lhpm: [], kpm: [], hdpm: [], hhpm: [], td: [] }]));
const same = [1, 2].every(acc => {
  const { pos } = computeAccount(stats.filter(r => r.account_id === acc), table, buildReference(stats));
  return [1, 2, 3, 4, 5].every(p => {
    const row = ratings.find(r => r[0] === 'acc:' + acc && r[1] === p);
    return row && row[2] === pos[p].hybrid && row[4] === pos[p].g && row[5] === pos[p].n && row[9] === pos[p].skill;
  });
});
check('linhas gravadas iguais ao cálculo (todos os heróis com referência)', same);

const old = JSON.stringify(ratings);
failOnInsert = 4;
const err = await call(handleRatingsRequests, 'POST', '/ratings/recompute').then(() => null, e => e);
check('falha no meio do batch é reportada', err?.message === 'falha simulada');
check('notas antigas continuam intactas', JSON.stringify(ratings) === old);

const nullEnv = { DB: { prepare: () => ({ bind() { return this; }, all: async () => ({ results: [{ hero: 7, data: 'null', at: Date.now() }], meta: {} }) }) } };
const url = new URL('https://x/bench?heroes=7');
const nul = await (await handleBenchRequests(new Request(url), nullEnv, url, usage())).json();
check('linha null não derruba o GET /bench', nul.heroes[7] && nul.heroes[7].v === undefined);

console.log(fails ? `\nRatings safety: ${fails} FAILED` : '\nRatings safety: ALL PASSED');
process.exit(fails ? 1 : 0);
