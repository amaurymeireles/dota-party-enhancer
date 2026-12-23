// routes/heroes.js — lista de heróis servida pelo Worker (PR 4e).
//
// GET /heroes — devolve a lista de heróis no MESMO formato que o navegador espera em saveHeroes():
//   uma ARRAY de {id, name:'npc_dota_hero_<slug>', localized_name}. A base é a lista guardada no repositório
//   (lib/hero-list.js); o constants do OpenDota (cache Cloudflare 86400s) só acrescenta heróis mais novos.
//   Se o OpenDota falhar (429 etc.), responde a lista do repositório: nunca vazio, nunca 503. Não usa o D1.
//
// Uso:
//   GET /heroes   -> [{id:1,name:'npc_dota_hero_antimage',localized_name:'Anti-Mage'}, ...]

import { jsonResponse } from '../infrastructure/cors.js';
import { fetchHeroConstants } from '../lib/plan-helpers.js';
import { HERO_LIST } from '../lib/hero-list.js';

export async function handleHeroesRequests(request, env, url, usage) {
  if (request.method !== 'GET' || !/^\/heroes\/?$/.test(url.pathname)) {
    return jsonResponse({ error: 'Método não suportado.' }, 405);
  }
  const byId = new Map(HERO_LIST.map(([id, slug, name]) => [id, { id, name: `npc_dota_hero_${slug}`, localized_name: name }]));
  const constants = await fetchHeroConstants().catch(() => ({})); // {id -> {name(localized), slug, ...}}
  for (const [id, v] of Object.entries(constants || {})) {
    if (Number.isInteger(Number(id)) && v && v.slug && v.name) {
      byId.set(Number(id), { id: Number(id), name: `npc_dota_hero_${v.slug}`, localized_name: v.name });
    }
  }
  const out = [...byId.values()].sort((a, b) => a.id - b.id);
  return jsonResponse(out);
}
