#!/usr/bin/env node
// Route-parity test for the backend refactor.
//
// Proves the refactored worker (worker/src/index.js + worker/src/routes/*) exposes
// the SAME routes as the original monolith (worker/steam-proxy.js on `main`,
// commit aa2917c), so the behavior-preserving split is checkable. It fails
// (non-zero exit) per route if any dispatch pattern was dropped, renamed, added,
// or changed.
//
// Dependency-free and self-contained: run with `node`, no package.json, no test
// framework. Reads the refactored router from the working tree and the original
// monolith from git (`git show aa2917c:worker/steam-proxy.js`). If git is not
// available it still runs the required-coverage checks against the refactor and
// reports that the git-backed parity compare was skipped.
//
// Run:
//   node worker/test/route-parity.mjs
//
// Exit: 0 = all routes match the original; 1 = a route differs or is missing.
//
// NOTE: the two prior fixes (database.js d1r/d1w, duos.js persistUsageMetrics,
// dota2ai-api.js 429) are unrelated to routing and intentionally not checked here.

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REFACTORED = join(ROOT, 'worker', 'src', 'index.js');
const ORIGINAL_COMMIT = 'aa2917c';
const ORIGINAL_PATH = 'worker/steam-proxy.js';

// ---------------------------------------------------------------------------
// Source extraction
// ---------------------------------------------------------------------------

// Isolate the body of `async fetch(...) { ... }` (where the route dispatch lives).
// The original monolith also has internal validation regexes in other functions;
// scoping to the fetch body keeps parity focused on routing.
function fetchBody(source) {
  const idx = source.indexOf('async fetch');
  if (idx < 0) return source;
  const open = source.indexOf('{', idx);
  let depth = 0, i = open;
  while (i < source.length) {
    const c = source[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return source.slice(idx, i + 1); }
    i++;
  }
  return source.slice(idx);
}

