import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';

const REVIEW_DAYS = 14;
const REVIEW_MAX_MATCHES = 1000;
// Phase C: quantas análises (POST /request no OpenDota) disparamos por POST /reviews, no máximo.
// O OpenDota não publica um teto para /request; cada disparo enfileira uma análise que resolve em minutos.
const PARSE_REQUESTS_PER_POST = 5;
// Se o contador do dia (d2rv) já passou disto, não disparamos mais análises neste POST (evita rajada).
const PARSE_DAILY_THRESHOLD = 100;

function isIntegerInRange(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

// Fire-and-forget: pede ao OpenDota para analisar o replay. Chamado por context.waitUntil, então não bloqueia a resposta.
// O contador d2rv já foi somado antes de agendar, para que persistUsageMetrics o veja mesmo se o fetch ainda estiver em voo.
async function triggerOpenDotaParse(matchId) {
  try {
    await fetch('https://api.opendota.com/api/request/' + matchId, { method: 'POST' });
  } catch (error) {
    // melhor esforço: uma análise que falha aqui será pedida de novo numa próxima atualização
  }
}

export async function handleReviewRequests(request, env, url, usage, context) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);
  const cutoffTimestamp = Math.floor(Date.now() / 1000) - REVIEW_DAYS * 86400;

  if (request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const now = Math.floor(Date.now() / 1000);
    const matchesData = [];
    const playersData = [];
    for (const match of (body && Array.isArray(body.matches) ? body.matches : []).slice(0, REVIEW_MAX_MATCHES)) {
      if (!Array.isArray(match)) continue;
      const [matchId, startTime, radiantWin, averageRank, players, hasParsed] = match;
      if (!isIntegerInRange(matchId, 1, 1e13) || !isIntegerInRange(startTime, cutoffTimestamp, now + 3600) || !(radiantWin === 0 || radiantWin === 1) || !Array.isArray(players)) continue;
      const validPlayers = players.slice(0, 10).filter(player =>
        Array.isArray(player) && (isIntegerInRange(player[0], 1, 4294967295) || isIntegerInRange(player[0], -10, -1)) && (player[1] === 0 || player[1] === 1)
      );
      if (!validPlayers.length) continue;
      matchesData.push([matchId, startTime, radiantWin, isIntegerInRange(averageRank, 10, 99) ? averageRank : null, hasParsed === 1 ? 1 : 0]);
      for (const player of validPlayers) {
        playersData.push([matchId, player[0], player[1], isIntegerInRange(player[2], 1, 1000) ? player[2] : null, isIntegerInRange(player[3], 1, 5) ? player[3] : null]);
      }
    }

    if (matchesData.length) {
      await executeQuery(env, usage,
        `INSERT INTO review_matches (id, start, rw, avg, has_parsed)
         SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), json_extract(value, '$[4]') FROM json_each(?) WHERE true
         ON CONFLICT(id) DO UPDATE SET avg = excluded.avg, has_parsed = CASE WHEN excluded.has_parsed = 1 THEN 1 ELSE review_matches.has_parsed END WHERE (excluded.avg IS NOT NULL AND review_matches.avg IS NOT excluded.avg) OR excluded.has_parsed = 1`,
        JSON.stringify(matchesData)
      );
      await executeQuery(env, usage,
        `INSERT INTO review_players (match_id, account_id, radiant, hero, pos)
         SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), json_extract(value, '$[4]') FROM json_each(?) WHERE true
         ON CONFLICT(match_id, account_id) DO UPDATE SET hero = COALESCE(excluded.hero, review_players.hero), pos = COALESCE(excluded.pos, review_players.pos) WHERE excluded.hero IS NOT NULL OR excluded.pos IS NOT NULL`,
        JSON.stringify(playersData)
      );
    }

    await executeQuery(env, usage, 'DELETE FROM review_reports WHERE match_id IN (SELECT id FROM review_matches WHERE start < ?)', cutoffTimestamp);
    await executeQuery(env, usage, 'DELETE FROM review_players WHERE match_id IN (SELECT id FROM review_matches WHERE start < ?)', cutoffTimestamp);
    await executeQuery(env, usage, 'DELETE FROM review_matches WHERE start < ?', cutoffTimestamp);

    // Phase C: dispara a análise do replay no OpenDota para partidas ainda não analisadas (has_parsed = 0),
    // agora no servidor, em vez de o navegador chamar /request. Não bloqueia a resposta (context.waitUntil).
    if (context && typeof context.waitUntil === 'function' && usage.d2rv < PARSE_DAILY_THRESHOLD) {
      let fired = 0;
      for (const row of matchesData) {
        if (fired >= PARSE_REQUESTS_PER_POST) break;
        if (row[4] !== 0) continue;
        usage.d2rv++;
        context.waitUntil(triggerOpenDotaParse(row[0]));
        fired++;
      }
    }

    return jsonResponse({ saved: matchesData.length });
  }

  if (request.method === 'GET') {
    const rows = await executeQuery(env, usage,
      `SELECT m.id, m.start, m.rw, m.avg, m.has_parsed, p.account_id, p.radiant, p.hero, p.pos FROM review_matches m
       JOIN review_players p ON p.match_id = m.id WHERE m.start >= ? ORDER BY m.start DESC, m.id`,
      cutoffTimestamp
    );
    const output = [];
    const matchMap = new Map();
    for (const row of rows) {
      let matchEntry = matchMap.get(row.id);
      if (!matchEntry) {
        matchEntry = [row.id, row.start, row.rw, row.avg, [], row.has_parsed];
        matchMap.set(row.id, matchEntry);
        output.push(matchEntry);
      }
      matchEntry[4].push([row.account_id, row.radiant, row.hero ?? null, row.pos ?? null]);
    }
    return jsonResponse({ now: Date.now(), days: REVIEW_DAYS, rows: output });
  }

  return jsonResponse({ error: 'Método não suportado.' }, 405);
}