// Cloudflare Worker do Dota Roles Assistant.
//
// Rotas:
//   GET    /?path=id/<nome> | profiles/<id64>   perfil da Steam (API oficial)
//   GET    /players?since=<ms>                  jogadores alterados desde <ms> (0 = todos)
//   PUT    /players/<id>                        cria ou atualiza um jogador {name, prefs, vetos, accounts: [{url}]}
//   DELETE /players/<id>                        remove um jogador
//   GET    /dota2                              disponibilidade do Dota 2: o Game Coordinator respondeu à API da Valve? {gc, version, ms}
//   GET    /usage                              uso do dia (UTC) e dos últimos 7 dias (inclui chamadas e relatórios do dota2.ai)
//   GET    /bench?heroes=1,2,3                 referências de desempenho por herói guardadas (30 dias; vencidas também são devolvidas)
//   POST   /bench                              guarda referências baixadas pelo navegador {heroes: {id: {gpm, xpm, lhpm}}}
//   GET    /history?days=14                    composições confirmadas (rodízio)
//   POST   /history                            confirma uma composição {players: [{id, pos}]}
//   GET    /reviews                            partidas ranqueadas dos últimos 14 dias (Match Review), sem duplicar
//   POST   /reviews                            guarda partidas buscadas pelo navegador {matches: [[match_id, início (s), radiant venceu 0/1, nível médio | null, [[account_id (ou -1 a -10 para quem é de fora do grupo), radiant 0/1, hero_id | null, posição 1-5 | null], ...]], ...]}
//   GET    /d2ai/<match>/scoreboard            placar da partida pelo dota2.ai (herói, K/D/A, GPM...) — só partidas do Match Review
//   GET    /d2ai/<match>/status                se o replay já foi analisado pelo dota2.ai (trace) e o andamento da análise
//   POST   /d2ai/<match>/prepare               pede ao dota2.ai para baixar e analisar o replay
//   GET    /d2ai/<match>/review?hero=<slug>    relatório de um herói: primeiro o guardado no D1, senão o andamento no dota2.ai
//   POST   /d2ai/<match>/review {hero}         pede ao dota2.ai o relatório de um herói (em inglês)
//   GET    /plan?k=<seleção>                   plano de jogo guardado da seleção (status ready) ou status none, se a chave da Anthropic está configurada e quantos planos novos restam hoje
//   POST   /plan {lang, bracket, side ('radiant' | 'dire', opcional), us: [{hero, acc, games, wins, rank}] (Pos 1→5), them: [{hero}] (Pos estimada 1→5)}
//                                               gera o plano de jogo com o Claude (ou devolve o guardado) — usa o secret ANTHROPIC_API_KEY
//   GET    /duos?side=r|d&us=a.b.c.d.e&them=f.g.h.i.j   partidas e vitórias de cada herói, de cada par do mesmo time e de cada
//                                               confronto (seu herói x herói do inimigo), do lado de cada time, nos últimos dias
//                                               de partidas ranqueadas All Pick coletadas do OpenDota (sinergia e counter do Assistente de Seleção)
//
// Tarefa agendada (cron, a cada minuto): busca uma página de partidas públicas do OpenDota (/publicMatches, ~4 h atrás)
// e soma as ranqueadas All Pick com os 10 heróis nos contadores do dia (tabela duo_days). Ver collectDuos().
//
// Publicação: automática pelo GitHub Actions a cada push na main que altere worker/
// (.github/workflows/deploy-worker.yml, configuração em worker/wrangler.toml).
//
// Secrets no painel da Cloudflare (Settings → Variables and Secrets); o D1 fica em wrangler.toml:
//   STEAM_KEY          secret com a chave da Steam Web API
//   ANTHROPIC_API_KEY  secret com a chave da API da Anthropic (plano de jogo do Assistente de Seleção; opcional)
//   DB         banco D1 (a tabela é criada automaticamente)
//
// Para voltar à lista padrão do código (DEFAULT_PLAYERS em index.html),
// rode no console do D1:  DELETE FROM players;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type'
};
const MAX_PLAYERS = 40;

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' }
});

// Contadores de uso da requisição atual; gravados de uma vez no fim (tabela usage, 1 linha por dia UTC).
function newUsage() { return { req: 1, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 }; }
async function q(env, u, sql, ...binds) {
  const r = await env.DB.prepare(sql).bind(...binds).all();
  u.d1r += r.meta?.rows_read || 0; u.d1w += r.meta?.rows_written || 0;
  return r.results || [];
}

