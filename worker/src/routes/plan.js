import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, initializeTables } from '../infrastructure/database.js';
import { parsePlanRequest, fetchHeroConstants, fetchLaneMatchups, buildPrompt, PLAN_KEY_PATTERN, DAILY_PLAN_LIMIT, PLAN_RETENTION_DAYS } from '../lib/plan-helpers.js';
import { fetchPlanFromClaude } from '../lib/anthropic.js';

async function getRemainingQuota(env, usage) {
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const count = await executeQuery(env, usage, 'SELECT COUNT(*) AS currentCount FROM plans WHERE at >= ?', dayStart.getTime());
  return Math.max(0, DAILY_PLAN_LIMIT - count[0].currentCount);
}

export async function orchestratePlanRequest(request, env, url, usage) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);

  const isConfigured = !!env.ANTHROPIC_API_KEY;

  if (request.method === 'GET') {
    const planKey = url.searchParams.get('k') || '';
    if (!PLAN_KEY_PATTERN.test(planKey)) return jsonResponse({ error: 'Seleção inválida.' }, 400);
    const saved = await executeQuery(env, usage, 'SELECT data, at FROM plans WHERE key = ?', planKey);
    if (saved.length) {
      return jsonResponse({ status: 'ready', saved: saved[0].at, plan: JSON.parse(saved[0].data), configured: isConfigured });
    }
    return jsonResponse({ status: 'none', configured: isConfigured, left: await getRemainingQuota(env, usage), max: DAILY_PLAN_LIMIT });
  }

  if (request.method !== 'POST') return jsonResponse({ error: 'Método não suportado.' }, 405);

  const parsed = parsePlanRequest(await request.json().catch(() => null));
  if (!parsed) return jsonResponse({ error: 'Seleção inválida: são 5 heróis de cada time, sem repetir.' }, 400);

  const existing = await executeQuery(env, usage, 'SELECT data, at FROM plans WHERE key = ?', parsed.planKey);
  if (existing.length) {
    return jsonResponse({ status: 'ready', saved: existing[0].at, plan: JSON.parse(existing[0].data), configured: isConfigured });
  }
  if (!isConfigured) {
    return jsonResponse({ error: 'O plano de jogo ainda não foi configurado: falta a chave da Anthropic (secret ANTHROPIC_API_KEY) no Worker.', status: 'unconfigured' }, 503);
  }
  if (!(await getRemainingQuota(env, usage))) {
    return jsonResponse({ error: `Limite de ${DAILY_PLAN_LIMIT} planos novos por dia atingido. Volta a liberar à meia-noite (UTC).` }, 429);
  }

  const heroConstants = await fetchHeroConstants();
  const matchupLines = await fetchLaneMatchups(usage, heroConstants, parsed);
  const prompt = buildPrompt(parsed, heroConstants, matchupLines);
  const { status, body } = await fetchPlanFromClaude(env, parsed, prompt);

  if (status !== 200) return jsonResponse(body, status);
  body.matchups = matchupLines.length;

  const now = Date.now();
  await executeQuery(env, usage, 'INSERT OR REPLACE INTO plans (key, data, at) VALUES (?, ?, ?)', parsed.planKey, JSON.stringify(body), now);
  await executeQuery(env, usage, 'DELETE FROM plans WHERE at < ?', now - PLAN_RETENTION_DAYS * 864e5);

  return jsonResponse({ status: 'ready', saved: now, plan: body, configured: isConfigured });
}