import { ANTHROPIC_MODEL, GAME_PLAN_JSON_SCHEMA, getSideInfo } from './plan-helpers.js';

const ANTHROPIC_API_BASE = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2026-10-21';

const REQUEST_ATTEMPTS = [
  { beta: 'server-side-fallback-2026-07-01', extra: { fallbacks: 'default' }, outputConfig: { effort: 'low', format: { type: 'json_schema', schema: GAME_PLAN_JSON_SCHEMA } } },
  { outputConfig: { effort: 'low', format: { type: 'json_schema', schema: GAME_PLAN_JSON_SCHEMA } } },
  { outputConfig: { effort: 'low' }, systemSuffix: `\nReply with only one JSON object, no other text, that follows this JSON schema:\n${JSON.stringify(GAME_PLAN_JSON_SCHEMA)}` }
];

function truncateString(value, maxLength) {
  return String(value == null ? '' : value).trim().slice(0, maxLength);
}

export async function fetchPlanFromClaude(environmentVariables, planRequest, promptText) {
  const language = planRequest.language === 'en' ? 'English' : 'Brazilian Portuguese';
  const sideInfo = getSideInfo(planRequest.side);
  const sideRule = sideInfo
    ? `\nOur team is ${sideInfo.us}. Every time you mention a lane by role (safe lane, offlane, lane segura, hard lane), add the map lane in parentheses: our safe lane (${sideInfo.safeLane}), our offlane (${sideInfo.offLane}); for the enemy, their safe lane (${sideInfo.offLane}) and their offlane (${sideInfo.safeLane}). Use the side when it matters (rune and Roshan or Tormentor access, ward spots near our base).`
    : '';
  const systemPrompt = `You are a Dota 2 coach writing a short pre-game plan for a 5-stack of friends right after the draft, read on a phone while the match loads.
Write every text field in ${language}. Keep Dota terms in English as players use them (hero, item and ability names, Carry, Mid, Offlane, Support, gank, farm, push, Roshan, BKB, smoke, Tormentor).
Be concrete and specific to these 10 heroes: name the enemy heroes, the items or timings that matter and who to focus or avoid. Use the matchup data when it is relevant; never invent statistics or percentages that are not in it.
Enemy positions are estimates; if a hero could be played elsewhere, plan for the likely case.
Team: a plan of at most 3 short sentences, the win condition in one sentence, and the main enemy threat with its answer in one sentence.
Players: one entry per position 1 to 5. A job of at most 6 words saying what this player must focus on in this match, then up to 3 tips of at most 25 words each. No generic advice that applies to every game.${sideRule}`;

  let response, data;
  const messages = [];

  for (let attemptIndex = 0; attemptIndex < REQUEST_ATTEMPTS.length; attemptIndex++) {
    const attempt = REQUEST_ATTEMPTS[attemptIndex];
    try {
      response = await fetch(ANTHROPIC_API_BASE, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': environmentVariables.ANTHROPIC_API_KEY,
          'anthropic-version': ANTHROPIC_VERSION,
          ...(attempt.beta ? { 'anthropic-beta': attempt.beta } : {})
        },
        body: JSON.stringify({
          model: ANTHROPIC_MODEL,
          max_tokens: 16000,
          system: systemPrompt + (attempt.systemSuffix || ''),
          output_config: attempt.outputConfig,
          ...(attempt.extra || {}),
          messages: [{ role: 'user', content: promptText }]
        })
      });
    } catch (e) {
      return { status: 502, body: { error: 'A API da Anthropic não respondeu.' } };
    }
    data = await response.json().catch(() => null);
    if (response.ok) {
      data.attempt = attemptIndex + 1;
      break;
    }
    const errorMessage = String(data && data.error && data.error.message || '').slice(0, 300);
    console.log(`plan: tentativa ${attemptIndex + 1} -> ${response.status} ${errorMessage}`);
    if (response.status === 400 && !/credit balance/i.test(errorMessage) && attemptIndex < REQUEST_ATTEMPTS.length - 1) {
      messages.push(errorMessage);
      continue;
    }
    if (response.status === 401 || response.status === 403) {
      return { status: 502, body: { error: 'A chave da Anthropic no Worker foi recusada. Confira o secret ANTHROPIC_API_KEY.' } };
    }
    if (response.status === 429) {
      return { status: 429, body: { error: 'Limite da API da Anthropic atingido. Tente de novo em alguns minutos.' } };
    }
    if (/credit balance/i.test(errorMessage)) {
      return { status: 402, body: { error: 'A organização do grupo na Anthropic está sem créditos.' } };
    }
    return { status: 502, body: { error: errorMessage ? `A API da Anthropic respondeu ${response.status}: ${errorMessage}` : `A API da Anthropic respondeu ${response.status}.`, details: messages } };
  }

  if (!data || data.stop_reason === 'refusal') {
    return { status: 502, body: { error: 'O Claude não gerou o plano desta seleção.' } };
  }
  if (data.stop_reason === 'max_tokens') {
    return { status: 502, body: { error: 'O plano saiu incompleto. Tente de novo.' } };
  }

  const textBlocks = (data.content || []).filter(block => block.type === 'text').map(block => block.text).join('');
  let claudeResponse;
  try {
    claudeResponse = JSON.parse(textBlocks.slice(textBlocks.indexOf('{'), textBlocks.lastIndexOf('}') + 1));
  } catch (e) {
    return { status: 502, body: { error: 'O Claude devolveu um plano em formato inválido.' } };
  }

  const players = [1, 2, 3, 4, 5].map(position => {
    const playerEntry = (Array.isArray(claudeResponse.players) ? claudeResponse.players : []).find(entry => entry && entry.pos === position) || {};
    return {
      pos: position,
      job: truncateString(playerEntry.job, 80),
      tips: (Array.isArray(playerEntry.tips) ? playerEntry.tips : []).map(tip => truncateString(tip, 240)).filter(Boolean).slice(0, 3)
    };
  });
  const teamPlan = claudeResponse.team || {};

  return {
    status: 200,
    body: {
      team: {
        plan: truncateString(teamPlan.plan, 600),
        win: truncateString(teamPlan.win, 240),
        watch: truncateString(teamPlan.watch, 240)
      },
      players,
      model: data.model || ANTHROPIC_MODEL,
      attempt: data.attempt,
      usage: { in: data.usage?.input_tokens || 0, out: data.usage?.output_tokens || 0 }
    }
  };
}