let tableReady = false;
async function init(env, u) {
  if (tableReady) return;
  await q(env, u, 'CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0)');
  await q(env, u, 'CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, req INTEGER NOT NULL DEFAULT 0, steam INTEGER NOT NULL DEFAULT 0, d1r INTEGER NOT NULL DEFAULT 0, d1w INTEGER NOT NULL DEFAULT 0, stratz INTEGER NOT NULL DEFAULT 0)');
  // coluna stratz: histórico de quando o app usava o STRATZ (removido na v2.26.0); fica sempre em 0
  try { await q(env, u, 'ALTER TABLE usage ADD COLUMN stratz INTEGER NOT NULL DEFAULT 0'); } catch (e) { /* coluna já existe */ }
  // dota2.ai: chamadas ao site, relatórios pedidos (POST review) e vezes em que o limite foi atingido (429)
  for (const c of ['d2ai', 'd2rv', 'd2lim']) { try { await q(env, u, `ALTER TABLE usage ADD COLUMN ${c} INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* coluna já existe */ } }
  await q(env, u, 'CREATE TABLE IF NOT EXISTS bench (hero INTEGER PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)');
  await q(env, u, 'CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, data TEXT NOT NULL)');
  await q(env, u, 'CREATE TABLE IF NOT EXISTS review_matches (id INTEGER PRIMARY KEY, start INTEGER NOT NULL, rw INTEGER NOT NULL, avg INTEGER)');
  await q(env, u, 'CREATE TABLE IF NOT EXISTS review_players (match_id INTEGER NOT NULL, account_id INTEGER NOT NULL, radiant INTEGER NOT NULL, PRIMARY KEY (match_id, account_id))');
  try { await q(env, u, 'ALTER TABLE review_players ADD COLUMN hero INTEGER'); } catch (e) { /* coluna já existe */ }
  try { await q(env, u, 'ALTER TABLE review_players ADD COLUMN pos INTEGER'); } catch (e) { /* coluna já existe */ }
  await q(env, u, 'CREATE INDEX IF NOT EXISTS review_matches_start ON review_matches (start)');
  await q(env, u, 'CREATE TABLE IF NOT EXISTS review_reports (match_id INTEGER NOT NULL, hero TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (match_id, hero))');
  await q(env, u, 'CREATE TABLE IF NOT EXISTS plans (key TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)');
  await q(env, u, 'CREATE TABLE IF NOT EXISTS duo_days (day TEXT PRIMARY KEY, n INTEGER NOT NULL, data TEXT NOT NULL)');
  await q(env, u, 'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
  tableReady = true;
}
const today = () => new Date().toISOString().slice(0, 10);
async function record(env, u) {
  if (!env.DB) return;
  try {
    await init(env, u);
    // a própria gravação do contador conta 1 leitura e 1 escrita
    await env.DB.prepare('INSERT INTO usage (day, req, steam, d1r, d1w, stratz, d2ai, d2rv, d2lim) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(day) DO UPDATE SET req = req + excluded.req, steam = steam + excluded.steam, d1r = d1r + excluded.d1r, d1w = d1w + excluded.d1w, stratz = stratz + excluded.stratz, d2ai = d2ai + excluded.d2ai, d2rv = d2rv + excluded.d2rv, d2lim = d2lim + excluded.d2lim')
      .bind(today(), u.req, u.steam, u.d1r + 1, u.d1w + 1, u.stratz, u.d2ai, u.d2rv, u.d2lim).run();
  } catch (e) { /* a contagem nunca derruba a requisição */ }
}

async function usage(env, u) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env, u);
  const rows = await q(env, u, 'SELECT day, req, steam, d1r, d1w, stratz, d2ai, d2rv, d2lim FROM usage ORDER BY day DESC LIMIT 7');
  const d = today(), t = rows.find(r => r.day === d) || { day: d, req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 };
  const reset = new Date(); reset.setUTCHours(24, 0, 0, 0);
  const nr = await q(env, u, 'SELECT COUNT(*) AS n FROM review_reports');
  return json({ day: d, now: Date.now(), resetAt: reset.getTime(), today: t, history: rows.reverse(), d2ai_reports: nr[0] ? nr[0].n : 0 });
}

function clean(b) {
  if (!b || typeof b !== 'object') return null;
  const name = String(b.name || '').trim().slice(0, 40);
  if (!name) return null;
  let prefs = null;
  if (Array.isArray(b.prefs)) {
    const p = b.prefs.map(Number);
    if (p.length === 5 && new Set(p).size === 5 && p.every(x => x >= 1 && x <= 5)) prefs = p;
  }
  const accounts = (Array.isArray(b.accounts) ? b.accounts : []).slice(0, 6)
    .map(a => String((a && a.url) || '').trim().slice(0, 200))
    .filter(u => /^https:\/\/steamcommunity\.com\/(id|profiles)\/[^\/?#\s]+\/$/.test(u))
    .map(url => ({ url }));
  const vetos = Array.isArray(b.vetos) ? [...new Set(b.vetos.map(Number).filter(x => x >= 1 && x <= 5))].slice(0, 2) : [];
  return { name, prefs, vetos, accounts };
}

async function players(req, env, url, id, u) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env, u);

  if (req.method === 'GET' && !id) {
    const since = Number(url.searchParams.get('since') || 0);
    const results = await q(env, u, 'SELECT id, data, updated, deleted FROM players WHERE updated >= ? ORDER BY updated', since);
    const total = since ? null : (await q(env, u, 'SELECT COUNT(*) AS n FROM players'))[0].n;
    return json({
      now: Date.now(),
      total,
      rows: results.map(r => ({ id: r.id, updated: r.updated, deleted: !!r.deleted, ...(r.deleted ? {} : JSON.parse(r.data)) }))
    });
  }

  if (id && req.method === 'PUT') {
    const body = clean(await req.json().catch(() => null));
    if (!body) return json({ error: 'Dados inválidos.' }, 400);
    const exists = (await q(env, u, 'SELECT deleted FROM players WHERE id = ?', id))[0];
    if (!exists || exists.deleted) {
      const { n } = (await q(env, u, 'SELECT COUNT(*) AS n FROM players WHERE deleted = 0'))[0];
      if (n >= MAX_PLAYERS) return json({ error: `Limite de ${MAX_PLAYERS} jogadores atingido.` }, 409);
    }
    const now = Date.now();
    await q(env, u, 'INSERT INTO players (id, data, updated, deleted) VALUES (?, ?, ?, 0) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated, deleted = 0', id, JSON.stringify(body), now);
    return json({ id, updated: now, deleted: false, ...body });
  }

  if (id && req.method === 'DELETE') {
    const now = Date.now();
    await q(env, u, 'UPDATE players SET deleted = 1, updated = ? WHERE id = ?', now, id);
    return json({ id, updated: now, deleted: true });
  }

  return json({ error: 'Método não suportado.' }, 405);
}

// ---------- Referências de desempenho por herói ----------
// O navegador baixa as referências do OpenDota (/benchmarks) e envia para cá; o Worker só guarda
// e compartilha com o grupo, porque o OpenDota costuma limitar chamadas vindas da Cloudflare.
const BENCH_TTL = 30 * 864e5;
const okPts = a => Array.isArray(a) && a.length > 0 && a.length <= 20 && a.every(x => Array.isArray(x) && x.length === 2 && x.every(n => typeof n === 'number' && isFinite(n)));
async function bench(req, env, url, u) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env, u);
  if (req.method === 'POST') {
    const b = await req.json().catch(() => null), now = Date.now(); let saved = 0;
    for (const [id, d] of Object.entries((b && b.heroes) || {}).slice(0, 60)) {
      const h = Number(id);
      if (!(h > 0 && h < 1000) || !d || !okPts(d.gpm) || !okPts(d.xpm)) continue;
      const keep = { v: 2 };
      for (const k of ['gpm', 'xpm', 'lhpm', 'kpm', 'hdpm', 'hhpm', 'td']) keep[k] = okPts(d[k]) ? d[k] : [];
      await q(env, u, 'INSERT INTO bench (hero, data, at) VALUES (?, ?, ?) ON CONFLICT(hero) DO UPDATE SET data = excluded.data, at = excluded.at', h, JSON.stringify(keep), now);
      saved++;
    }
    return json({ saved });
  }
  const ids = [...new Set((url.searchParams.get('heroes') || '').split(',').map(Number).filter(n => n > 0 && n < 1000))].slice(0, 200);
  if (!ids.length) return json({ heroes: {}, missing: [] });
  const rows = await q(env, u, `SELECT hero, data, at FROM bench WHERE hero IN (${ids.map(() => '?').join(',')})`, ...ids);
  const heroes = {}, now = Date.now();
  // devolve também referências vencidas (com a data), para o navegador usá-las enquanto renova
  for (const r of rows) heroes[r.hero] = { ...JSON.parse(r.data), _at: r.at };
  return json({ heroes, missing: ids.filter(id => !heroes[id] || now - heroes[id]._at >= BENCH_TTL) });
}

// ---------- Histórico de composições (rodízio) ----------
async function history(req, env, url, u) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env, u);
  if (req.method === 'GET') {
    const days = Math.min(90, Number(url.searchParams.get('days') || 14));
    const rows = await q(env, u, 'SELECT id, at, data FROM history WHERE at >= ? ORDER BY at DESC LIMIT 200', Date.now() - days * 864e5);
    return json({ rows: rows.map(r => ({ id: r.id, at: r.at, ...JSON.parse(r.data) })) });
  }
  if (req.method === 'POST') {
    const b = await req.json().catch(() => null);
    const players = (b && Array.isArray(b.players) ? b.players : []).slice(0, 5)
      .map(p => ({ id: String(p && p.id || '').slice(0, 40), pos: Number(p && p.pos) }))
      .filter(p => /^[\w-]+$/.test(p.id) && p.pos >= 1 && p.pos <= 5);
    if (!players.length) return json({ error: 'Composição inválida.' }, 400);
    const now = Date.now();
    await q(env, u, 'INSERT INTO history (at, data) VALUES (?, ?)', now, JSON.stringify({ players }));
    return json({ at: now, players });
  }
  return json({ error: 'Método não suportado.' }, 405);
}

// ---------- Match Review: partidas ranqueadas recentes do grupo ----------
// O navegador busca as partidas no OpenDota e envia para cá. Cada partida é guardada uma vez só (por Match Id),
// com os jogadores do grupo que estavam nela. Guarda só o necessário: início, vencedor, nível médio e,
// por jogador do grupo, o ID da conta, o lado, o herói (id do OpenDota) e a posição 1-5 (estimada pelo OpenDota).
// Quem completou o time sem ser do grupo entra com ID negativo (-1 a -10, pelo slot), só com lado, herói e posição. Nome e avatar vêm dos perfis no próprio app.
const REVIEW_DAYS = 14, REVIEW_MAX = 1000; // a Valve guarda os replays por cerca de 2 semanas
const isInt = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
async function reviews(req, env, url, u) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env, u);
  const cut = Math.floor(Date.now() / 1000) - REVIEW_DAYS * 86400;
  if (req.method === 'POST') {
    const b = await req.json().catch(() => null), now = Math.floor(Date.now() / 1000);
    const ms = [], ps = [];
    for (const m of (b && Array.isArray(b.matches) ? b.matches : []).slice(0, REVIEW_MAX)) {
      if (!Array.isArray(m)) continue;
      const [id, start, rw, avg, pl] = m;
      if (!isInt(id, 1, 1e13) || !isInt(start, cut, now + 3600) || !(rw === 0 || rw === 1) || !Array.isArray(pl)) continue;
      // conta do grupo (ID da Steam) ou jogador de fora do grupo (-1 a -10, o slot na partida; a conta dele não é guardada)
      const players = pl.slice(0, 10).filter(p => Array.isArray(p) && (isInt(p[0], 1, 4294967295) || isInt(p[0], -10, -1)) && (p[1] === 0 || p[1] === 1));
      if (!players.length) continue;
      ms.push([id, start, rw, isInt(avg, 10, 99) ? avg : null]);
      for (const p of players) ps.push([id, p[0], p[1], isInt(p[2], 1, 1000) ? p[2] : null, isInt(p[3], 1, 5) ? p[3] : null]);
    }
    // Duas instruções no total, qualquer que seja a quantidade (json_each), para ficar longe do limite de consultas do D1.
    if (ms.length) {
      await q(env, u, `INSERT INTO review_matches (id, start, rw, avg)
        SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]') FROM json_each(?) WHERE true
        ON CONFLICT(id) DO UPDATE SET avg = excluded.avg WHERE excluded.avg IS NOT NULL AND review_matches.avg IS NOT excluded.avg`, JSON.stringify(ms));
      await q(env, u, `INSERT INTO review_players (match_id, account_id, radiant, hero, pos)
        SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), json_extract(value, '$[4]') FROM json_each(?) WHERE true
        ON CONFLICT(match_id, account_id) DO UPDATE SET hero = COALESCE(excluded.hero, review_players.hero), pos = COALESCE(excluded.pos, review_players.pos) WHERE excluded.hero IS NOT NULL OR excluded.pos IS NOT NULL`, JSON.stringify(ps));
    }
    // limpeza: nada além de 14 dias
    await q(env, u, 'DELETE FROM review_reports WHERE match_id IN (SELECT id FROM review_matches WHERE start < ?)', cut);
    await q(env, u, 'DELETE FROM review_players WHERE match_id IN (SELECT id FROM review_matches WHERE start < ?)', cut);
    await q(env, u, 'DELETE FROM review_matches WHERE start < ?', cut);
    return json({ saved: ms.length });
  }
  if (req.method === 'GET') {
    const rows = await q(env, u, `SELECT m.id, m.start, m.rw, m.avg, p.account_id, p.radiant, p.hero, p.pos FROM review_matches m
      JOIN review_players p ON p.match_id = m.id WHERE m.start >= ? ORDER BY m.start DESC, m.id`, cut);
    const out = [], at = new Map();
    for (const r of rows) {
      let m = at.get(r.id);
      if (!m) { m = [r.id, r.start, r.rw, r.avg, []]; at.set(r.id, m); out.push(m); }
      m[4].push([r.account_id, r.radiant, r.hero ?? null, r.pos ?? null]);
    }
    return json({ now: Date.now(), days: REVIEW_DAYS, rows: out });
  }
  return json({ error: 'Método não suportado.' }, 405);
}

// ---------- dota2.ai ----------
// Relatórios por jogador do dota2.ai (github.com/qianhaoq/dota2.ai, licença PolyForm Noncommercial), pela API pública
// e gratuita do site, sem chave. O navegador não chama o dota2.ai direto porque o site não libera CORS.
// Só atende partidas que estão no Match Review, para o Worker não virar um proxy aberto.
// Relatórios prontos ficam no D1 (review_reports) e são apagados junto com a partida, depois de 14 dias.
const D2AI = 'https://dota2.ai/api/agent/';
async function d2aiFetch(u, path, init) {
  let r; u.d2ai++;
  try { r = await fetch(D2AI + path, { ...init, headers: { accept: 'application/json', ...(init && init.body ? { 'content-type': 'application/json' } : {}) } }); }
  catch (e) { return { status: 502, body: { error: 'O dota2.ai não respondeu.' } }; }
  const body = await r.json().catch(() => null);
  const retry = r.headers.get('retry-after');
  if (r.status === 429) u.d2lim++;
  if (r.status === 429) return { status: 429, body: { error: 'Limite de análises do dota2.ai atingido.', retry_after: retry ? Number(retry) || null : null } };
  if (!body) return { status: 502, body: { error: `O dota2.ai respondeu ${r.status} sem dados.` } };
  return { status: r.status, body };
}
async function d2ai(req, env, url, u, id, op) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env, u);
  const cut = Math.floor(Date.now() / 1000) - REVIEW_DAYS * 86400;
  const known = await q(env, u, 'SELECT id FROM review_matches WHERE id = ? AND start >= ?', id, cut);
  if (!known.length) return json({ error: 'Partida fora da Análise de Partidas (só partidas do grupo dos últimos 14 dias).' }, 404);
  const out = ({ status, body }) => json(body, status);
  if (op === 'scoreboard' && req.method === 'GET') {
    const { status, body } = await d2aiFetch(u, id + '/scoreboard');
    if (status !== 200 || !Array.isArray(body.players)) return out({ status: status === 200 ? 502 : status, body: body.error ? body : { error: 'Placar indisponível no dota2.ai.' } });
    // só o que a tela usa
    const m = body.match || {};
    return json({
      match: { duration: m.duration ?? null, radiant_win: m.radiant_win ?? null, replay_available: m.replay_available ?? null },
      players: body.players.map(p => ({
        account_id: p.account_id ?? null, radiant: !!p.radiant,
        hero: p.hero ? { slug: p.hero.slug, name: p.hero.en, icon: p.hero.icon || p.hero.img || null } : null,
        kda: p.kda || null, gpm: p.gpm ?? null, xpm: p.xpm ?? null, net_worth: p.net_worth ?? null, last_hits: p.last_hits ?? null, level: p.level ?? null
      }))
    });
  }
  if (op === 'status' && req.method === 'GET') {
    const { status, body } = await d2aiFetch(u, id);
    if (status !== 200) return out({ status, body });
    return json({ trace: !!body.trace, degraded: !!body.degraded_available, parse: body.parse || null });
  }
  if (op === 'prepare' && req.method === 'POST') return out(await d2aiFetch(u, id + '/prepare', { method: 'POST', body: '{}' }));
  if (op === 'review') {
    const hero = req.method === 'POST' ? ((await req.json().catch(() => ({}))) || {}).hero : url.searchParams.get('hero');
    if (!/^[a-z0-9_]{2,40}$/.test(hero || '')) return json({ error: 'Herói inválido.' }, 400);
    if (req.method === 'GET') {
      const saved = await q(env, u, 'SELECT data, at FROM review_reports WHERE match_id = ? AND hero = ?', id, hero);
      if (saved.length) return json({ status: 'ready', saved: saved[0].at, review: JSON.parse(saved[0].data) });
      const { status, body } = await d2aiFetch(u, `${id}/review?hero=${hero}&lang=en`);
      if (status === 200 && body.status === 'ready' && body.review) {
        await q(env, u, 'INSERT OR REPLACE INTO review_reports (match_id, hero, data, at) VALUES (?, ?, ?, ?)', id, hero, JSON.stringify(body.review), Date.now());
        return json({ status: 'ready', saved: Date.now(), review: body.review });
      }
      // andamento: não repassa os passos internos da análise
      return json({ status: body.status || 'error', error: body.error || body.message || null, retry_after: body.retry_after ?? null }, status === 404 ? 200 : status);
    }
    if (req.method === 'POST') {
      const { status, body } = await d2aiFetch(u, id + '/review', { method: 'POST', body: JSON.stringify({ hero, lang: 'en' }) });
      if (status === 200 || status === 202) u.d2rv++;
      return json({ status: body.status || 'error', error: body.error || body.message || null, retry_after: body.retry_after ?? null }, status === 404 ? 200 : status);
    }
  }
  return json({ error: 'Método não suportado.' }, 405);
}

// ---------- Plano de jogo (Claude) ----------
// Quando o Assistente de Seleção termina, o app pede um plano curto para a partida: um plano geral do time e até 3
// dicas por jogador. O texto é escrito pelo Claude (API da Anthropic), com a chave do grupo guardada no secret
// ANTHROPIC_API_KEY (organização compartilhada no Console da Anthropic; os créditos são de todos).
// Contexto enviado ao modelo: os 10 heróis (nomes e papéis do OpenDota), as posições (as do inimigo são estimadas), os
// confrontos de rota do dota2.ai (/api/agent/matchup, gratuito e sem IA) e quantas partidas cada jogador tem com o herói.
// Cada plano fica guardado no D1 (tabela plans) pela chave da seleção: a mesma seleção, no mesmo idioma, não gasta de novo.
// O Worker não tem login, então há um teto de planos novos por dia (PLAN_DAY_MAX) para limitar o gasto se alguém abusar.
const PLAN_MODEL = 'claude-opus-5-5';
const PLAN_DAY_MAX = 30;
const PLAN_DAYS = 30; // planos guardados por 30 dias
const PLAN_KEY_RX = /^(pt|en)\|\d{1,3}(?:\.\d{1,3}){4}\|\d{1,3}(?:\.\d{1,3}){4}\|\d{1,12}(?:\.\d{1,12}){4}\|[0-8](?:\|[rd])?$/;
const RANK_GRP = ['', 'hg', 'hg', 'ca', 'ca', 'la', 'la', 'di', 'di'];
const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    team: {
      type: 'object',
      properties: {
        plan: { type: 'string', description: 'Team game plan, at most 3 short sentences.' },
        win: { type: 'string', description: 'How this draft wins the game, one short sentence.' },
        watch: { type: 'string', description: 'The main enemy threat and how to answer it, one short sentence.' }
      },
      required: ['plan', 'win', 'watch'], additionalProperties: false
    },
    players: {
      type: 'array',
      description: 'Exactly one entry per position 1 to 5 of our team.',
      items: {
        type: 'object',
        properties: {
          pos: { type: 'integer', description: 'Position 1 to 5.' },
          job: { type: 'string', description: 'Main job in this match, at most 6 words (e.g. farm and carry late, fight early, pressure the enemy mid).' },
          tips: { type: 'array', items: { type: 'string' }, description: '1 to 3 tips, each at most 25 words, specific to this matchup.' }
        },
        required: ['pos', 'job', 'tips'], additionalProperties: false
      }
    }
  },
  required: ['team', 'players'], additionalProperties: false
};

// Chave da seleção: idioma | heróis do seu time (Pos 1→5) | heróis do inimigo (Pos estimada 1→5) | contas (0 = Outro) | faixa de rank (0 = desconhecida)
// | lado do seu time (r = Radiant, d = Dire; ausente nas seleções de antes do passo do lado)
function planParse(body) {
  if (!body || typeof body !== 'object') return null;
  const lang = body.lang === 'en' ? 'en' : 'pt';
  const hero = v => Number.isInteger(v) && v > 0 && v < 1000 ? v : null;
  const us = Array.isArray(body.us) ? body.us : [], them = Array.isArray(body.them) ? body.them : [];
  if (us.length !== 5 || them.length !== 5) return null;
  const uh = us.map(x => hero(x && x.hero)), th = them.map(x => hero(x && x.hero));
  if (uh.includes(null) || th.includes(null) || new Set([...uh, ...th]).size !== 10) return null;
  const acc = us.map(x => (x && Number.isInteger(x.acc) && x.acc > 0 && x.acc < 1e12) ? x.acc : 0);
  const num = (v, max) => Number.isInteger(v) && v >= 0 && v <= max ? v : 0;
  const unsure = them.map(x => !!(x && x.sure === false));
  const players = us.map((x, i) => ({ pos: i + 1, hero: uh[i], acc: acc[i], games: num(x.games, 1e5), wins: Math.min(num(x.wins, 1e5), num(x.games, 1e5)), rank: num(x.rank, 99) }));
  const bracket = num(body.bracket, 8);
  const side = body.side === 'radiant' || body.side === 'dire' ? body.side : '';
  const key = `${lang}|${uh.join('.')}|${th.join('.')}|${acc.join('.')}|${bracket}${side ? '|' + side[0] : ''}`;
  return { lang, key, players, them: th, unsure, bracket, side };
}

let heroConst = null;
async function planHeroes() {
  if (heroConst) return heroConst;
  try {
    const r = await fetch('https://api.opendota.com/api/constants/heroes', { cf: { cacheTtl: 86400 } });
    const j = r.ok ? await r.json() : null;
    if (j) { heroConst = {}; for (const h of Object.values(j)) if (h && h.id) heroConst[h.id] = { name: h.localized_name, slug: String(h.name || '').replace('npc_dota_hero_', ''), roles: h.roles || [], attack: h.attack_type || '' }; }
  } catch (e) { /* sem a lista, o plano usa só os ids */ }
  return heroConst || {};
}

// Confrontos de rota do dota2.ai: cada herói nosso contra os heróis da rota em frente (Pos estimadas do inimigo).
// Safe lane (1+5) x offlane deles (3+4); Mid x Mid; offlane (3+4) x safe lane deles (1+5). São 10 consultas estáticas.
const PLAN_LANES = [[1, [3, 4]], [5, [3, 4]], [2, [2]], [3, [1, 5]], [4, [1, 5]]];
async function planMatchups(u, H, p) {
  const rank = RANK_GRP[p.bracket] || '';
  const jobs = [];
  for (const [mine, vs] of PLAN_LANES) for (const v of vs) {
    const a = H[p.players[mine - 1].hero], b = H[p.them[v - 1]];
    if (!a || !b || !a.slug || !b.slug) continue;
    jobs.push((async () => {
      u.d2ai++;
      try {
        const r = await fetch(`${D2AI}matchup?hero=${a.slug}&vs=${b.slug}${rank ? '&rank=' + rank : ''}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000), cf: { cacheTtl: 86400 } });
        if (r.status === 429) u.d2lim++;
        const j = r.ok ? await r.json() : null;
        const lines = j && j.lines && Array.isArray(j.lines.en) ? j.lines.en : null;
        return lines ? `Our Pos ${mine} ${a.name} vs their Pos ${v} ${b.name}:\n` + lines.slice(0, 16).map(s => '  ' + String(s).slice(0, 220)).join('\n') : null;
      } catch (e) { return null; }
    })());
  }
  return (await Promise.all(jobs)).filter(Boolean);
}

