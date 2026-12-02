// Cloudflare Worker do Dota Roles Assistant.
//
// Rotas:
//   GET    /?path=id/<nome> | profiles/<id64>   perfil da Steam (API oficial)
//   GET    /players?since=<ms>                  jogadores alterados desde <ms> (0 = todos)
//   PUT    /players/<id>                        cria ou atualiza um jogador {name, prefs, accounts: [{url}]}
//   DELETE /players/<id>                        remove um jogador
//
// Configuração no painel da Cloudflare (Settings → Bindings / Variables and Secrets):
//   STEAM_KEY  secret com a chave da Steam Web API
//   DB         banco D1 (a tabela é criada automaticamente)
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

let tableReady = false;
async function init(db) {
  if (tableReady) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0)').run();
  tableReady = true;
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

async function players(req, env, url, id) {
  if (!env.DB) return json({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await init(env.DB);

  if (req.method === 'GET' && !id) {
    const since = Number(url.searchParams.get('since') || 0);
    const { results } = await env.DB.prepare('SELECT id, data, updated, deleted FROM players WHERE updated >= ? ORDER BY updated').bind(since).all();
    const total = since ? null : (await env.DB.prepare('SELECT COUNT(*) AS n FROM players').first()).n;
    return json({
      now: Date.now(),
      total,
      rows: results.map(r => ({ id: r.id, updated: r.updated, deleted: !!r.deleted, ...(r.deleted ? {} : JSON.parse(r.data)) }))
    });
  }

  if (id && req.method === 'PUT') {
    const body = clean(await req.json().catch(() => null));
    if (!body) return json({ error: 'Dados inválidos.' }, 400);
    const exists = await env.DB.prepare('SELECT deleted FROM players WHERE id = ?').bind(id).first();
    if (!exists || exists.deleted) {
      const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM players WHERE deleted = 0').first();
      if (n >= MAX_PLAYERS) return json({ error: `Limite de ${MAX_PLAYERS} jogadores atingido.` }, 409);
    }
    const now = Date.now();
    await env.DB.prepare('INSERT INTO players (id, data, updated, deleted) VALUES (?, ?, ?, 0) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated, deleted = 0')
      .bind(id, JSON.stringify(body), now).run();
    return json({ id, updated: now, deleted: false, ...body });
  }

  if (id && req.method === 'DELETE') {
    const now = Date.now();
    await env.DB.prepare('UPDATE players SET deleted = 1, updated = ? WHERE id = ?').bind(now, id).run();
    return json({ id, updated: now, deleted: true });
  }

  return json({ error: 'Método não suportado.' }, 405);
}

async function steam(url, env) {
  const path = url.searchParams.get('path') || '';
  const key = env.STEAM_KEY;
  let id64 = null, m;
  if ((m = path.match(/^id\/([^\/]+)$/))) {
    const r = await fetch(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${key}&vanityurl=${encodeURIComponent(m[1])}`).then(r => r.json());
    if (r.response && r.response.success === 1) id64 = r.response.steamid;
  } else if ((m = path.match(/^profiles\/(\d{17})$/))) id64 = m[1];
  let name = null, avatar = null;
  if (id64) {
    const s = await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${key}&steamids=${id64}`).then(r => r.json());
    const p = s.response && s.response.players && s.response.players[0];
    if (p) { name = p.personaname; avatar = p.avatarmedium; }
  }
  return json({ steamid: id64, name, avatar });
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/players(?:\/([\w-]{1,40}))?\/?$/);
    try {
      if (m) return await players(req, env, url, m[1]);
      return await steam(url, env);
    } catch (e) {
      return json({ error: 'Erro no servidor: ' + e.message }, 500);
    }
  }
};
