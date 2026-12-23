// Cards com 5 heróis: estranhos sem identidade, migração, posição estimada e partidas incompletas.
// Usa o sqlite3 da máquina como D1. Roda com `node test/match-heroes.mjs`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleMatchRequests } from '../src/routes/matches.js';
import { incomplete } from '../scripts/backfill-matches.mjs';

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };

const dir = mkdtempSync(join(tmpdir(), 'match-heroes-'));
const db = join(dir, 'd1.sqlite');
const run = sql => { const out = execFileSync('sqlite3', ['-json', db], { input: sql }).toString().trim(); return out ? JSON.parse(out) : []; };
const lit = v => v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`;
const env = { DB: { prepare: sql => ({ bind: (...b) => ({ all: async () => { let i = 0; return { results: run(sql.replace(/\?/g, () => lit(b[i++])) + ';'), meta: {} }; } }),
  all: async () => ({ results: run(sql + ';'), meta: {} }) }) } };
const usage = { d1r: 0, d1w: 0 };

// banco antigo: match_strangers sem as colunas novas
run('CREATE TABLE match_strangers (match_id INTEGER NOT NULL, player_slot INTEGER NOT NULL, hero_id INTEGER NOT NULL, side INTEGER NOT NULL, PRIMARY KEY (match_id, player_slot));');

const call = async (method, path, body) => {
  const url = new URL('https://w' + path);
  const res = await handleMatchRequests(new Request(url, { method, body: body && JSON.stringify(body) }), env, url, usage);
  return res.json();
};
const now = Math.floor(Date.now() / 1000);
const stranger = (player_slot, hero_id, lane_role, gold_per_min, extra) => ({ player_slot, hero_id, side: player_slot < 128 ? 1 : 0, lane_role, gold_per_min, last_hits: gold_per_min > 430 ? 250 : 30, ...extra });
const match = {
  match_id: 1, start_time: now - 100, duration: 2400, radiant_win: 1, has_parsed: 1,
  players: [{ account_id: 10, player_slot: 1, hero_id: 2, pos: 2, gold_per_min: 600, last_hits: 300, lane_role: 2 }],
  strangers: [stranger(0, 1, 1, 700), stranger(2, 3, 3, 500), stranger(3, 4, 3, 300), stranger(4, 5, 1, 250),
    { ...stranger(128, 6, 1, 500), account_id: 999 }]
};
await call('POST', '/matches', { matches: [match] });
const cols = run('PRAGMA table_info(match_strangers);').map(c => c.name);
check('migração adiciona rota/farm/pos e não cria coluna de identidade', ['lane_role', 'is_roaming', 'gold_per_min', 'last_hits', 'pos'].every(c => cols.includes(c)) && !cols.some(c => /account|name/.test(c)), cols.join(','));
check('estranho que chega com account_id é descartado', run('SELECT COUNT(*) AS n FROM match_strangers;')[0].n === 4);

const page = await call('GET', '/matches?days=14&limit=30');
const m = page.matches[0];
const all = [...m.players, ...m.strangers];
const positions = all.map(p => p.pos ?? p.pos_est).sort();
check('time do grupo com 5 posições diferentes (1 a 5)', positions.join('') === '12345', positions.join(''));
check('posição real fica; a estimada vai em pos_est', m.players[0].pos === 2 && m.players[0].pos_est === undefined && m.strangers.every(s => s.pos == null && s.pos_est));
check('resposta não traz conta de estranho', m.strangers.every(s => !('account_id' in s)));

await call('POST', '/matches', { matches: [{ ...match, strangers: [{ player_slot: 0, hero_id: 1, side: 1 }] }] });
check('reenvio só com o herói não apaga rota/farm', run('SELECT gold_per_min AS g FROM match_strangers WHERE player_slot = 0;')[0].g === 700);

check('completa não é candidata ao backfill', !incomplete(m));
check('com 4 heróis é candidata', incomplete({ ...m, strangers: m.strangers.slice(1) }));
check('estranho sem farm é candidata', incomplete({ ...m, strangers: m.strangers.map(s => ({ ...s, gold_per_min: null })) }));

// navegador: a lista do OpenDota com project=heroes não vaza a conta de estranhos
const src = f => readFileSync(new URL('../../js/' + f, import.meta.url), 'utf8');
const model = src('core/model.js');
const listRoster = new Function(model.slice(model.indexOf('function listRoster'), model.indexOf('const BENCH_KEY=')) + ';return listRoster')();
const roster = listRoster({ player_slot: 0, hero_id: 1, heroes: { 0: { account_id: 10, hero_id: 1 }, 1: { account_id: 11, hero_id: 2 }, 2: { account_id: 555, hero_id: 3 }, 128: { hero_id: 4 } } }, 10, new Set([10, 11]));
check('lista: grupo com conta, estranhos só slot/herói/lado',
  roster.players.map(p => p.account_id).join() === '10,11' && roster.strangers.length === 2 && !JSON.stringify(roster.strangers).includes('555'));

// tela: sempre 5 vagas por time do grupo, inclusive o estranho do slot 0
const review = src('features/match-review.js');
const cut = (a, b) => review.slice(review.indexOf(a), review.indexOf(b));
const { rvTupleFromD1, rvLineup } = new Function(cut('const rvExtId', '// Partida descoberta na lista') + cut('const rvPos=', 'function rvCard(') + ';return {rvTupleFromD1,rvLineup}')();
const accs = new Map([[10, {}]]);
const lineup = rvLineup(rvTupleFromD1(page)[0], accs);
check('card: 5 heróis, um deles do slot 0', lineup.length === 5 && lineup.every(p => p[2] != null) && lineup.some(p => p[4] === 0));
const sparse = rvLineup(rvTupleFromD1({ matches: [{ ...m, strangers: [] }] })[0], accs);
check('card sem estranhos registrados: 4 vagas vazias, nada some', sparse.length === 5 && sparse.filter(p => p[2] == null).length === 4);

rmSync(dir, { recursive: true, force: true });
console.log(`\nMatch heroes: ${fails === 0 ? 'ALL PASSED' : fails + ' FAILED'}`);
if (fails) process.exit(1);
