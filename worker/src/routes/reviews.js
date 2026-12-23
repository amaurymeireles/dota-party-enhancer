import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';

const REVIEW_DAYS = 14;
const REVIEW_MAX_MATCHES = 1000;
// Phase C: análises de replay (POST /request no OpenDota). Cada pedido pesa 10 chamadas no limite do OpenDota,
// por isso há teto por envio, por dia (UTC) e por partida, com uma espera entre uma tentativa e outra.
const PARSE_REQUESTS_PER_POST = 5;
const PARSE_DAILY_CAP = 100;
const PARSE_MAX_TRIES = 3;
const PARSE_COOLDOWN_SECONDS = 6 * 3600;

function isIntegerInRange(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

// Quem ainda pode ter a análise pedida. O estado "analisada" vem do banco, nunca do navegador: o app grava em
// `matches` o que o OpenDota respondeu no detalhe da partida. Parâmetros: ids (JSON), corte da espera, tentativas.
const PARSE_ELIGIBLE =
  'id IN (SELECT value FROM json_each(?)) AND has_parsed = 0 AND (parse_asked IS NULL OR parse_asked <= ?) AND parse_tries < ? ' +
  'AND NOT EXISTS (SELECT 1 FROM matches WHERE matches.match_id = review_matches.id AND matches.has_parsed = 1)';

// Reserva as partidas e a cota do dia antes de chamar o OpenDota, para dois amigos atualizando ao mesmo tempo
// não pedirem a mesma análise. Devolve os ids reservados (os mais recentes primeiro).
async function claimParseRequests(env, usage, matchIds) {
  const now = Math.floor(Date.now() / 1000);
  const eligible = [JSON.stringify(matchIds), now - PARSE_COOLDOWN_SECONDS, PARSE_MAX_TRIES];
  const found = await executeQuery(env, usage,
    `SELECT id FROM review_matches WHERE ${PARSE_ELIGIBLE} ORDER BY start DESC LIMIT ?`,
    ...eligible, PARSE_REQUESTS_PER_POST);
  if (!found.length) return [];

  const dayKey = 'parse:' + new Date().toISOString().slice(0, 10);
  const [counter] = await executeQuery(env, usage,
    'INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = CAST(meta.v AS INTEGER) + CAST(excluded.v AS INTEGER) RETURNING v',
    dayKey, found.length);
  const before = Number(counter.v) - found.length;
  if (before === 0) await executeQuery(env, usage, "DELETE FROM meta WHERE k LIKE 'parse:%' AND k < ?", dayKey);

  const granted = Math.min(found.length, Math.max(0, PARSE_DAILY_CAP - before));
  const claimed = granted ? await executeQuery(env, usage,
    `UPDATE review_matches SET parse_asked = ?, parse_tries = parse_tries + 1
     WHERE id IN (SELECT id FROM review_matches WHERE ${PARSE_ELIGIBLE} ORDER BY start DESC LIMIT ?) RETURNING id`,
    now, ...eligible, granted) : [];
  // Devolve ao contador o que foi reservado e não vai ser pedido.
  if (claimed.length < found.length) {
    await executeQuery(env, usage, 'UPDATE meta SET v = CAST(v AS INTEGER) - ? WHERE k = ?', found.length - claimed.length, dayKey);
  }
  return claimed.map(row => row.id);
}

// Chamado por context.waitUntil, então não bloqueia a resposta. Pedido recusado (429 etc.) ou que falhou mantém a
// espera de 6 h, mas não gasta uma das tentativas da partida. A cota do dia continua contando a chamada.
async function triggerOpenDotaParse(env, usage, matchId) {
  try {
    const response = await fetch('https://api.opendota.com/api/request/' + matchId, { method: 'POST' });
    if (response.ok) return;
  } catch (error) {
    // segue para devolver a tentativa
  }
  await executeQuery(env, usage, 'UPDATE review_matches SET parse_tries = MAX(parse_tries - 1, 0) WHERE id = ?', matchId);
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

    // Phase C: pede a análise do replay no OpenDota para partidas ainda não analisadas, no servidor.
    // As chamadas não bloqueiam a resposta (context.waitUntil).
    let asked = 0;
    if (matchesData.length && context && typeof context.waitUntil === 'function') {
      const claimed = await claimParseRequests(env, usage, matchesData.map(row => row[0]));
      for (const matchId of claimed) context.waitUntil(triggerOpenDotaParse(env, usage, matchId));
      asked = claimed.length;
    }

    return jsonResponse({ saved: matchesData.length, asked });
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