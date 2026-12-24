// Pedidos de análise ao OpenDota (POST /reviews): espera, tentativas, teto diário e pedido recusado.
// Roda o SQL de verdade no `sqlite3` do sistema (presente no macOS e no ubuntu do GitHub Actions).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleReviewRequests } from '../src/routes/reviews.js';

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };

const dir = mkdtempSync(join(tmpdir(), 'parse-'));
const file = join(dir, 'db.sqlite');
const literal = v => v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const run = sql => {
  const out = execFileSync('sqlite3', ['-json', file], { input: sql + ';', encoding: 'utf8' }).trim();
  return out ? JSON.parse(out) : [];
};
const env = { DB: { prepare: sql => {
  let args = [];
  const stmt = {
    bind: (...a) => { if (a.length > 100) throw new Error('D1_ERROR: too many SQL variables'); args = a; return stmt; },
    all: async () => { let i = 0; return { results: run(sql.replace(/\?/g, () => literal(args[i++]))), meta: {} }; }
  };
  return stmt;
} } };

let asked = [], reply = () => ({ ok: true });
globalThis.fetch = async url => { asked.push(Number(url.split('/').pop())); return reply(); };

const now = Math.floor(Date.now() / 1000);
const match = (id, hasParsed = 0) => [id, now - 100000 + id, 1, null, [[1, 1, 1, null]], hasParsed];
const post = async matches => {
  const pending = [], usage = { req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 };
  asked = [];
  const url = new URL('https://x/reviews');
  const res = await handleReviewRequests(new Request(url, { method: 'POST', body: JSON.stringify({ matches }) }), env, url, usage, { waitUntil: p => pending.push(p) });
  await Promise.all(pending);
  return { ...(await res.json()), usage };
};
const later = () => run('UPDATE review_matches SET parse_asked = parse_asked - 21601 WHERE parse_asked IS NOT NULL');
const tries = id => run(`SELECT parse_tries AS n FROM review_matches WHERE id = ${id}`)[0].n;
const dayCount = () => Number(run("SELECT v FROM meta WHERE k LIKE 'parse:%'")[0]?.v || 0);

try {
  const seven = [1, 2, 3, 4, 5, 6, 7].map(id => match(id));
  let r = await post(seven);
  check('pede no máximo 5, as mais recentes primeiro', r.asked === 5 && [...asked].sort().join() === '3,4,5,6,7', asked.join());
  check('não soma nos relatórios do dota2.ai', r.usage.d2rv === 0);
  r = await post(seven);
  check('espera: só vão as 2 que faltavam', [...asked].sort().join() === '1,2', asked.join());
  r = await post(seven);
  check('espera de 6 h: nada é pedido de novo', r.asked === 0 && asked.length === 0);

  later(); await post([match(7)]); later(); await post([match(7)]); later();
  r = await post([match(7)]);
  check('para depois de 3 tentativas', tries(7) === 3 && r.asked === 0 && asked.length === 0);

  r = await post([match(8, 1)]);
  check('has_parsed = 1 no banco não é pedida', r.asked === 0 && asked.length === 0);
  run("INSERT INTO matches (match_id, start_time, radiant_win, has_parsed, updated_at) VALUES (9, 0, 1, 1, 0)");
  r = await post([match(9)]);
  check('analisada na tabela matches não é pedida', r.asked === 0 && asked.length === 0);

  reply = () => ({ ok: false, status: 429 });
  const before = dayCount();
  await post([match(10)]);
  check('pedido recusado não gasta tentativa', asked.length === 1 && tries(10) === 0);
  check('pedido recusado conta no teto do dia', dayCount() === before + 1);
  r = await post([match(10)]);
  check('pedido recusado mantém a espera', r.asked === 0);
  later(); reply = () => { throw new Error('rede'); };
  await post([match(10)]);
  check('falha de rede também não gasta tentativa', tries(10) === 0);

  reply = () => ({ ok: true });
  run("UPDATE meta SET v = 98 WHERE k LIKE 'parse:%'");
  r = await post([11, 12, 13, 14, 15].map(id => match(id)));
  check('teto diário de 100: só cabem 2', r.asked === 2 && dayCount() === 100 && [...asked].sort().join() === '14,15', `${r.asked} ${dayCount()}`);
  r = await post([match(16)]);
  check('teto atingido: nada é pedido nem marcado', r.asked === 0 && tries(16) === 0 && dayCount() === 100);

  run("UPDATE meta SET k = 'parse:2000-01-01' WHERE k LIKE 'parse:%'");
  r = await post([match(16)]);
  check('dia novo zera o teto e apaga o anterior', r.asked === 1 && run("SELECT k FROM meta WHERE k LIKE 'parse:%'").length === 1);

  run('DELETE FROM review_matches');
  const many = Array.from({ length: 300 }, (_, i) => match(1000 + i));
  r = await post(many);
  check('300 partidas num envio respeitam o limite de parâmetros', r.saved === 300 && r.asked === 5);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(fails ? `${fails} falha(s)` : 'tudo certo');
process.exit(fails ? 1 : 0);
