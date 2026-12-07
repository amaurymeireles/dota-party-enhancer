import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';

const MAXIMUM_PLAYERS = 40;

function sanitizePlayerInput(body) {
  if (!body || typeof body !== 'object') return null;
  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) return null;
  let preferences = null;
  if (Array.isArray(body.prefs)) {
    const parsed = body.prefs.map(Number);
    if (parsed.length === 5 && new Set(parsed).size === 5 && parsed.every(value => value >= 1 && value <= 5)) {
      preferences = parsed;
    }
  }
  const accounts = (Array.isArray(body.accounts) ? body.accounts : []).slice(0, 6)
    .map(entry => String((entry && entry.url) || '').trim().slice(0, 200))
    .filter(url => /^https:\/\/steamcommunity\.com\/(id|profiles)\/[^\/?#\s]+\/$/.test(url))
    .map(url => ({ url }));
  const vetos = Array.isArray(body.vetos)
    ? [...new Set(body.vetos.map(Number).filter(value => value >= 1 && value <= 5))].slice(0, 2)
    : [];
  return { name, prefs: preferences, vetos, accounts };
}

export async function handlePlayerRequests(request, env, url, playerId, usage) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);

  if (request.method === 'GET' && !playerId) {
    const sinceTimestamp = Number(url.searchParams.get('since') || 0);
    const results = await executeQuery(env, usage, 'SELECT id, data, updated, deleted FROM players WHERE updated >= ? ORDER BY updated', sinceTimestamp);
    const total = sinceTimestamp ? null : (await executeQuery(env, usage, 'SELECT COUNT(*) AS n FROM players'))[0].n;
    return jsonResponse({
      now: Date.now(),
      total,
      rows: results.map(row => ({ id: row.id, updated: row.updated, deleted: !!row.deleted, ...(row.deleted ? {} : JSON.parse(row.data)) }))
    });
  }

  if (playerId && request.method === 'PUT') {
    const sanitized = sanitizePlayerInput(await request.json().catch(() => null));
    if (!sanitized) return jsonResponse({ error: 'Dados inválidos.' }, 400);
    const existing = (await executeQuery(env, usage, 'SELECT deleted FROM players WHERE id = ?', playerId))[0];
    if (!existing || existing.deleted) {
      const { count } = (await executeQuery(env, usage, 'SELECT COUNT(*) AS count FROM players WHERE deleted = 0'))[0];
      if (count >= MAXIMUM_PLAYERS) return jsonResponse({ error: `Limite de ${MAXIMUM_PLAYERS} jogadores atingido.` }, 409);
    }
    const now = Date.now();
    await executeQuery(env, usage, 'INSERT INTO players (id, data, updated, deleted) VALUES (?, ?, ?, 0) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated, deleted = 0', playerId, JSON.stringify(sanitized), now);
    return jsonResponse({ id: playerId, updated: now, deleted: false, ...sanitized });
  }

  if (playerId && request.method === 'DELETE') {
    const now = Date.now();
    await executeQuery(env, usage, 'UPDATE players SET deleted = 1, updated = ? WHERE id = ?', now, playerId);
    return jsonResponse({ id: playerId, updated: now, deleted: true });
  }

  return jsonResponse({ error: 'Método não suportado.' }, 405);
}