import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';

export async function handleHistoryRequests(request, env, url, usage) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);

  if (request.method === 'GET') {
    const daysBack = Math.min(90, Number(url.searchParams.get('days') || 14));
    const rows = await executeQuery(env, usage, 'SELECT id, at, data FROM history WHERE at >= ? ORDER BY at DESC LIMIT 200', Date.now() - daysBack * 864e5);
    return jsonResponse({ rows: rows.map(row => ({ id: row.id, at: row.at, ...JSON.parse(row.data) })) });
  }

  if (request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const players = (body && Array.isArray(body.players) ? body.players : []).slice(0, 5)
      .map(player => ({ id: String(player && player.id || '').slice(0, 40), pos: Number(player && player.pos) }))
      .filter(player => /^[\w-]+$/.test(player.id) && player.pos >= 1 && player.pos <= 5);
    if (!players.length) return jsonResponse({ error: 'Composição inválida.' }, 400);
    const now = Date.now();
    await executeQuery(env, usage, 'INSERT INTO history (at, data) VALUES (?, ?)', now, JSON.stringify({ players }));
    return jsonResponse({ at: now, players });
  }

  return jsonResponse({ error: 'Método não suportado.' }, 405);
}