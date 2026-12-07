import { jsonResponse } from '../infrastructure/cors.js';

export async function lookupSteamProfile(url, env, usage) {
  const path = url.searchParams.get('path') || '';
  const steamKey = env.STEAM_KEY;
  let steamId64 = null;
  let match;

  if ((match = path.match(/^id\/([^\/]+)$/))) {
    usage.steam++;
    const response = await fetch(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${steamKey}&vanityurl=${encodeURIComponent(match[1])}`)
      .then(response => response.json());
    if (response.response && response.response.success === 1) {
      steamId64 = response.response.steamid;
    }
  } else if ((match = path.match(/^profiles\/(\d{17})$/))) {
    steamId64 = match[1];
  }

  let name = null;
  let avatar = null;
  if (steamId64) {
    usage.steam++;
    const summary = await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${steamKey}&steamids=${steamId64}`)
      .then(response => response.json());
    const player = summary.response && summary.response.players && summary.response.players[0];
    if (player) {
      name = player.personaname;
      avatar = player.avatarmedium;
    }
  }

  return jsonResponse({ steamid: steamId64, name, avatar });
}