import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';
import { fetchFromDota2Ai } from '../lib/dota2ai-api.js';
import { fetchHeroConstants } from '../lib/plan-helpers.js';

const REVIEW_DAYS = 14;

// Fix 2: review_reports.hero guarda o slug TEXT (chave de cache). Para unificar o tipo com
// review_players.hero (INTEGER) e permitir join, passamos a gravar também o hero_id (INTEGER),
// convertendo o slug recebido na requisição para o id via /heroes (padrão dual-write: o slug
// continua como PRIMARY KEY e será retirado numa fase futura). Se o lookup falhar (sem rede),
// o relatório segue funcionando pelo slug e o hero_id fica vazio até a próxima vez.
async function heroIdOf(slug) {
  const constants = await fetchHeroConstants();
  for (const [id, h] of Object.entries(constants)) {
    if (h && h.slug === slug) return Number(id);
  }
  return null;
}

export async function handleDota2AiRequests(request, env, url, usage, matchId, operation) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);
  const cutoffTimestamp = Math.floor(Date.now() / 1000) - REVIEW_DAYS * 86400;
  const knownMatch = await executeQuery(env, usage, 'SELECT id FROM review_matches WHERE id = ? AND start >= ?', matchId, cutoffTimestamp);
  if (!knownMatch.length) {
    return jsonResponse({ error: 'Partida fora da Análise de Partidas (só partidas do grupo dos últimos 14 dias).' }, 404);
  }

  const proxyResult = ({ status, body }) => jsonResponse(body, status);

  if (operation === 'scoreboard' && request.method === 'GET') {
    const { status, body } = await fetchFromDota2Ai(usage, matchId + '/scoreboard');
    if (status !== 200 || !Array.isArray(body.players)) {
      return proxyResult({ status: status === 200 ? 502 : status, body: body.error ? body : { error: 'Placar indisponível no dota2.ai.' } });
    }
    const matchInfo = body.match || {};
    return jsonResponse({
      match: { duration: matchInfo.duration ?? null, radiant_win: matchInfo.radiant_win ?? null, replay_available: matchInfo.replay_available ?? null },
      players: body.players.map(player => ({
        account_id: player.account_id ?? null,
        radiant: !!player.radiant,
        hero: player.hero ? { slug: player.hero.slug, name: player.hero.en, icon: player.hero.icon || player.hero.img || null } : null,
        kda: player.kda || null,
        gpm: player.gpm ?? null,
        xpm: player.xpm ?? null,
        net_worth: player.net_worth ?? null,
        last_hits: player.last_hits ?? null,
        level: player.level ?? null
      }))
    });
  }

  if (operation === 'status' && request.method === 'GET') {
    const { status, body } = await fetchFromDota2Ai(usage, matchId);
    if (status !== 200) return proxyResult({ status, body });
    return jsonResponse({ trace: !!body.trace, degraded: !!body.degraded_available, parse: body.parse || null });
  }

  if (operation === 'prepare' && request.method === 'POST') {
    return proxyResult(await fetchFromDota2Ai(usage, matchId + '/prepare', { method: 'POST', body: '{}' }));
  }

  if (operation === 'review') {
    const heroSlug = request.method === 'POST'
      ? ((await request.json().catch(() => ({}))) || {}).hero
      : url.searchParams.get('hero');
    if (!/^[a-z0-9_]{2,40}$/.test(heroSlug || '')) {
      return jsonResponse({ error: 'Herói inválido.' }, 400);
    }
    // Resolve o id numérico do herói a partir do slug (best-effort; sem rede vem null).
    const heroId = await heroIdOf(heroSlug);

    if (request.method === 'GET') {
      // Preenche o hero_id em linhas de cache antigas que ficaram sem id (dual-write / fase de saída do slug).
      if (heroId != null) {
        await executeQuery(env, usage, 'UPDATE review_reports SET hero_id = ? WHERE match_id = ? AND hero = ? AND hero_id IS NULL', heroId, matchId, heroSlug);
      }
      const saved = await executeQuery(env, usage, 'SELECT data, at FROM review_reports WHERE match_id = ? AND hero = ?', matchId, heroSlug);
      if (saved.length) {
        return jsonResponse({ status: 'ready', saved: saved[0].at, review: JSON.parse(saved[0].data) });
      }
      const { status, body } = await fetchFromDota2Ai(usage, `${matchId}/review?hero=${heroSlug}&lang=en`);
      if (status === 200 && body.status === 'ready' && body.review) {
        await executeQuery(env, usage, 'INSERT OR REPLACE INTO review_reports (match_id, hero, hero_id, data, at) VALUES (?, ?, ?, ?, ?)', matchId, heroSlug, heroId, JSON.stringify(body.review), Date.now());
        return jsonResponse({ status: 'ready', saved: Date.now(), review: body.review });
      }
      return jsonResponse({ status: body.status || 'error', error: body.error || body.message || null, retry_after: body.retry_after ?? null }, status === 404 ? 200 : status);
    }

    if (request.method === 'POST') {
      const { status, body } = await fetchFromDota2Ai(usage, matchId + '/review', { method: 'POST', body: JSON.stringify({ hero: heroSlug, lang: 'en' }) });
      if (status === 200 || status === 202) usage.d2rv++;
      return jsonResponse({ status: body.status || 'error', error: body.error || body.message || null, retry_after: body.retry_after ?? null }, status === 404 ? 200 : status);
    }
  }

  return jsonResponse({ error: 'Método não suportado.' }, 405);
}