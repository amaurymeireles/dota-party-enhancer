import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';
import { decodeDuoData, encodeDuoData, isValidTeam, HERO_COUNT, DUO_RETENTION_DAYS, DUO_IDS_PER_MINUTE, DUO_MATCH_AGE } from '../lib/duo-statistics.js';

export async function handleDuoRequests(env, url, usage) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);

  const side = url.searchParams.get('side') === 'd' ? 'd' : 'r';
  const parseList = key => (url.searchParams.get(key) || '').split('.').map(Number);
  const us = parseList('us');
  const them = parseList('them');

  if (!isValidTeam(us) || !isValidTeam(them) || new Set([...us, ...them]).size !== 10) {
    return jsonResponse({ error: 'Seleção inválida: são 5 heróis de cada time, sem repetir.' }, 400);
  }

  const sinceDate = new Date(Date.now() - DUO_RETENTION_DAYS * 864e5).toISOString().slice(0, 10);
  const rows = await executeQuery(env, usage, 'SELECT day, n, data FROM duo_days WHERE day >= ? ORDER BY day', sinceDate);
  const decodedArrays = rows.map(row => decodeDuoData(row.data));
  const totalMatches = rows.reduce((sum, row) => sum + row.n, 0);

  const aggregateStats = (tableIndex, heroA, heroB) => {
    let games = 0;
    let wins = 0;
    for (const array of decodedArrays) {
      const offset = tableIndex * HERO_COUNT * HERO_COUNT * 2 + (heroA * HERO_COUNT + heroB) * 2;
      games += array[offset];
      wins += array[offset + 1];
    }
    return [games, wins];
  };

  const teamUsIndex = side === 'r' ? 0 : 1;
  const teamThemIndex = side === 'r' ? 1 : 0;

  const output = { side, n: totalMatches, days: rows.map(row => row.day), byHero: {}, pairs: {}, confrontations: {} };

  for (const hero of us) output.byHero[hero] = aggregateStats(teamUsIndex, hero, hero);
  for (const hero of them) output.byHero[hero] = aggregateStats(teamThemIndex, hero, hero);

  const addPairs = (team, tableIndex) => {
    for (let i = 0; i < 5; i++) {
      for (let j = i + 1; j < 5; j++) {
        const a = Math.min(team[i], team[j]);
        const b = Math.max(team[i], team[j]);
        output.pairs[a + '.' + b] = aggregateStats(tableIndex, a, b);
      }
    }
  };
  addPairs(us, teamUsIndex);
  addPairs(them, teamThemIndex);

  for (const ourHero of us) {
    for (const theirHero of them) {
      if (side === 'r') {
        output.confrontations[ourHero + '.' + theirHero] = aggregateStats(2, ourHero, theirHero);
      } else {
        const [games, wins] = aggregateStats(2, theirHero, ourHero);
        output.confrontations[ourHero + '.' + theirHero] = [games, games - wins];
      }
    }
  }

  return jsonResponse(output);
}

