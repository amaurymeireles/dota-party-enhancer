// Wards e stacks na nota dos suportes (v2.52.0, fórmula 5).
// Roda com `node test/support-wards.mjs` (ou `npm test`).
import { computeAccount, buildReference, handleRatingsRequests } from '../src/routes/ratings.js';

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + d : ''}`); if (!ok) fails++; };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const scale = m => Math.max(0, Math.min(100, 50 + (m - .5) * 125));
const NOW = Date.UTC(2026, 11, 23);

const flat = [[0, 0], [1, 1000]];
const b = { gpm: flat, xpm: flat, lhpm: [], kpm: [[0, 0], [1, 1]], hdpm: [], hhpm: [], td: flat };
const bench = { 1: b };
const row = (o = {}) => ({ account_id: 1, match_id: 1, player_slot: 0, hero_id: 1, pos: 5, gpm: 500, xpm: 500, last_hits: 100, kills: 20, deaths: 5, assists: 10,
  hero_damage: 0, tower_damage: 500, hero_healing: 0, obs: 8, sen: 16, st: 2, duration: 2400, radiant_win: 1, start_time: NOW / 1000, ...o });

const ref = buildReference([row(), row(), row({ pos: 4, obs: 4, sen: 8, st: 0 }), row({ pos: 1, obs: 0, sen: 0 })]);
check('média por minuto de cada posição de suporte', near(ref.sup[5][0], 8 / 40) && near(ref.sup[5][1], 16 / 40) && near(ref.sup[4][2], 0));
check('só suportes têm referência', Object.keys(ref.sup).join() === '4,5');
check('campo ausente não entra na média', near(buildReference([row(), row({ obs: null })]).sup[5][0], 8 / 40));
check('posição estimada entra', near(buildReference([row({ pos: null, guess: 4 })]).sup[4][0], 8 / 40));

const one = (o, r = ref) => computeAccount([row(o)], bench, r, NOW).pos[o.pos || 5].skill;
const without = { ...ref, sup: undefined };
// Com 1 jogo, a nota 0-1 da partida chega ao skill passando por dois encolhimentos (k=8).
const n1 = m => scale((m + 8 * ((m + 8 * .5) / 9 - .04)) / 9);
const match = s => (s - n1(0)) / (n1(1) - n1(0));
const base = match(one({}, without));
check('pesos: 4% observer, 4% sentry, 2% stacks', near(match(one({ obs: 16, sen: 32, st: 4 })), .9 * base + .1) && near(match(one({ obs: 0, sen: 0, st: 0 })), .9 * base));
check('na média vale meio', near(match(one({})), .9 * base + .05));
check('mais observer sobe, limitado ao dobro do esperado', one({ obs: 12 }) > one({ obs: 8 }) && near(one({ obs: 16 }), one({ obs: 60 })));
check('campo ausente não pesa', near(match(one({ obs: null, sen: null, st: 4 })), .98 * base + .02));
check('posição sem stacks no grupo ignora stacks', near(one({ pos: 4, st: 0 }), one({ pos: 4, st: 5 })));
check('carry não muda', near(one({ pos: 1, obs: 30, sen: 30, st: 9 }), one({ pos: 1, obs: 0, sen: 0, st: 0 })) && near(one({ pos: 1 }), one({ pos: 1 }, without)));
check('sem referência, wards não contam', near(one({ obs: 0 }, null), one({ obs: 30 }, null)));

// O recálculo precisa ler as três colunas e gravar a referência.
let meta = null, query = '';
const prepare = sql => {
  let args = [];
  const exec = () => {
    let results = [];
    if (/INTO meta/.test(sql)) meta = args[0];
    if (/^SELECT DISTINCT account_id/.test(sql)) results = [{ account_id: 1 }];
    if (/^SELECT s\.account_id/.test(sql)) { query = sql; results = [row()]; }
    return { results, meta: {} };
  };
  const s = { bind: (...a) => { args = a; return s; }, all: async () => exec(), run: async () => exec(), exec };
  return s;
};
const url = new URL('https://x/ratings/recompute');
await handleRatingsRequests(new Request(url, { method: 'POST' }), { DB: { prepare, batch: async l => l.map(s => s.exec()) } }, url,
  { req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 });
check('consulta lê wards e stacks', /s\.obs_placed AS obs, s\.sen_placed AS sen, s\.camps_stacked AS st/.test(query));
check('recálculo grava a referência dos suportes', near(JSON.parse(meta).sup[5][2], 2 / 40));

console.log(fails ? `\nSupport wards: ${fails} FAILED` : '\nSupport wards: ALL PASSED');
process.exit(fails ? 1 : 0);
