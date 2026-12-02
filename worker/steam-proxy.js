// Cloudflare Worker: resolve perfis da Steam com a API oficial.
// Configure a variável secreta STEAM_KEY no painel do Worker.
export default {
  async fetch(req, env) {
    const path = new URL(req.url).searchParams.get('path') || '';
    const key = env.STEAM_KEY;
    let id64 = null, m;
    if ((m = path.match(/^id\/([^\/]+)$/))) {
      const r = await fetch(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${key}&vanityurl=${encodeURIComponent(m[1])}`).then(r => r.json());
      if (r.response && r.response.success === 1) id64 = r.response.steamid;
    } else if ((m = path.match(/^profiles\/(\d{17})$/))) id64 = m[1];
    let name = null, avatar = null;
    if (id64) {
      const s = await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${key}&steamids=${id64}`).then(r => r.json());
      const p = s.response && s.response.players && s.response.players[0];
      if (p) { name = p.personaname; avatar = p.avatarmedium; }
    }
    return new Response(JSON.stringify({ steamid: id64, name, avatar }), {
      headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }
    });
  }
};
