export const ANTHROPIC_MODEL = 'claude-opus-5-5';
export const DAILY_PLAN_LIMIT = 30;
export const PLAN_RETENTION_DAYS = 30;
export const PLAN_KEY_PATTERN = /^(pt|en)\|\d{1,3}(?:\.\d{1,3}){4}\|\d{1,3}(?:\.\d{1,3}){4}\|\d{1,12}(?:\.\d{1,12}){4}\|[0-8](?:\|[rd])?$/;
export const RANK_GROUP_MAP = ['', 'hg', 'hg', 'ca', 'ca', 'la', 'la', 'di', 'di'];

export const GAME_PLAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    team: {
      type: 'object',
      properties: {
        plan: { type: 'string', description: 'Team game plan, at most 3 short sentences.' },
        win: { type: 'string', description: 'How this draft wins the game, one short sentence.' },
        watch: { type: 'string', description: 'The main enemy threat and how to answer it, one short sentence.' }
      },
      required: ['plan', 'win', 'watch'], additionalProperties: false
    },
    players: {
      type: 'array',
      description: 'Exactly one entry per position 1 to 5 of our team.',
      items: {
        type: 'object',
        properties: {
          pos: { type: 'integer', description: 'Position 1 to 5.' },
          job: { type: 'string', description: 'Main job in this match, at most 6 words.' },
          tips: { type: 'array', items: { type: 'string' }, description: '1 to 3 tips, each at most 25 words.' }
        },
        required: ['pos', 'job', 'tips'], additionalProperties: false
      }
    }
  },
  required: ['team', 'players'], additionalProperties: false
};

export const LANE_MATCHUPS_CONFIG = [[1, [3, 4]], [5, [3, 4]], [2, [2]], [3, [1, 5]], [4, [1, 5]]];

let heroConstants = null;

export function parsePlanRequest(body) {
  if (!body || typeof body !== 'object') return null;
  const language = body.lang === 'en' ? 'en' : 'pt';
  const toHero = value => Number.isInteger(value) && value > 0 && value < 1000 ? value : null;
  const us = Array.isArray(body.us) ? body.us : [];
  const them = Array.isArray(body.them) ? body.them : [];
  if (us.length !== 5 || them.length !== 5) return null;
  const ourHeroes = us.map(x => toHero(x && x.hero));
  const theirHeroes = them.map(x => toHero(x && x.hero));
  if (ourHeroes.includes(null) || theirHeroes.includes(null) || new Set([...ourHeroes, ...theirHeroes]).size !== 10) return null;
  const accounts = us.map(x => (x && Number.isInteger(x.acc) && x.acc > 0 && x.acc < 1e12) ? x.acc : 0);
  const clamp = (value, max) => Number.isInteger(value) && value >= 0 && value <= max ? value : 0;
  const unsurePositions = them.map(x => !!(x && x.sure === false));
  const players = us.map((x, index) => ({
    pos: index + 1,
    hero: ourHeroes[index],
    accountId: accounts[index],
    games: clamp(x.games, 1e5),
    wins: Math.min(clamp(x.wins, 1e5), clamp(x.games, 1e5)),
    rank: clamp(x.rank, 99)
  }));
  const bracketLevel = clamp(body.bracket, 8);
  const side = body.side === 'radiant' || body.side === 'dire' ? body.side : '';
  const planKey = `${language}|${ourHeroes.join('.')}|${theirHeroes.join('.')}|${accounts.join('.')}|${bracketLevel}${side ? '|' + side[0] : ''}`;
  return { language, planKey, players, them: theirHeroes, unsurePositions, bracketLevel, side };
}

export async function fetchHeroConstants() {
  if (heroConstants) return heroConstants;
  try {
    const response = await fetch('https://api.opendota.com/api/constants/heroes', { cf: { cacheTtl: 86400 } });
    const data = response.ok ? await response.json() : null;
    if (data) {
      heroConstants = {};
      for (const hero of Object.values(data)) {
        if (hero && hero.id) {
          heroConstants[hero.id] = {
            name: hero.localized_name,
            slug: String(hero.name || '').replace('npc_dota_hero_', ''),
            roles: hero.roles || [],
            attackType: hero.attack_type || ''
          };
        }
      }
    }
  } catch (e) { /* without hero list, the plan uses only IDs */ }
  return heroConstants || {};
}

export function getSideInfo(side) {
  if (!side) return null;
  const isRadiant = side === 'radiant';
  return {
    us: isRadiant ? 'Radiant' : 'Dire',
    them: isRadiant ? 'Dire' : 'Radiant',
    safeLane: isRadiant ? 'bot' : 'top',
    offLane: isRadiant ? 'top' : 'bot'
  };
}

