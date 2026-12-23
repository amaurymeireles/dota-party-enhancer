// routes/matches.js — armazenamento persistente de partidas (PR 1 do roteiro de 5 PRs).
//
// POST /matches  — lote (batch) de partidas + estatísticas dos jogadores do grupo.
// GET  /matches  — consulta por janela de dias (default 365) e por conta (account_id opcional).
//                  account_id inválido (não é um id de 32 bits) devolve uma lista vazia, nunca todas as contas.
//
// Schema do payload do POST /matches ({ matches: [...], lotes de até MATCHES_MAX_BATCH }):
//
//   match: {
//     match_id:     int  > 0             (id da partida no Dota 2)
//     start_time:   int  (UTC, segundos)
//     duration:     int  (segundos)      [nullável]
//     radiant_win:  int  0|1
//     lobby_type:   int                  [nullável]
//     average_rank: int                  [nullável]
//     radiant_score:int  (placar)        [nullável]
//     dire_score:   int  (placar)        [nullável]
//     has_parsed:   int  0|1             (1 = replay analisado; nunca retrocede)
//     patch:        int                  [nullável]
//     players:      array de estatísticas de jogadores do grupo:
//       {
//         account_id: int (32 bits sem sinal, 1..4294967295)
//         player_slot: int (0..255)
//         hero_id:     int > 0
//         // estatísticas e papéis — todas [nulláveis]; um sync sem elas nunca
//         // apaga valores já analisados (COALESCE(excluded, atual) no upsert):
//         lane_role, is_roaming, pos, kills, deaths, assists,
//         gold_per_min, xp_per_min, last_hits, denies, hero_damage,
//         tower_damage, hero_healing, net_worth, obs_placed, sen_placed,
//         camps_stacked: int
//         stuns, teamfight_participation: number (REAL, pode quebrar)
//       }
//   }
//
// has_parsed nunca retrocede (MAX) e updated_at sempre avança, para que um
// sincronismo antigo não rebaixe 1 → 0 nem apague estatísticas já analisadas.

import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';
import { estimatePositions } from '../lib/positions.js';

const MATCHES_RETENTION_DAYS = 365;
// Limite de partidas por POST /matches. Fica baixo de propósito: cada partida leva até
// 10 jogadores, então o parâmetro do json_each(?) (JSON.stringify(playersData)) — em
// bateladas grandes — pode passar do limite de tamanho da query/parâmetro do D1.
// Sincronizações em massa devem fatiar em chamadas múltiplas.
const MATCHES_MAX_BATCH = 100;
const MAX_UINT32 = 4294967295;

