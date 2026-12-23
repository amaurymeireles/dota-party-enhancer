import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';

const BENCH_RETENTION_MS = 30 * 864e5;

function isValidBenchmarkPoints(data) {
  return Array.isArray(data) && data.length > 0 && data.length <= 20 &&
    data.every(entry => Array.isArray(entry) && entry.length === 2 && entry.every(value => typeof value === 'number' && isFinite(value)));
}

// Formato atual da referência: `v: 2`, o marcador que o navegador e o rating procuram. Até a v2.49.11 o
// POST gravava `version: 2`; essas linhas continuam no D1 e são traduzidas na leitura, sem migração.
export function parseBenchData(text) {
  const { version, ...data } = JSON.parse(text);
  if (data.v === undefined && version !== undefined) data.v = version;
  return data;
}

export async function handleBenchRequests(request, env, url, usage) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);

  if (request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const now = Date.now();
    let saved = 0;
    for (const [heroId, heroData] of Object.entries((body && body.heroes) || {}).slice(0, 60)) {
      const hero = Number(heroId);
      if (!(hero > 0 && hero < 1000) || !heroData || !isValidBenchmarkPoints(heroData.gpm) || !isValidBenchmarkPoints(heroData.xpm)) continue;
      const preserve = { v: 2 };
      for (const key of ['gpm', 'xpm', 'lhpm', 'kpm', 'hdpm', 'hhpm', 'td']) {
        preserve[key] = isValidBenchmarkPoints(heroData[key]) ? heroData[key] : [];
      }
      await executeQuery(env, usage, 'INSERT INTO bench (hero, data, at) VALUES (?, ?, ?) ON CONFLICT(hero) DO UPDATE SET data = excluded.data, at = excluded.at', hero, JSON.stringify(preserve), now);
      saved++;
    }
    return jsonResponse({ saved });
  }

  const heroIds = [...new Set((url.searchParams.get('heroes') || '').split(',').map(Number).filter(num => num > 0 && num < 1000))].slice(0, 200);
  if (!heroIds.length) return jsonResponse({ heroes: {}, missing: [] });

  const placeholders = heroIds.map(() => '?').join(',');
  const rows = await executeQuery(env, usage, `SELECT hero, data, at FROM bench WHERE hero IN (${placeholders})`, ...heroIds);
  const heroes = {};
  const now = Date.now();
  for (const row of rows) {
    heroes[row.hero] = { ...parseBenchData(row.data), _at: row.at };
  }
  return jsonResponse({
    heroes,
    missing: heroIds.filter(id => !heroes[id] || now - heroes[id]._at >= BENCH_RETENTION_MS)
  });
}