const DOTA2AI_BASE = 'https://dota2.ai/api/agent/';

export async function fetchLaneMatchups(usage, heroConstantsMap, parsedPlan) {
  const rankGroup = RANK_GROUP_MAP[parsedPlan.bracketLevel] || '';
  const fetchJobs = [];
  for (const [ourPosition, theirPositions] of LANE_MATCHUPS_CONFIG) {
    for (const theirPosition of theirPositions) {
      const ourHero = heroConstantsMap[parsedPlan.players[ourPosition - 1].hero];
      const theirHero = heroConstantsMap[parsedPlan.them[theirPosition - 1]];
      if (!ourHero || !theirHero || !ourHero.slug || !theirHero.slug) continue;
      fetchJobs.push((async () => {
        usage.d2ai++;
        try {
          const response = await fetch(
            `${DOTA2AI_BASE}matchup?hero=${ourHero.slug}&vs=${theirHero.slug}${rankGroup ? '&rank=' + rankGroup : ''}`,
            { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000), cf: { cacheTtl: 86400 } }
          );
          if (response.status === 429) usage.d2lim++;
          const data = response.ok ? await response.json() : null;
          const lines = data && data.lines && Array.isArray(data.lines.en) ? data.lines.en : null;
          return lines
            ? `Our Pos ${ourPosition} ${ourHero.name} vs their Pos ${theirPosition} ${theirHero.name}:\n` + lines.slice(0, 16).map(line => '  ' + String(line).slice(0, 220)).join('\n')
            : null;
        } catch (e) { return null; }
      })());
    }
  }
  return (await Promise.all(fetchJobs)).filter(Boolean);
}

export function buildPrompt(parsedPlan, heroConstantsMap, matchupLines) {
  const sideInfo = getSideInfo(parsedPlan.side);
  const positionDescriptions = sideInfo
    ? {
        1: `Carry (safe lane, ${sideInfo.safeLane})`,
        2: 'Mid',
        3: `Offlane (${sideInfo.offLane})`,
        4: `Soft support (offlane, ${sideInfo.offLane})`,
        5: `Hard support (safe lane, ${sideInfo.safeLane})`
      }
    : {
        1: 'Carry (safe lane)', 2: 'Mid', 3: 'Offlane', 4: 'Soft support (offlane)', 5: 'Hard support (safe lane)'
      };
  const describeHero = id => {
    const heroInfo = heroConstantsMap[id];
    return heroInfo ? `${heroInfo.name} (${heroInfo.attackType}; ${heroInfo.roles.join(', ')})` : `hero id ${id}`;
  };
  const rankLabel = RANK_GROUP_MAP[parsedPlan.bracketLevel]
    ? ['', 'Herald–Guardian', 'Herald–Guardian', 'Crusader–Archon', 'Crusader–Archon', 'Legend–Ancient', 'Legend–Ancient', 'Divine–Immortal', 'Divine–Immortal'][parsedPlan.bracketLevel]
    : 'unknown';
  const ourTeamLines = parsedPlan.players.map(player =>
    `- Pos ${player.pos} ${positionDescriptions[player.pos]}: ${describeHero(player.hero)}. ` +
    (player.accountId
      ? (player.games
        ? `This player has ${player.games} public matches on this hero (${Math.round(player.wins / player.games * 100)}% won).`
        : 'This player has never played this hero in public matches.')
      : 'Player from outside the group, no data.')
  ).join('\n');
  const theirTeamLines = parsedPlan.them.map((heroId, index) =>
    `- Pos ${index + 1} (${parsedPlan.unsurePositions && parsedPlan.unsurePositions[index] ? 'uncertain: this hero could play another position' : 'estimated'}): ${describeHero(heroId)}`
  ).join('\n');
  const sideDescription = sideInfo
    ? `Our team plays on the ${sideInfo.us} side; the enemy is ${sideInfo.them}. Our safe lane is the ${sideInfo.safeLane} lane and our offlane is the ${sideInfo.offLane} lane; the enemy safe lane is the ${sideInfo.offLane} lane and their offlane is the ${sideInfo.safeLane} lane.`
    : 'Map side: unknown.';
  return `Ranked All Pick, Dota 2 pub match. Our team's rank bracket: ${rankLabel}.
${sideDescription}

Our team (positions are certain):
${ourTeamLines}

Enemy team (positions estimated from where each hero is usually played):
${theirTeamLines}

Lane matchup data from dota2.ai (public and pro match statistics, not this match):
${matchupLines.length ? matchupLines.join('\n') : '(unavailable for this draft)'}

Write the game plan for our team.`;
}