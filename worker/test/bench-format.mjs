// Formato da referência de herói: o que POST /bench grava precisa ser o que GET /bench, o navegador
// (model.js: d.v === 2) e o rating leem. Cobre também as linhas antigas gravadas com `version: 2`.
// Roda com `node test/bench-format.mjs` (ou `npm test`).
import { handleBenchRequests } from '../src/routes/bench.js';
import { loadBenchByHero } from '../src/routes/ratings.js';

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };

// D1 falso: só a tabela bench; o resto (schema) responde vazio.
const table = new Map();
const env = { DB: { prepare: sql => {
  let args = [];
  const run = async () => {
    if (/^INSERT INTO bench/.test(sql)) table.set(args[0], { hero: args[0], data: args[1], at: args[2] });
    return { results: /^SELECT hero, data, at FROM bench/.test(sql) ? args.map(h => table.get(h)).filter(Boolean) : [], meta: {} };
  };
  const stmt = { bind: (...a) => { args = a; return stmt; }, all: run, run, first: async () => (await run()).results[0] ?? null };
  return stmt;
} } };
const usage = { req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 };
const call = async (method, path, body) => {
  const url = new URL('https://x' + path);
  const res = await handleBenchRequests(new Request(url, { method, body: body && JSON.stringify(body) }), env, url, usage);
  return res.json();
};

const pts = [[0.1, 100], [0.9, 900]];
await call('POST', '/bench', { heroes: { 1: { v: 2, gpm: pts, xpm: pts } } });
table.set(2, { hero: 2, data: JSON.stringify({ version: 2, gpm: pts, xpm: pts }), at: Date.now() }); // linha antiga
table.set(3, { hero: 3, data: JSON.stringify({ v: 2, gpm: pts, xpm: pts }), at: Date.now() });       // formato do D1 antigo
table.set(4, { hero: 4, data: JSON.stringify({ gpm: pts, xpm: pts }), at: Date.now() });             // sem marcador

check('POST grava v: 2', JSON.parse(table.get(1).data).v === 2, table.get(1).data);
const { heroes } = await call('GET', '/bench?heroes=1,2,3,4');
check('GET devolve v: 2 para linha nova, antiga e do D1 antigo', [1, 2, 3].every(h => heroes[h]?.v === 2));
check('GET não inventa marcador em linha sem formato', heroes[4].v === undefined);
const bench = await loadBenchByHero(env, usage, [1, 2, 3, 4]);
check('rating usa linha nova, antiga e do D1 antigo', [1, 2, 3].every(h => bench[h]?.gpm.length === 2));
check('rating ignora linha sem formato', bench[4] === undefined);

console.log(fails ? `\nBench format: ${fails} FAILED` : '\nBench format: ALL PASSED');
process.exit(fails ? 1 : 0);
