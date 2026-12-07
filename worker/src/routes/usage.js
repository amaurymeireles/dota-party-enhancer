import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';

export async function handleUsageRequest(env, usage) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);
  const rows = await executeQuery(env, usage, 'SELECT day, req, steam, d1r, d1w, stratz, d2ai, d2rv, d2lim FROM usage ORDER BY day DESC LIMIT 7');
  const todayString = new Date().toISOString().slice(0, 10);
  const today = rows.find(row => row.day === todayString) || { day: todayString, req: 0, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 };
  const resetTime = new Date();
  resetTime.setUTCHours(24, 0, 0, 0);
  const reportCount = await executeQuery(env, usage, 'SELECT COUNT(*) AS n FROM review_reports');
  return jsonResponse({
    day: todayString,
    now: Date.now(),
    resetAt: resetTime.getTime(),
    today,
    history: rows.reverse(),
    d2ai_reports: reportCount[0] ? reportCount[0].n : 0
  });
}