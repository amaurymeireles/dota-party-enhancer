// Cloudflare Worker do Dota Roles Assistant.
//
// Rotas:
//   GET    /?path=id/<nome> | profiles/<id64>   perfil da Steam (API oficial)
//   GET    /players?since=<ms>                  jogadores alterados desde <ms> (0 = todos)
//   PUT    /players/<id>                        cria ou atualiza um jogador {name, prefs, accounts: [{url}]}
//   DELETE /players/<id>                        remove um jogador
//   GET    /usage                              uso do dia (UTC) e dos últimos 7 dias
//   GET    /stratz/player/<id>?days=&limit=    rank e posição/resultado das partidas (STRATZ)
//   GET    /stratz/raw/<id>                    resposta bruta do STRATZ (para diagnóstico)
//
// Configuração no painel da Cloudflare (Settings → Bindings / Variables and Secrets):
//   STEAM_KEY  secret com a chave da Steam Web API
//   DB         banco D1 (a tabela é criada automaticamente)
//   STRATZ_TOKEN  secret com o token da API do STRATZ (stratz.com/api)
//
// Para voltar à lista padrão do código (DEFAULT_PLAYERS em index.html),
// rode no console do D1:  DELETE FROM players;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,PUT,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type'
};
const MAX_PLAYERS = 40;

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' }
});

// Contadores de uso da requisição atual; gravados de uma vez no fim (tabela usage, 1 linha por dia UTC).
function newUsage() { return { req: 1, steam: 0, d1r: 0, d1w: 0, stratz: 0 }; }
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
  try { await q(env, u, 'ALTER TABLE usage ADD COLUMN stratz INTEGER NOT NULL DEFAULT 0'); } catch (e) { /* coluna já existe */ }
  tableReady = true;
}
const today = () => new Date().toISOString().slice(0, 10);
async function record(env, u) {
  if (!env.DB) return;
  try {
    await init(env, u);
    // a própria gravação do contador conta 1 leitura e 1 escrita
    await env.DB.prepare('INSERT INTO usage (day, req, steam, d1r, d1w, stratz) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(day) DO UPDATE SET req = req + excluded.req, steam = steam + excluded.steam, d1r = d1r + excluded.d1r, d1w = d1w + excluded.d1w, stratz = stratz + excluded.stratz')
      .bind(today(), u.req, u.steam, u.d1r + 1, u.d1w + 1, u.stratz).run();
  } catch (e) { /* a contagem nunca derruba a requisição */ }
}

async function usage(env, u) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env, u);
  const rows = await q(env, u, 'SELECT day, req, steam, d1r, d1w, stratz FROM usage ORDER BY day DESC LIMIT 7');
  const d = today(), t = rows.find(r => r.day === d) || { day: d, req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0 };
  const reset = new Date(); reset.setUTCHours(24, 0, 0, 0);
  return json({ day: d, now: Date.now(), resetAt: reset.getTime(), today: t, history: rows.reverse() });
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
  return { name, prefs, accounts };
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

// ---------- STRATZ ----------
const STRATZ_PAGE = 100;     // máximo por consulta no STRATZ
const STRATZ_MAX_PAGES = 30; // o plano gratuito do Worker permite 50 subrequisições por requisição
const STRATZ_QUERY = `query P($id: Long!, $take: Int!, $skip: Int!, $start: Long) {
  player(steamAccountId: $id) {
    steamAccount { name avatar seasonRank seasonLeaderboardRank }
    matches(request: { take: $take, skip: $skip, startDateTime: $start }) {
      id startDateTime didRadiantWin
      players(steamAccountId: $id) { isVictory position isRadiant }
    }
  }
}`;
async function stratzGql(env, u, variables) {
  if (!env.STRATZ_TOKEN) throw Object.assign(new Error('Token do STRATZ não configurado (secret STRATZ_TOKEN).'), { status: 503 });
  u.stratz++;
  const r = await fetch('https://api.stratz.com/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'authorization': `Bearer ${env.STRATZ_TOKEN}`, 'user-agent': 'STRATZ_API' },
    body: JSON.stringify({ query: STRATZ_QUERY, variables })
  });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch (e) { throw Object.assign(new Error(`STRATZ respondeu ${r.status} sem JSON`), { status: 502, raw: text.slice(0, 500) }); }
  if (r.status === 429) throw Object.assign(new Error('Limite de chamadas do STRATZ atingido.'), { status: 429 });
  if (!r.ok || j.errors) throw Object.assign(new Error('STRATZ: ' + ((j.errors && j.errors[0] && j.errors[0].message) || `status ${r.status}`)), { status: 502, raw: j });
  return j;
}
const POS = { POSITION_1: 1, POSITION_2: 2, POSITION_3: 3, POSITION_4: 4, POSITION_5: 5 };
async function stratz(url, env, u, kind, id) {
  const days = Number(url.searchParams.get('days') || 0), limit = Number(url.searchParams.get('limit') || 0);
  const start = days ? Math.floor(Date.now() / 1000) - days * 86400 : null;
  try {
    if (kind === 'raw') return json(await stratzGql(env, u, { id: Number(id), take: 5, skip: 0, start }));
    const want = limit || STRATZ_PAGE * STRATZ_MAX_PAGES;
    let acct = null, out = [], skip = 0;
    for (let page = 0; page < STRATZ_MAX_PAGES && out.length < want; page++) {
      const take = Math.min(STRATZ_PAGE, want - out.length);
      const p = (await stratzGql(env, u, { id: Number(id), take, skip, start })).data.player;
      if (!p) break;
      acct = acct || p.steamAccount;
      const ms = p.matches || [];
      for (const m of ms) {
        const me = (m.players || [])[0];
        if (!me) continue;
        // [posição 1-5 (0 = desconhecida), vitória 0/1]
        out.push([POS[me.position] || 0, me.isVictory ? 1 : 0]);
      }
      if (ms.length < take) break;
      skip += take;
    }
    return json({
      rank_tier: acct && acct.seasonRank || null,
      leaderboard: acct && acct.seasonLeaderboardRank || null,
      persona: acct && acct.name || null,
      avatar: acct && acct.avatar || null,
      truncated: !limit && out.length >= STRATZ_PAGE * STRATZ_MAX_PAGES,
      matches: out
    });
  } catch (e) {
    return json({ error: e.message, raw: e.raw }, e.status || 502);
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
      const sm = url.pathname.match(/^\/stratz\/(player|raw)\/(\d{1,12})\/?$/);
      if (sm) return done(await stratz(url, env, u, sm[1], sm[2]));
      return done(await steam(url, env, u));
    } catch (e) {
      return done(json({ error: 'Erro no servidor: ' + e.message }, 500));
    }
  }
};