// Radiant: safe lane embaixo (bot) e offlane em cima (top); Dire: o contrário. O inimigo está sempre do outro lado.
function planSide(side) {
  if (!side) return null;
  const rad = side === 'radiant';
  return { us: rad ? 'Radiant' : 'Dire', them: rad ? 'Dire' : 'Radiant', safe: rad ? 'bot' : 'top', off: rad ? 'top' : 'bot' };
}
function planPrompt(p, H, mu) {
  const sd = planSide(p.side);
  const POS = sd
    ? { 1: `Carry (safe lane, ${sd.safe})`, 2: 'Mid', 3: `Offlane (${sd.off})`, 4: `Soft support (offlane, ${sd.off})`, 5: `Hard support (safe lane, ${sd.safe})` }
    : { 1: 'Carry (safe lane)', 2: 'Mid', 3: 'Offlane', 4: 'Soft support (offlane)', 5: 'Hard support (safe lane)' };
  const hd = id => { const h = H[id]; return h ? `${h.name} (${h.attack}; ${h.roles.join(', ')})` : `hero id ${id}`; };
  const rank = RANK_GRP[p.bracket] ? ['', 'Herald–Guardian', 'Herald–Guardian', 'Crusader–Archon', 'Crusader–Archon', 'Legend–Ancient', 'Legend–Ancient', 'Divine–Immortal', 'Divine–Immortal'][p.bracket] : 'unknown';
  const us = p.players.map(x => `- Pos ${x.pos} ${POS[x.pos]}: ${hd(x.hero)}. ` + (x.acc ? (x.games ? `This player has ${x.games} public matches on this hero (${Math.round(x.wins / x.games * 100)}% won).` : 'This player has never played this hero in public matches.') : 'Player from outside the group, no data.')).join('\n');
  const them = p.them.map((h, i) => `- Pos ${i + 1} (${p.unsure && p.unsure[i] ? 'uncertain: this hero could play another position' : 'estimated'}): ${hd(h)}`).join('\n');
  const side = sd
    ? `Our team plays on the ${sd.us} side; the enemy is ${sd.them}. Our safe lane is the ${sd.safe} lane and our offlane is the ${sd.off} lane; the enemy safe lane is the ${sd.off} lane and their offlane is the ${sd.safe} lane.`
    : 'Map side: unknown.';
  return `Ranked All Pick, Dota 2 pub match. Our team's rank bracket: ${rank}.
${side}

Our team (positions are certain):
${us}

Enemy team (positions estimated from where each hero is usually played):
${them}

Lane matchup data from dota2.ai (public and pro match statistics, not this match):
${mu.length ? mu.join('\n') : '(unavailable for this draft)'}

Write the game plan for our team.`;
}