function isIntegerInRange(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

// Mantém null de campos opcionais e descarta valores fora de tipo (defensivo).
function optInt(value, minimum, maximum) {
  if (value == null) return null;
  return isIntegerInRange(value, minimum, maximum) ? value : null;
}
function optReal(value) {
  if (value == null) return null;
  return Number.isFinite(value) ? value : null;
}

// Valida um objeto de partida; devolve { match, players } prontos para o upsert,
// ou null se a partida for inválida (fora da janela de retenção, sem match_id etc.).
function coerceMatch(match, cutoffTimestamp, now) {
  const matchId = match?.match_id;
  const startTime = match?.start_time;
  const radiantWin = match?.radiant_win;
  const hasParsed = match?.has_parsed;
  if (!isIntegerInRange(matchId, 1, 1e13) || !isIntegerInRange(startTime, cutoffTimestamp, now + 3600) || !(radiantWin === 0 || radiantWin === 1)) {
    return null;
  }

  const matchRow = {
    match_id: matchId,
    start_time: startTime,
    duration: optInt(match.duration, 0, 1e7),
    radiant_win: radiantWin,
    lobby_type: optInt(match.lobby_type, 0, 255),
    average_rank: optInt(match.average_rank, 0, 99),
    radiant_score: optInt(match.radiant_score, 0, 255),
    dire_score: optInt(match.dire_score, 0, 255),
    has_parsed: hasParsed === 1 ? 1 : 0,
    patch: optInt(match.patch, 1, 1e8),
    updated_at: now
  };

  const players = [];
  for (const player of (Array.isArray(match?.players) ? match.players : []).slice(0, 10)) {
    const accountId = player?.account_id;
    const playerSlot = player?.player_slot;
    const heroId = player?.hero_id;
    if (!isIntegerInRange(accountId, 1, MAX_UINT32) || !isIntegerInRange(playerSlot, 0, 255) || !isIntegerInRange(heroId, 1, 1e6)) {
      continue;
    }
    players.push({
      match_id: matchId,
      account_id: accountId,
      player_slot: playerSlot,
      hero_id: heroId,
      lane_role: optInt(player.lane_role, 0, 255),
      is_roaming: optInt(player.is_roaming, 0, 1),
      pos: optInt(player.pos, 1, 5),
      kills: optInt(player.kills, 0, 1e6),
      deaths: optInt(player.deaths, 0, 1e6),
      assists: optInt(player.assists, 0, 1e6),
      gold_per_min: optInt(player.gold_per_min, 0, 1e6),
      xp_per_min: optInt(player.xp_per_min, 0, 1e6),
      last_hits: optInt(player.last_hits, 0, 1e6),
      denies: optInt(player.denies, 0, 1e6),
      hero_damage: optInt(player.hero_damage, 0, 1e9),
      tower_damage: optInt(player.tower_damage, 0, 1e9),
      hero_healing: optInt(player.hero_healing, 0, 1e9),
      net_worth: optInt(player.net_worth, 0, 1e9),
      obs_placed: optInt(player.obs_placed, 0, 1e6),
      sen_placed: optInt(player.sen_placed, 0, 1e6),
      camps_stacked: optInt(player.camps_stacked, 0, 1e6),
      stuns: optReal(player.stuns),
      teamfight_participation: optReal(player.teamfight_participation)
    });
  }

  // PR 4c — estranhos (não-grupo), para o portrait do herói no card. Garantia forte de privacidade:
  // NUNCA aceitar account_id aqui. Se o cliente enviar account_id num item de strangers, o item é
  // descartado (não gravamos identidade), mantendo a regra de não-guardar estranho identificado.
  const strangers = [];
  for (const s of (Array.isArray(match?.strangers) ? match.strangers : []).slice(0, 20)) {
    const playerSlot = s?.player_slot, heroId = s?.hero_id, side = s?.side;
    if (s == null || s.account_id != null) continue; // item de estranho não pode carregar account_id
    if (!isIntegerInRange(playerSlot, 0, 255) || !isIntegerInRange(heroId, 1, 1e6) || !(side === 0 || side === 1)) continue;
    strangers.push({
      match_id: matchId, player_slot: playerSlot, hero_id: heroId, side,
      lane_role: optInt(s.lane_role, 0, 255), is_roaming: optInt(s.is_roaming, 0, 1),
      gold_per_min: optInt(s.gold_per_min, 0, 1e6), last_hits: optInt(s.last_hits, 0, 1e6), pos: optInt(s.pos, 1, 5)
    });
  }

  return { match: matchRow, players, strangers };
}

// Coluna de matches devolvida na seleção (aliases → nomes canônicos).
function matchFromRow(row) {
  return {
    match_id: row.match_id,
    start_time: row.start_time,
    duration: row.duration ?? null,
    radiant_win: row.radiant_win,
    lobby_type: row.lobby_type ?? null,
    average_rank: row.average_rank ?? null,
    radiant_score: row.radiant_score ?? null,
    dire_score: row.dire_score ?? null,
    has_parsed: row.has_parsed,
    patch: row.patch ?? null,
    updated_at: row.updated_at
  };
}

function playerStatsFromRow(row) {
  return {
    account_id: row.account_id,
    player_slot: row.player_slot,
    hero_id: row.hero_id,
    lane_role: row.lane_role ?? null,
    is_roaming: row.is_roaming ?? null,
    pos: row.pos ?? null,
    kills: row.kills ?? null,
    deaths: row.deaths ?? null,
    assists: row.assists ?? null,
    gold_per_min: row.gold_per_min ?? null,
    xp_per_min: row.xp_per_min ?? null,
    last_hits: row.last_hits ?? null,
    denies: row.denies ?? null,
    hero_damage: row.hero_damage ?? null,
    tower_damage: row.tower_damage ?? null,
    hero_healing: row.hero_healing ?? null,
    net_worth: row.net_worth ?? null,
    obs_placed: row.obs_placed ?? null,
    sen_placed: row.sen_placed ?? null,
    camps_stacked: row.camps_stacked ?? null,
    stuns: row.stuns ?? null,
    teamfight_participation: row.teamfight_participation ?? null
  };
}

// Linha de estranho (PR 4c) -> objeto de resposta. Slot, herói, lado e os dados de rota/farm; nunca account_id.
function strangerFromRow(row) {
  return { player_slot: row.player_slot, hero_id: row.hero_id, side: row.side,
    lane_role: row.lane_role ?? null, is_roaming: row.is_roaming ?? null,
    gold_per_min: row.gold_per_min ?? null, last_hits: row.last_hits ?? null, pos: row.pos ?? null };
}
// Anexa os estranhos das partidas já montadas (uma query acessória por página/lista).
async function attachStrangers(env, usage, output, matchMap) {
  if (!matchMap.size) return;
  const ids = [...matchMap.keys()];
  const sRows = await executeQuery(env, usage,
    'SELECT match_id, player_slot, hero_id, side, lane_role, is_roaming, gold_per_min, last_hits, pos FROM match_strangers ' +
    'WHERE match_id IN (SELECT value FROM json_each(?))',
    JSON.stringify(ids)
  );
  for (const sr of sRows) {
    const m = matchMap.get(sr.match_id);
    if (m) { m.strangers = m.strangers || []; m.strangers.push(strangerFromRow(sr)); }
  }
}

const MATCH_COLUMNS =
  'm.match_id, m.start_time, m.duration, m.radiant_win, m.lobby_type, m.average_rank, ' +
  'm.radiant_score, m.dire_score, m.has_parsed, m.patch, m.updated_at, ' +
  's.account_id, s.player_slot, s.hero_id, s.lane_role, s.is_roaming, s.pos, ' +
  's.kills, s.deaths, s.assists, s.gold_per_min, s.xp_per_min, s.last_hits, s.denies, ' +
  's.hero_damage, s.tower_damage, s.hero_healing, s.net_worth, s.obs_placed, s.sen_placed, s.camps_stacked, s.stuns, s.teamfight_participation';

export async function handleMatchRequests(request, env, url, usage) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);
  const now = Math.floor(Date.now() / 1000);

  if (request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const cutoffTimestamp = now - MATCHES_RETENTION_DAYS * 86400;
    const matchesData = [];
    const playersData = [];
    const strangersData = [];

    for (const match of (body && Array.isArray(body.matches) ? body.matches : []).slice(0, MATCHES_MAX_BATCH)) {
      const coerced = coerceMatch(match, cutoffTimestamp, now);
      if (!coerced) continue;
      matchesData.push(coerced.match);
      for (const playerRow of coerced.players) playersData.push(playerRow);
      for (const strangerRow of coerced.strangers) strangersData.push(strangerRow);
    }

    if (matchesData.length) {
      // Upsert em matches: campos [nulláveis] usam COALESCE(excluded, atual);
      // has_parsed usa MAX (nunca rebaixa 1 → 0); updated_at sempre avança.
      await executeQuery(env, usage,
        `INSERT INTO matches (match_id, start_time, duration, radiant_win, lobby_type, average_rank, ` +
        `radiant_score, dire_score, has_parsed, patch, updated_at) ` +
        `SELECT json_extract(value, '$.match_id'), json_extract(value, '$.start_time'), ` +
        `json_extract(value, '$.duration'), json_extract(value, '$.radiant_win'), ` +
        `json_extract(value, '$.lobby_type'), json_extract(value, '$.average_rank'), ` +
        `json_extract(value, '$.radiant_score'), json_extract(value, '$.dire_score'), ` +
        `json_extract(value, '$.has_parsed'), json_extract(value, '$.patch'), json_extract(value, '$.updated_at') ` +
        `FROM json_each(?) WHERE true ` +
        `ON CONFLICT(match_id) DO UPDATE SET ` +
        `start_time = excluded.start_time, ` +
        `duration = COALESCE(excluded.duration, matches.duration), radiant_win = excluded.radiant_win, ` +
        `lobby_type = COALESCE(excluded.lobby_type, matches.lobby_type), ` +
        `average_rank = COALESCE(excluded.average_rank, matches.average_rank), ` +
        `radiant_score = COALESCE(excluded.radiant_score, matches.radiant_score), ` +
        `dire_score = COALESCE(excluded.dire_score, matches.dire_score), ` +
        `has_parsed = MAX(matches.has_parsed, excluded.has_parsed), ` +
        `patch = COALESCE(excluded.patch, matches.patch), ` +
        `updated_at = MAX(matches.updated_at, excluded.updated_at)`,
        JSON.stringify(matchesData)
      );
    }

    if (playersData.length) {
      // Upsert em match_player_stats: todas as colunas de estatística/papel usam
      // COALESCE(excluded, atual) para nunca apagar valores já analisados com NULL.
      await executeQuery(env, usage,
        `INSERT INTO match_player_stats (match_id, account_id, player_slot, hero_id, lane_role, is_roaming, pos, ` +
        `kills, deaths, assists, gold_per_min, xp_per_min, last_hits, denies, hero_damage, tower_damage, hero_healing, net_worth, ` +
        `obs_placed, sen_placed, camps_stacked, stuns, teamfight_participation) ` +
        `SELECT json_extract(value, '$.match_id'), json_extract(value, '$.account_id'), ` +
        `json_extract(value, '$.player_slot'), json_extract(value, '$.hero_id'), ` +
        `json_extract(value, '$.lane_role'), json_extract(value, '$.is_roaming'), json_extract(value, '$.pos'), ` +
        `json_extract(value, '$.kills'), json_extract(value, '$.deaths'), json_extract(value, '$.assists'), ` +
        `json_extract(value, '$.gold_per_min'), json_extract(value, '$.xp_per_min'), ` +
        `json_extract(value, '$.last_hits'), json_extract(value, '$.denies'), ` +
        `json_extract(value, '$.hero_damage'), json_extract(value, '$.tower_damage'), ` +
        `json_extract(value, '$.hero_healing'), json_extract(value, '$.net_worth'), ` +
        `json_extract(value, '$.obs_placed'), json_extract(value, '$.sen_placed'), json_extract(value, '$.camps_stacked'), ` +
        `json_extract(value, '$.stuns'), json_extract(value, '$.teamfight_participation') ` +
        `FROM json_each(?) WHERE true ` +
        `ON CONFLICT(match_id, account_id) DO UPDATE SET ` +
        `player_slot = excluded.player_slot, hero_id = excluded.hero_id, ` +
        `lane_role = COALESCE(excluded.lane_role, match_player_stats.lane_role), ` +
        `is_roaming = COALESCE(excluded.is_roaming, match_player_stats.is_roaming), ` +
        `pos = COALESCE(excluded.pos, match_player_stats.pos), ` +
        `kills = COALESCE(excluded.kills, match_player_stats.kills), ` +
        `deaths = COALESCE(excluded.deaths, match_player_stats.deaths), ` +
        `assists = COALESCE(excluded.assists, match_player_stats.assists), ` +
        `gold_per_min = COALESCE(excluded.gold_per_min, match_player_stats.gold_per_min), ` +
        `xp_per_min = COALESCE(excluded.xp_per_min, match_player_stats.xp_per_min), ` +
        `last_hits = COALESCE(excluded.last_hits, match_player_stats.last_hits), ` +
        `denies = COALESCE(excluded.denies, match_player_stats.denies), ` +
        `hero_damage = COALESCE(excluded.hero_damage, match_player_stats.hero_damage), ` +
        `tower_damage = COALESCE(excluded.tower_damage, match_player_stats.tower_damage), ` +
        `hero_healing = COALESCE(excluded.hero_healing, match_player_stats.hero_healing), ` +
        `net_worth = COALESCE(excluded.net_worth, match_player_stats.net_worth), ` +
        `obs_placed = COALESCE(excluded.obs_placed, match_player_stats.obs_placed), ` +
        `sen_placed = COALESCE(excluded.sen_placed, match_player_stats.sen_placed), ` +
        `camps_stacked = COALESCE(excluded.camps_stacked, match_player_stats.camps_stacked), ` +
        `stuns = COALESCE(excluded.stuns, match_player_stats.stuns), ` +
        `teamfight_participation = COALESCE(excluded.teamfight_participation, match_player_stats.teamfight_participation)`,
        JSON.stringify(playersData)
      );
    }

    if (strangersData.length) {
      // PR 4c — upsert de estranhos: só match_id + slot + herói + lado. Sem account_id (privacidade).
      // hero_id usa COALESCE defensivo; side acompanha o payload (não é rebaixado com null).
      await executeQuery(env, usage,
        `INSERT INTO match_strangers (match_id, player_slot, hero_id, side, lane_role, is_roaming, gold_per_min, last_hits, pos) ` +
        `SELECT json_extract(value, '$.match_id'), json_extract(value, '$.player_slot'), ` +
        `json_extract(value, '$.hero_id'), json_extract(value, '$.side'), ` +
        `json_extract(value, '$.lane_role'), json_extract(value, '$.is_roaming'), ` +
        `json_extract(value, '$.gold_per_min'), json_extract(value, '$.last_hits'), json_extract(value, '$.pos') ` +
        `FROM json_each(?) WHERE true ` +
        `ON CONFLICT(match_id, player_slot) DO UPDATE SET ` +
        `hero_id = COALESCE(excluded.hero_id, match_strangers.hero_id), ` +
        `side = excluded.side, ` +
        `lane_role = COALESCE(excluded.lane_role, match_strangers.lane_role), ` +
        `is_roaming = COALESCE(excluded.is_roaming, match_strangers.is_roaming), ` +
        `gold_per_min = COALESCE(excluded.gold_per_min, match_strangers.gold_per_min), ` +
        `last_hits = COALESCE(excluded.last_hits, match_strangers.last_hits), ` +
        `pos = COALESCE(excluded.pos, match_strangers.pos)`,
        JSON.stringify(strangersData)
      );
    }

    await executeQuery(env, usage, 'DELETE FROM match_player_stats WHERE match_id IN (SELECT match_id FROM matches WHERE start_time < ?)', cutoffTimestamp);
    await executeQuery(env, usage, 'DELETE FROM match_strangers WHERE match_id IN (SELECT match_id FROM matches WHERE start_time < ?)', cutoffTimestamp);
    await executeQuery(env, usage, 'DELETE FROM matches WHERE start_time < ?', cutoffTimestamp);

    return jsonResponse({ saved: matchesData.length, players: playersData.length, strangers: strangersData.length });
  }

  if (request.method === 'GET') {
    const requestedDays = parseInt(url.searchParams.get('days') || '365', 10);
    const days = isIntegerInRange(requestedDays, 1, 365) ? requestedDays : 365;
    const cutoffTimestamp = now - days * 86400;
    const accountParam = url.searchParams.get('account_id');
    // account_id informado mas inválido (não é um id de 32 bits): devolve vazio, nunca a lista
    // inteira. Sem o parâmetro (null) devolve todas as contas da janela.
    const accountId = accountParam == null ? null : (isIntegerInRange(Number(accountParam), 1, MAX_UINT32) ? Number(accountParam) : undefined);
    if (accountId === undefined) return jsonResponse({ now: Date.now(), days, matches: [] });

    const where = accountId != null ? 'WHERE m.start_time >= ? AND s.account_id = ?' : 'WHERE m.start_time >= ?';
    const binds = accountId != null ? [cutoffTimestamp, accountId] : [cutoffTimestamp];

    // Paginação opcional do GET /matches. limit/offset só valem quando limit é um inteiro em
    // 1..200; sem limit (ou inválido) o GET devolve todas as partidas da janela, exatamente como
    // antes, mantendo o formato legado (PR 2 syncMatchesSummary continua funcionando de igual).
    const requestedLimit = url.searchParams.get('limit');
    const requestedOffset = url.searchParams.get('offset');
    const limit = requestedLimit == null ? null : (isIntegerInRange(Number(requestedLimit), 1, 200) ? Number(requestedLimit) : null);
    const offset = limit != null && requestedOffset != null && isIntegerInRange(Number(requestedOffset), 0, 100000) ? Number(requestedOffset) : 0;
    const paged = limit != null;

    const output = [];
    const matchMap = new Map();

    if (!paged) {
      // Caminho legado: mesma query e mesma forma de resposta de sempre.
      const rows = await executeQuery(env, usage,
        `SELECT ${MATCH_COLUMNS} FROM matches m JOIN match_player_stats s ON s.match_id = m.match_id ${where} ORDER BY m.start_time DESC, m.match_id DESC`,
        ...binds
      );
      for (const row of rows) {
        let matchEntry = matchMap.get(row.match_id);
        if (!matchEntry) {
          matchEntry = Object.assign(matchFromRow(row), { players: [], strangers: [] });
          matchMap.set(row.match_id, matchEntry);
          output.push(matchEntry);
        }
        matchEntry.players.push(playerStatsFromRow(row));
      }
      await attachStrangers(env, usage, output, matchMap);
      return jsonResponse({ now: Date.now(), days, matches: output });
    }

    // Página sobre partidas DISTINCT (não sobre linhas de jogador, para 30 partidas de fato) e
    // na ordem cronológica inversa; depois busca as linhas de jogador só dessas partidas.
    const pageRows = await executeQuery(env, usage,
      `SELECT m.match_id, MAX(m.start_time) AS st FROM matches m JOIN match_player_stats s ON s.match_id = m.match_id ${where} ` +
      `GROUP BY m.match_id ORDER BY st DESC, m.match_id DESC LIMIT ? OFFSET ?`,
      ...[...binds, limit, offset]
    );
    const pageIds = pageRows.map(r => r.match_id);

    const [totRow] = await executeQuery(env, usage,
      `SELECT COUNT(DISTINCT m.match_id) AS total FROM matches m JOIN match_player_stats s ON s.match_id = m.match_id ${where}`,
      ...binds
    );
    const total = totRow ? Number(totRow.total) : 0;

    const rows = pageIds.length ? await executeQuery(env, usage,
      `SELECT ${MATCH_COLUMNS} FROM matches m JOIN match_player_stats s ON s.match_id = m.match_id ` +
      `WHERE m.match_id IN (SELECT value FROM json_each(?)) ORDER BY m.start_time DESC, m.match_id DESC`,
      JSON.stringify(pageIds)
    ) : [];

    for (const row of rows) {
      let matchEntry = matchMap.get(row.match_id);
      if (!matchEntry) {
        matchEntry = Object.assign(matchFromRow(row), { players: [], strangers: [] });
        matchMap.set(row.match_id, matchEntry);
        output.push(matchEntry);
      }
      matchEntry.players.push(playerStatsFromRow(row));
    }

    // PR 4c: anexar os estranhos das partidas desta lista (query acessória).
    await attachStrangers(env, usage, output, matchMap);
    // Posição estimada (pos_est) para os cards, com o mesmo critério das notas. Só na resposta paginada (a da tela).
    if (output.length) {
      const accounts = [...new Set(rows.map(r => r.account_id))];
      const history = await executeQuery(env, usage,
        'SELECT account_id, pos FROM match_player_stats WHERE pos IS NOT NULL ' +
        'AND account_id IN (SELECT value FROM json_each(?)) AND match_id NOT IN (SELECT value FROM json_each(?))',
        JSON.stringify(accounts), JSON.stringify(pageIds)
      );
      estimatePositions(output, history);
    }
    const hasMore = offset + output.length < total;
    return jsonResponse({ now: Date.now(), days, limit, offset, total, has_more: hasMore, matches: output });
  }

  return jsonResponse({ error: 'Método não suportado.' }, 405);
}