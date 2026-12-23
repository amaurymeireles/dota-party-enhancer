// routes/heroes.js — lista de heróis servida pelo Worker (PR 4e).
//
// GET /heroes — devolve a lista de heróis no MESMO formato que o navegador espera em saveHeroes():
//   uma ARRAY de {id, name:'npc_dota_hero_<slug>', localized_name}. Reusa o fetch de
//   api.opendota.com/api/constants/heroes já existente (plan-helpers.fetchHeroConstants) com o
//   cache Cloudflare cacheTtl 86400 — o navegador NÃO chama o OpenDota direto para /heroes (evita o
//   429 em primeira visita/perfil novo). Não usa o D1.
//
// Uso:
//   GET /heroes   -> [{id:1,name:'npc_dota_hero_antimage',localized_name:'Anti-Mage'}, ...]

import { jsonResponse } from '../infrastructure/cors.js';
import { fetchHeroConstants } from '../lib/plan-helpers.js';

export async function handleHeroesRequests(request, env, url, usage) {
  if (request.method !== 'GET' || !/^\/heroes\/?$/.test(url.pathname)) {
    return jsonResponse({ error: 'Método não suportado.' }, 405);
  }
  const constants = await fetchHeroConstants(); // {id -> {name(localized), slug, roles, attackType}}
  // Defensa: se o upstream falhou (OpenDota 429/etc.), fetchHeroConstants devolve {}. NUNCA serve 200
  // com array vazio — isso apagaria a lista boa no navegador. Nesse caso respondemos 503 com erro,
  // e o cliente mantém a sua lista em cache.
  if (!constants || Object.keys(constants).length === 0) {
    return jsonResponse({ error: 'lista de heróis do OpenDota indisponível (upstream falhou); tente de novo em breve.' }, 503);
  }
  const out = [];
  for (const [id, v] of Object.entries(constants)) {
    if (Number.isInteger(Number(id)) && v && v.slug && v.name) {
      out.push({ id: Number(id), name: `npc_dota_hero_${v.slug}`, localized_name: v.name });
    }
  }
  out.sort((a, b) => a.id - b.id);
  // Defensa extra: mesmo com constants preenchido, se o reshape/loop não gerou nada (dados inesperados),
  // não serve 200-[]. Melhor 503 para o cliente preservar o cache e degradar graciosamente.
  if (out.length === 0) {
    return jsonResponse({ error: 'lista de heróis indisponível no momento.' }, 503);
  }
  return jsonResponse(out);
}