async function planClaude(env, p, prompt) {
  const lang = p.lang === 'en' ? 'English' : 'Brazilian Portuguese';
  const sd = planSide(p.side);
  // o lado muda o mapa: quem lê precisa saber se a safe lane/offlane citada é a de cima ou a de baixo
  const sideRule = sd ? `
Our team is ${sd.us}. Every time you mention a lane by role (safe lane, offlane, lane segura, hard lane), add the map lane in parentheses: our safe lane (${sd.safe}), our offlane (${sd.off}); for the enemy, their safe lane (${sd.off}) and their offlane (${sd.safe}). Use the side when it matters (rune and Roshan or Tormentor access, ward spots near our base).` : '';
  const system = `You are a Dota 2 coach writing a short pre-game plan for a 5-stack of friends right after the draft, read on a phone while the match loads.
Write every text field in ${lang}. Keep Dota terms in English as players use them (hero, item and ability names, Carry, Mid, Offlane, Support, gank, farm, push, Roshan, BKB, smoke, Tormentor).
Be concrete and specific to these 10 heroes: name the enemy heroes, the items or timings that matter and who to focus or avoid. Use the matchup data when it is relevant; never invent statistics or percentages that are not in it.
Enemy positions are estimates; if a hero could be played elsewhere, plan for the likely case.
Team: a plan of at most 3 short sentences, the win condition in one sentence, and the main enemy threat with its answer in one sentence.
Players: one entry per position 1 to 5. A job of at most 6 words saying what this player must focus on in this match, then up to 3 tips of at most 25 words each. No generic advice that applies to every game.${sideRule}`;
  // Tentativas em ordem: a primeira usa saída estruturada e fallback do servidor; se a API recusar o pedido (400), tenta de
  // novo sem o fallback e, por fim, pedindo o JSON só pelas instruções. Assim um recurso que a API não aceite para esta
  // conta ou modelo não derruba o plano, e o erro devolvido traz a mensagem da própria API.
  const fmt = { type: 'json_schema', schema: PLAN_SCHEMA };
  const tries = [
    { beta: 'server-side-fallback-2026-07-01', extra: { fallbacks: 'default' }, oc: { effort: 'low', format: fmt } },
    { oc: { effort: 'low', format: fmt } },
    { oc: { effort: 'low' }, sys: `\nReply with only one JSON object, no other text, that follows this JSON schema:\n${JSON.stringify(PLAN_SCHEMA)}` }
  ];
  let r, j, msgs = [];
  for (let i = 0; i < tries.length; i++) {
    const t = tries[i];
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21', ...(t.beta ? { 'anthropic-beta': t.beta } : {}) },
        body: JSON.stringify({ model: PLAN_MODEL, max_tokens: 16000, system: system + (t.sys || ''), output_config: t.oc, ...(t.extra || {}), messages: [{ role: 'user', content: prompt }] })
      });
    } catch (e) { return { status: 502, body: { error: 'A API da Anthropic não respondeu.' } }; }
    j = await r.json().catch(() => null);
    if (r.ok) { j.attempt = i + 1; break; }
    const msg = String(j && j.error && j.error.message || '').slice(0, 300);
    console.log(`plan: tentativa ${i + 1} -> ${r.status} ${msg}`);
    if (r.status === 400 && !/credit balance/i.test(msg) && i < tries.length - 1) { msgs.push(msg); continue; }
    if (r.status === 401 || r.status === 403) return { status: 502, body: { error: 'A chave da Anthropic no Worker foi recusada. Confira o secret ANTHROPIC_API_KEY.' } };
    if (r.status === 429) return { status: 429, body: { error: 'Limite da API da Anthropic atingido. Tente de novo em alguns minutos.' } };
    if (/credit balance/i.test(msg)) return { status: 402, body: { error: 'A organização do grupo na Anthropic está sem créditos.' } };
    return { status: 502, body: { error: msg ? `A API da Anthropic respondeu ${r.status}: ${msg}` : `A API da Anthropic respondeu ${r.status}.`, details: msgs } };
  }
  if (!j || j.stop_reason === 'refusal') return { status: 502, body: { error: 'O Claude não gerou o plano desta seleção.' } };
  if (j.stop_reason === 'max_tokens') return { status: 502, body: { error: 'O plano saiu incompleto. Tente de novo.' } };
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  let plan; try { plan = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) { return { status: 502, body: { error: 'O Claude devolveu um plano em formato inválido.' } }; }
  const s = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const players = [1, 2, 3, 4, 5].map(pos => {
    const x = (Array.isArray(plan.players) ? plan.players : []).find(y => y && y.pos === pos) || {};
    return { pos, job: s(x.job, 80), tips: (Array.isArray(x.tips) ? x.tips : []).map(t => s(t, 240)).filter(Boolean).slice(0, 3) };
  });
  const tm = plan.team || {};
  return { status: 200, body: { team: { plan: s(tm.plan, 600), win: s(tm.win, 240), watch: s(tm.watch, 240) }, players, model: j.model || PLAN_MODEL, attempt: j.attempt, usage: { in: j.usage?.input_tokens || 0, out: j.usage?.output_tokens || 0 } } };
}