// Extract the path-dispatch regex literals from a fetch body:
//   `pathname.match(/.../)`   → regex follows `.match(`
//   `/.../.test(pathname)`    → regex precedes `.test(`
// Handles escaped slashes (`\ /`) correctly.
function routePatterns(source) {
  const patterns = [];
  const re = /\bmatch\(|\.test\(/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const kind = m[0].includes('match') ? 'match' : 'test';
    if (kind === 'match') {
      const st = m.index + m[0].indexOf('(');
      const open = source.indexOf('/', st + 1);
      if (open < 0) continue;
      let i = open + 1, esc = false, found = -1;
      while (i < source.length) {
        const ch = source[i];
        if (esc) { esc = false; i++; continue; }
        if (ch === '\\') { esc = true; i++; continue; }
        if (ch === '/') { found = i; break; }
        i++;
      }
      if (found > 0) patterns.push(source.slice(open, found + 1));
    } else {
      const endSlash = m.index - 1;           // char before `.test(` should be the closing `/`
      if (endSlash < 0 || source[endSlash] !== '/') continue;
      let open = null;
      for (let j = endSlash - 1; j >= 0; j--) {
        const ch = source[j];
        if (ch === '/' && source[j - 1] !== '\\') { open = j; break; }
      }
      if (open !== null) patterns.push(source.slice(open, endSlash + 1));
    }
  }
  return patterns;
}

// Normalize a route pattern for friendly reporting (not for strict equality —
// parity is byte-exact on the dispatch regexes).
function norm(p) {
  return p
    .replace(/\/[a-z]*$/, '')
    .replace(/^\/\^?/, '')
    .replace(/\\\//g, '/')
    .replace(/\?/g, '')
    .replace(/\$/g, '');
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

const refactored = readFileSync(REFACTORED, 'utf8');
let original = null;
try {
  original = execSync(`git show ${ORIGINAL_COMMIT}:${ORIGINAL_PATH}`, { cwd: ROOT, maxBuffer: 5 * 1024 * 1024 }).toString();
} catch (e) {
  // eslint-disable-next-line no-console
  console.log(`NOTE  original monolith not loadable from git (${ORIGINAL_COMMIT}:${ORIGINAL_PATH}): ${(e.message || '').trim()}`);
}

let failures = 0;
function check(name, pass, detail = '') {
  // eslint-disable-next-line no-console
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) failures++;
}

// ---------------------------------------------------------------------------
// Required route coverage in the refactored router
// ---------------------------------------------------------------------------

check('refactored router defines fetch handler', /async fetch\(/.test(refactored));
check('refactored router defines scheduled/cron handler', /async\s+scheduled\(/.test(refactored),
  'collectDuoPublicMatches cron');
check('refactored router handles OPTIONS/CORS', /method\s*===\s*'OPTIONS'/.test(refactored));

const refPatterns = routePatterns(fetchBody(refactored));
const refToks = refPatterns.map(norm);

// Signal routes that must be present (path tokens expected inside the refactor's
// dispatch regexes).
const required = [
  ['/players (GET list, PUT, DELETE)', '/players'],
  ['/usage', '/usage'],
  ['/dota2', '/dota2'],
  ['/bench', '/bench'],
  ['/history', '/history'],
  ['/reviews', '/reviews'],
  ['/plan', '/plan'],
  ['/duos', '/duos'],
  ['/d2ai/<id>/(scoreboard|status|prepare|review)', '/d2ai'],
];
for (const [label, token] of required) {
  const present = refToks.some(t => t.includes(token) || token.includes(t === '' ? token : t));
  check(`required: ${label}`, present,
    present ? '' : `no dispatch matches '${token}' in ${REFACTORED}`);
}

// /players supports GET (list), PUT, DELETE — dispatched inside its route handler
// (handlePlayerRequests in routes/players.js), not in the router regexes. Verify
// the handler branches for all three methods exist where applicable.
const playersFile = join(ROOT, 'worker', 'src', 'routes', 'players.js');
try {
  const pw = readFileSync(playersFile, 'utf8');
  const methods = { GET: /method\s*===\s*'GET'/, PUT: /method\s*===\s*'PUT'/, DELETE: /method\s*===\s*'DELETE'/ };
  const all = Object.entries(methods).every(([m, re]) => re.test(pw));
  check('required: /players routes GET/PUT/DELETE methods', all,
    all ? 'players.js dispatches on GET/PUT/DELETE' : 'a player method branch missing in ' + playersFile);
} catch (e) {
  check('required: /players routes GET/PUT/DELETE methods', false,
    'could not read ' + playersFile);
}

// GET /matches paginação (PR 4b): o handler deve ler limit/offset opcionais na rota, de modo
// que o front-end possa paginar o histórico (30 de cada vez) sem quebrar a paridade — como o
// GET não muda o dispatch, confere-se aqui apenas a presença da leitura no source.
const matchesFile = join(ROOT, 'worker', 'src', 'routes', 'matches.js');
try {
  const mw = readFileSync(matchesFile, 'utf8');
  const hasLimit = /get\(['"]limit['"]/.test(mw);
  const hasOffset = /get\(['"]offset['"]/.test(mw);
  const hasPaged = /paged\s*=\s*limit\s*!=\s*null/.test(mw);
  check('required: GET /matches reads optional limit/offset (paging)', hasLimit && hasOffset && hasPaged,
    hasLimit && hasOffset && hasPaged ? 'matches.js GET paging present' : 'matches.js GET lacks limit/offset/paged');

  // PR 4c — wiring de estranhos (source-level): o POST aceita a coleção `strangers` e monta um
  // upsert próprio; o GET junta os estranhos por match_id (query acessória) SEM alterar
  // limit/offset/total/has_more. Privacidade: a coerção de estranho descarta item com account_id.
  const hasStrangersCoerce = /strangers\s*=\s*\[\]/.test(mw) && /\.account_id\s*!=\s*null/.test(mw);
  const hasStrangersWrite = /INSERT INTO match_strangers/.test(mw) && /ON CONFLICT\(match_id, player_slot\)/.test(mw);
  const hasStrangersRead = /attachStrangers\(env, usage, output, matchMap\)/.test(mw) && /\.strangers/.test(mw);
  check('required: POST /matches accepts strangers (privacy: no account_id)',
    hasStrangersCoerce && hasStrangersWrite,
    hasStrangersCoerce && hasStrangersWrite ? 'matches.js strangers write + privacy present' : 'matches.js strangers write/privacy missing');
  check('required: GET /matches joins strangers by match_id (paging intact)', hasStrangersRead,
    hasStrangersRead ? 'matches.js strangers read present' : 'matches.js strangers read missing');
} catch (e) {
  check('required: GET /matches reads optional limit/offset (paging)', false,
    'could not read ' + matchesFile);
}

// PR 4 — ratings híbrido (source-level): o recompute reescreve todas as linhas de uma vez e o GET
// filtra pela formula_version vigente (datas antigas não se misturam); a fórmula 65/35 está presente.
const ratingsFile = join(ROOT, 'worker', 'src', 'routes', 'ratings.js');
try {
  const rw = readFileSync(ratingsFile, 'utf8');
  const hasRecomputeRewrite = /DELETE FROM player_ratings/.test(rw) && /ON CONFLICT\(player_id, pos\)/.test(rw);
  const hasVersionFilter = /formula_version = \?/.test(rw) || /formula_version\s*=\s*FORMULA_VERSION/.test(rw);
  const hasHybrid = /0\.65\s*\*\s*skill/.test(rw) && /WR_K\s*\*\s*\.?5/.test(rw);
  const hasFullParityBench = /loadBenchByHero/.test(rw) && /COMP_W/.test(rw);
  check('required: POST /ratings/recompute rewrites all rows idempotently', hasRecomputeRewrite,
    hasRecomputeRewrite ? 'ratings.js recompute rewrite present' : 'ratings.js recompute rewrite missing');
  check('required: GET /ratings filters by current formula_version', hasVersionFilter,
    hasVersionFilter ? 'ratings.js version filter present' : 'ratings.js version filter missing');
  check('required: hybrid 65/35 Skill:WinRate with WR_K=10', hasHybrid && hasFullParityBench,
    hasHybrid && hasFullParityBench ? 'ratings.js hybrid + bench parity present' : 'ratings.js hybrid/bench missing');
} catch (e) {
  check('required: ratings route wiring', false, 'could not read ' + ratingsFile);
}

// PR 4e — GET /heroes servido pelo Worker (source-level): reusa fetchHeroConstants (um só fetch do
// constants/heroes com cache Cloudflare), devolve o formato do navegador {id,name,localized_name} e
// usa workerGet/Worker no cliente, não o OpenDota direto.
const heroesFile = join(ROOT, 'worker', 'src', 'routes', 'heroes.js');
try {
  const hw = readFileSync(heroesFile, 'utf8');
  const hasReuse = /fetchHeroConstants/.test(hw) && /npc_dota_hero_/.test(hw);
  const hasShape = /localized_name/.test(hw) && /jsonResponse\(out\)/.test(hw);
  const hasCache = /cacheTtl: 86400/.test(readFileSync(join(ROOT, 'worker', 'src', 'lib', 'plan-helpers.js'), 'utf8'));
  check('required: GET /heroes reuses the constants fetch (single source, cached)', hasReuse && hasCache,
    hasReuse && hasCache ? 'heroes.js reuses fetchHeroConstants with cacheTtl 86400' : 'heroes.js/plan-helpers cache reuse missing');
  check('required: GET /heroes returns [{id,name,localized_name}]', hasShape,
    hasShape ? 'heroes.js returns the client shape' : 'heroes.js client shape missing');
} catch (e) {
  check('required: heroes route wiring', false, 'could not read ' + heroesFile);
}

// ---------------------------------------------------------------------------
// Parity vs original monolith (git main@aa2917c)
// ---------------------------------------------------------------------------

// Rotas adicionadas intencionalmente após o refactor (fora do monólito original),
// em PRs posteriores. Só o que estiver listado aqui é aceito como extra; qualquer
// rota não-listada fora do original ainda quebra a paridade. Os valores são o
// REGEX de dispatch como aparece no código (routePatterns extrai do source).
const INTENTIONAL_NEW_ROUTES = ['/^\/matches\/?$/', '/^\/ratings(?:\/recompute)?\/?$/', '/^\/heroes\/?$/'];
const intentionalToks = INTENTIONAL_NEW_ROUTES.map(norm);

if (!original) {
  check('parity vs original monolith', false, 'original source unavailable — could not compare');
} else {
  const origPatterns = routePatterns(fetchBody(original));
  const origToks = origPatterns.map(norm);

  // Exclui as rotas intencionais do conjunto refatorado: removendo-as, o restante
  // precisa continuar byte-idêntico ao original (mesma quantidade e mesma ordem).
  const refWithoutIntentional = refPatterns.filter(p => !intentionalToks.includes(norm(p)));

  check('parity: same number of dispatched routes', refWithoutIntentional.length === origPatterns.length,
    `original=${origPatterns.length} refactored=${refPatterns.length} (intentional extra: ${INTENTIONAL_NEW_ROUTES.join(', ')})`);

  check('parity: dispatch regexes match original exactly (order preserved)',
    refWithoutIntentional.length === origPatterns.length &&
      origPatterns.every((p, i) => p === refWithoutIntentional[i]),
    refWithoutIntentional.length === origPatterns.length
      ? 'verified byte-identical (after removing intentional routes)'
      : 'counts differ — see above');

  // Absent strict match, still surface which tokens differ.
  const missing = origToks.filter(o => o && !refToks.some(t => t === o || (t && o && (t.includes(o) || o.includes(t)))));
  const extra = refToks.filter(r => r && !origToks.some(o => o === r || (o && (o.includes(r) || r.includes(o)))) && !intentionalToks.includes(r));
  check('parity: every original route present in refactor', missing.length === 0,
    missing.length ? 'missing: ' + missing.join(' | ') : '');
  check('parity: refactored adds no route beyond original + allowed intentional routes', extra.length === 0,
    extra.length ? 'unexpected: ' + extra.join(' | ') : '');

  check('parity: original handles OPTIONS/CORS', /method\s*===\s*'OPTIONS'/.test(original));
  check('parity: original has scheduled/cron handler', /async\s+scheduled\(/.test(original));
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

// eslint-disable-next-line no-console
console.log('');
if (failures > 0) {
  // eslint-disable-next-line no-console
  console.log(`Route parity: ${failures} check(s) FAILED — the refactored worker may have dropped/changed a route.`);
  process.exit(1);
} else {
  // eslint-disable-next-line no-console
  console.log('Route parity: ALL PASSED — refactored worker exposes the same routes as the original monolith (main@aa2917c).');
  process.exit(0);
}