export async function collectDuoPublicMatches(env) {
  const usage = { req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 };
  if (!env.DB) return;
  await initializeTables(env, usage);

  const fetchOpenDota = async lessThanMatchId => {
    const response = await fetch(
      'https://api.opendota.com/api/publicMatches' + (lessThanMatchId ? '?less_than_match_id=' + lessThanMatchId : ''),
      { headers: { accept: 'application/json' } }
    );
    if (!response.ok) throw new Error('OpenDota ' + response.status);
    return response.json();
  };

  try {
    const currentCursor = await executeQuery(env, usage, "SELECT v FROM meta WHERE k = 'duo_cursor'");
    let cursor = currentCursor.length ? Number(currentCursor[0].v) : 0;
    if (!cursor) {
      const topPage = await fetchOpenDota(0);
      cursor = Math.max(...topPage.map(match => match.match_id)) - 250 * DUO_IDS_PER_MINUTE;
    }

    const page = await fetchOpenDota(cursor);
    const now = Date.now() / 1000;
    const validMatches = page.filter(match =>
      match.lobby_type === 7 && match.game_mode === 22 && match.duration >= 600 &&
      isValidTeam(match.radiant_team) && isValidTeam(match.dire_team)
    );

    const matchesByDay = {};
    for (const match of validMatches) {
      const dayKey = new Date(match.start_time * 1000).toISOString().slice(0, 10);
      if (!matchesByDay[dayKey]) matchesByDay[dayKey] = [];
      matchesByDay[dayKey].push(match);
    }

    for (const [day, matches] of Object.entries(matchesByDay)) {
      const existingRow = await executeQuery(env, usage, 'SELECT n, data FROM duo_days WHERE day = ?', day);
      const array = decodeDuoData(existingRow.length ? existingRow[0].data : null);

      for (const match of matches) {
        const radiantTeam = match.radiant_team;
        const direTeam = match.dire_team;
        const radiantWin = match.radiant_win ? 1 : 0;

        for (const heroA of radiantTeam) {
          for (const heroB of radiantTeam) {
            const offset = 0 * HERO_COUNT * HERO_COUNT * 2 + (heroA * HERO_COUNT + heroB) * 2;
            array[offset]++;
            array[offset + 1] += radiantWin;
          }
        }
        for (const heroA of direTeam) {
          for (const heroB of direTeam) {
            const offset = 1 * HERO_COUNT * HERO_COUNT * 2 + (heroA * HERO_COUNT + heroB) * 2;
            array[offset]++;
            array[offset + 1] += 1 - radiantWin;
          }
        }
        for (const heroA of radiantTeam) {
          for (const heroB of direTeam) {
            const offset = 2 * HERO_COUNT * HERO_COUNT * 2 + (heroA * HERO_COUNT + heroB) * 2;
            array[offset]++;
            array[offset + 1] += radiantWin;
          }
        }
      }

      await executeQuery(env, usage, 'INSERT OR REPLACE INTO duo_days (day, n, data) VALUES (?, ?, ?)',
        day, (existingRow.length ? existingRow[0].n : 0) + matches.length, encodeDuoData(array));
    }

    const newestMatchTime = page.length ? Math.max(...page.map(match => match.start_time)) : now - DUO_MATCH_AGE;
    const cursorAdjustment = Math.max(-60000, Math.min(60000, Math.round((now - newestMatchTime - DUO_MATCH_AGE) * 17.4 * 0.3)));
    cursor += DUO_IDS_PER_MINUTE + cursorAdjustment;
    await executeQuery(env, usage, "INSERT OR REPLACE INTO meta (k, v) VALUES ('duo_cursor', ?)", String(cursor));

    const oldDate = new Date(Date.now() - (DUO_RETENTION_DAYS + 1) * 864e5).toISOString().slice(0, 10);
    await executeQuery(env, usage, 'DELETE FROM duo_days WHERE day < ?', oldDate);
  } catch (error) {
    console.log('duos: ' + error.message);
  }

  if (!env.DB) return;
  try {
    await initializeTables(env, usage);
    await env.DB.prepare(
      'INSERT INTO usage (day, req, steam, d1r, d1w, stratz, d2ai, d2rv, d2lim) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(day) DO UPDATE SET req = req + excluded.req, steam = steam + excluded.steam, d1r = d1r + excluded.d1r, d1w = d1w + excluded.d1w, stratz = stratz + excluded.stratz, d2ai = d2ai + excluded.d2ai, d2rv = d2rv + excluded.d2rv, d2lim = d2lim + excluded.d2lim'
    ).bind(new Date().toISOString().slice(0, 10), usage.req, usage.steam, usage.d1r + 1, usage.d1w + 1, usage.stratz, usage.d2ai, usage.d2rv, usage.d2lim).run();
  } catch (e) { /* usage recording never fails the request */ }
}