async function plan(req, env, url, u) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env, u);
  const configured = !!env.ANTHROPIC_API_KEY;
  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
  const left = async () => Math.max(0, PLAN_DAY_MAX - (await q(env, u, 'SELECT COUNT(*) AS n FROM plans WHERE at >= ?', dayStart.getTime()))[0].n);
  if (req.method === 'GET') {
    const key = url.searchParams.get('k') || '';
    if (!PLAN_KEY_RX.test(key)) return json({ error: 'Seleção inválida.' }, 400);
    const saved = await q(env, u, 'SELECT data, at FROM plans WHERE key = ?', key);
    if (saved.length) return json({ status: 'ready', saved: saved[0].at, plan: JSON.parse(saved[0].data), configured });
    return json({ status: 'none', configured, left: await left(), max: PLAN_DAY_MAX });
  }
  if (req.method !== 'POST') return json({ error: 'Método não suportado.' }, 405);
  const p = planParse(await req.json().catch(() => null));
  if (!p) return json({ error: 'Seleção inválida: são 5 heróis de cada time, sem repetir.' }, 400);
  const saved = await q(env, u, 'SELECT data, at FROM plans WHERE key = ?', p.key);
  if (saved.length) return json({ status: 'ready', saved: saved[0].at, plan: JSON.parse(saved[0].data), configured });
  if (!configured) return json({ error: 'O plano de jogo ainda não foi configurado: falta a chave da Anthropic (secret ANTHROPIC_API_KEY) no Worker.', status: 'unconfigured' }, 503);
  if (!(await left())) return json({ error: `Limite de ${PLAN_DAY_MAX} planos novos por dia atingido. Volta a liberar à meia-noite (UTC).` }, 429);
  const H = await planHeroes();
  const mu = await planMatchups(u, H, p);
  const { status, body } = await planClaude(env, p, planPrompt(p, H, mu));
  if (status !== 200) return json(body, status);
  body.matchups = mu.length;
  const now = Date.now();
  await q(env, u, 'INSERT OR REPLACE INTO plans (key, data, at) VALUES (?, ?, ?)', p.key, JSON.stringify(body), now);
  await q(env, u, 'DELETE FROM plans WHERE at < ?', now - PLAN_DAYS * 864e5);
  return json({ status: 'ready', saved: now, plan: body, configured });
}

// ---------- Sinergia e counter (partidas públicas do OpenDota) ----------
// O OpenDota não tem rota de duplas de heróis e o Explorer (SQL) não aguenta essas consultas. Então o Worker coleta
// partidas por conta própria: a cada minuto, uma página de /publicMatches (100 partidas, ~4 h atrás, quando já terminaram)
// e soma as ranqueadas All Pick (lobby 7, modo 22) com os 10 heróis nos contadores do dia.
// Contadores de um dia: 3 tabelas de 160 x 160 posições, cada uma com [partidas, vitórias] em Uint16 (um dia tem
// ~40 mil partidas coletadas, abaixo do limite de 65.535):
//   R[a][b]: a e b juntos no Radiant (a = b: o herói no Radiant), vitórias do Radiant
//   D[a][b]: o mesmo no Dire, vitórias do Dire
//   V[a][b]: a no Radiant contra b no Dire, vitórias do Radiant
// Gravados em base64 numa linha por dia (307 KB): 1 escrita por minuto e nenhum processamento pesado ao ler.
// Usa ~1.440 chamadas/dia ao OpenDota (limite gratuito 2.000/dia por IP; as chamadas saem do IP da Cloudflare).
const DUO_H = 160, DUO_T = DUO_H * DUO_H * 2, DUO_DAYS = 3, DUO_IDS_PER_MIN = 1044, DUO_AGE = 4 * 3600;
const duoIdx = (t, a, b) => t * DUO_T + (a * DUO_H + b) * 2;
function duoDecode(b64) {
  if (!b64) return new Uint16Array(DUO_T * 3);
  const bin = atob(b64), n = bin.length, bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
  return new Uint16Array(bytes.buffer);
}
function duoEncode(arr) {
  const bytes = new Uint8Array(arr.buffer); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const duoOk = t => Array.isArray(t) && t.length === 5 && t.every(h => Number.isInteger(h) && h > 0 && h < DUO_H) && new Set(t).size === 5;

async function collectDuos(env) {
  const u = newUsage(); u.req = 0;
  if (!env.DB) return;
  await init(env, u);
  const od = async lt => {
    const r = await fetch('https://api.opendota.com/api/publicMatches' + (lt ? '?less_than_match_id=' + lt : ''), { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('OpenDota ' + r.status);
    return r.json();
  };
  try {
    const cur = await q(env, u, "SELECT v FROM meta WHERE k = 'duo_cursor'");
    let cursor = cur.length ? Number(cur[0].v) : 0;
    if (!cursor) { const top = await od(0); cursor = Math.max(...top.map(m => m.match_id)) - 250 * DUO_IDS_PER_MIN; }
    const page = await od(cursor);
    const now = Date.now() / 1000;
    const good = page.filter(m => m.lobby_type === 7 && m.game_mode === 22 && m.duration >= 600 && duoOk(m.radiant_team) && duoOk(m.dire_team));
    const byDay = {};
    for (const m of good) (byDay[new Date(m.start_time * 1000).toISOString().slice(0, 10)] ||= []).push(m);
    for (const [day, ms] of Object.entries(byDay)) {
      const row = await q(env, u, 'SELECT n, data FROM duo_days WHERE day = ?', day);
      const arr = duoDecode(row.length ? row[0].data : null);
      for (const m of ms) {
        const R = m.radiant_team, D = m.dire_team, rw = m.radiant_win ? 1 : 0;
        for (const a of R) for (const b of R) { const i = duoIdx(0, a, b); arr[i]++; arr[i + 1] += rw; }
        for (const a of D) for (const b of D) { const i = duoIdx(1, a, b); arr[i]++; arr[i + 1] += 1 - rw; }
        for (const a of R) for (const b of D) { const i = duoIdx(2, a, b); arr[i]++; arr[i + 1] += rw; }
      }
      await q(env, u, 'INSERT OR REPLACE INTO duo_days (day, n, data) VALUES (?, ?, ?)', day, (row.length ? row[0].n : 0) + ms.length, duoEncode(arr));
    }
    // avança com o tempo real (~1.044 match ids por minuto) e corrige para a página ficar ~4 h atrás
    const newest = page.length ? Math.max(...page.map(m => m.start_time)) : now - DUO_AGE;
    const fix = Math.max(-60000, Math.min(60000, Math.round((now - newest - DUO_AGE) * 17.4 * 0.3)));
    cursor += DUO_IDS_PER_MIN + fix;
    await q(env, u, "INSERT OR REPLACE INTO meta (k, v) VALUES ('duo_cursor', ?)", String(cursor));
    const old = new Date(Date.now() - (DUO_DAYS + 1) * 864e5).toISOString().slice(0, 10);
    await q(env, u, 'DELETE FROM duo_days WHERE day < ?', old);
  } catch (e) { console.log('duos: ' + e.message); }
  await record(env, u);
}

async function duos(env, url, u) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env, u);
  const side = url.searchParams.get('side') === 'd' ? 'd' : 'r';
  const list = k => (url.searchParams.get(k) || '').split('.').map(Number);
  const us = list('us'), them = list('them');
  if (!duoOk(us) || !duoOk(them) || new Set([...us, ...them]).size !== 10) return json({ error: 'Seleção inválida: são 5 heróis de cada time, sem repetir.' }, 400);
  const since = new Date(Date.now() - DUO_DAYS * 864e5).toISOString().slice(0, 10);
  const rows = await q(env, u, 'SELECT day, n, data FROM duo_days WHERE day >= ? ORDER BY day', since);
  const arrs = rows.map(r => duoDecode(r.data)), n = rows.reduce((s, r) => s + r.n, 0);
  const sum = (t, a, b) => { let g = 0, w = 0; for (const x of arrs) { const i = duoIdx(t, a, b); g += x[i]; w += x[i + 1]; } return [g, w]; };
  // tabela de cada time: nosso lado (r = Radiant) e o do inimigo; vitórias sempre do time do herói consultado
  const tu = side === 'r' ? 0 : 1, tt = side === 'r' ? 1 : 0;
  const out = { side, n, days: rows.map(r => r.day), b: {}, p: {}, c: {} };
  for (const h of us) out.b[h] = sum(tu, h, h);
  for (const h of them) out.b[h] = sum(tt, h, h);
  const pairs = (l, t) => { for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) { const a = Math.min(l[i], l[j]), b = Math.max(l[i], l[j]); out.p[a + '.' + b] = sum(t, a, b); } };
  pairs(us, tu); pairs(them, tt);
  for (const a of us) for (const b of them) {
    if (side === 'r') out.c[a + '.' + b] = sum(2, a, b);
    else { const [g, w] = sum(2, b, a); out.c[a + '.' + b] = [g, g - w]; }
  }
  return json(out);
}

// ---------- Disponibilidade do Dota 2 ----------
// IGCVersion_570/GetServerVersion é uma rota oficial da Valve, sem chave, respondida pelo Game Coordinator do
// Dota 2 (o servidor que forma as partidas). Sem CORS, por isso passa pelo Worker. gc: true (respondeu com
// success), false (respondeu sem success) ou null (não respondeu em 6 s ou deu erro HTTP).
async function dota2(u) {
  const t0 = Date.now();
  u.steam++;
  try {
    const r = await fetch('https://api.steampowered.com/IGCVersion_570/GetServerVersion/v1/', { signal: AbortSignal.timeout(6000), cf: { cacheTtl: 30 } });
    const j = r.ok ? await r.json().catch(() => null) : null;
    const res = j && j.result;
    return json({ gc: res ? res.success === true : null, version: res && res.active_version || null, ms: Date.now() - t0, http: r.status, at: Date.now() });
  } catch (e) {
    return json({ gc: null, version: null, ms: Date.now() - t0, error: e.name === 'TimeoutError' ? 'A Valve não respondeu em 6 s' : e.message, at: Date.now() });
  }
}

async function steam(url, env, u) {
  const path = url.searchParams.get('path') || '';
  const key = env.STEAM_KEY;
  let id64 = null, m;
  if ((m = path.match(/^id\/([^\/]+)$/))) {
    u.steam++;
    const r = await fetch(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${key}&vanityurl=${encodeURIComponent(m[1])}`).then(r => r.json());
    if (r.response && r.response.success === 1) id64 = r.response.steamid;
  } else if ((m = path.match(/^profiles\/(\d{17})$/))) id64 = m[1];
  let name = null, avatar = null;
  if (id64) {
    u.steam++;
    const s = await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${key}&steamids=${id64}`).then(r => r.json());
    const p = s.response && s.response.players && s.response.players[0];
    if (p) { name = p.personaname; avatar = p.avatarmedium; }
  }
  return json({ steamid: id64, name, avatar });
}

export default {
  async fetch(req, env, ctx) {
    const u = newUsage();
    const done = res => { ctx.waitUntil(record(env, u)); return res; };
    if (req.method === 'OPTIONS') return done(new Response(null, { headers: CORS }));
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/players(?:\/([\w-]{1,40}))?\/?$/);
    try {
      if (m) return done(await players(req, env, url, m[1], u));
      if (/^\/usage\/?$/.test(url.pathname)) return done(await usage(env, u));
      if (/^\/dota2\/?$/.test(url.pathname)) return done(await dota2(u));
      if (/^\/bench\/?$/.test(url.pathname)) return done(await bench(req, env, url, u));
      if (/^\/history\/?$/.test(url.pathname)) return done(await history(req, env, url, u));
      if (/^\/reviews\/?$/.test(url.pathname)) return done(await reviews(req, env, url, u));
      if (/^\/plan\/?$/.test(url.pathname)) return done(await plan(req, env, url, u));
      if (/^\/duos\/?$/.test(url.pathname)) return done(await duos(env, url, u));
      const dm = url.pathname.match(/^\/d2ai\/(\d{1,13})\/(scoreboard|status|prepare|review)\/?$/);
      if (dm) return done(await d2ai(req, env, url, u, Number(dm[1]), dm[2]));
      return done(await steam(url, env, u));
    } catch (e) {
      return done(json({ error: 'Erro no servidor: ' + e.message }, 500));
    }
  },
  // cron em wrangler.toml: coleta de partidas para sinergia e counter
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(collectDuos(env));
  }
};
