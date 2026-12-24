// Cloudflare Worker do Dota Roles Assistant.
//
// Rotas:
//   GET    /?path=id/<nome> | profiles/<id64>   perfil da Steam (API oficial)
//   GET    /players?since=<ms>                  jogadores alterados desde <ms> (0 = todos)
//   PUT    /players/<id>                        cria ou atualiza um jogador {name, prefs, vetos, accounts: [{url}]}
//   DELETE /players/<id>                        remove um jogador
//   GET    /dota2                              disponibilidade do Dota 2: o Game Coordinator respondeu à API da Valve? {gc, version, ms}
//   GET    /usage                              uso do dia (UTC) e dos últimos 7 dias (inclui chamadas e relatórios do dota2.ai)
//   GET    /bench?heroes=1,2,3                 referências de desempenho por herói guardadas (30 dias; vencidas também são devolvidas)
//   POST   /bench                              guarda referências baixadas pelo navegador {heroes: {id: {gpm, xpm, lhpm}}}
//   GET    /history?days=14                    composições confirmadas (rodízio)
//   POST   /history                            confirma uma composição {players: [{id, pos}]}
//   GET    /reviews                            partidas ranqueadas dos últimos 14 dias (Match Review), sem duplicar
//   POST   /reviews                            guarda partidas buscadas pelo navegador {matches: [[match_id, início (s), radiant venceu 0/1, nível médio | null, [[account_id (ou -1 a -10 para quem é de fora do grupo), radiant 0/1, hero_id | null, posição 1-5 | null], ...]], ...]}
//                                               (também pede ao OpenDota a análise do replay: até 5 por envio e 100 por dia, 3 tentativas por partida com 6 h de espera; devolve {saved, asked})
//   GET    /matches                            partidas armazenadas por janela de dias (POST/GET, retenção 365 dias; ?days=1..365, ?account_id=<32-bit>; com ?limit traz pos_est, a posição estimada)
//   POST   /matches                            guarda um lote de partidas + estatísticas do grupo {matches: [{match_id, start_time, radiant_win, players: [{account_id, player_slot, hero_id, ...}]}]}
//   GET    /ratings                            rating híbrido calculado no Worker (skill 0-100 + win rate ajustada 65/35), filtrado pela formula_version vigente
//   POST   /ratings/recompute                  recalcula e grava o player_ratings de todas as contas do grupo (on-demand, idempotente, re-executável)
//   GET    /heroes                             lista de heróis no formato do navegador [{id, name:'npc_dota_hero_<slug>', localized_name}] (lista do repositório; o OpenDota só acrescenta heróis novos)
//   GET    /d2ai/<match>/scoreboard            placar da partida pelo dota2.ai (herói, K/D/A, GPM...) — só partidas do Match Review
//   GET    /d2ai/<match>/status                se o replay já foi analisado pelo dota2.ai (trace) e o andamento da análise
//   POST   /d2ai/<match>/prepare               pede ao dota2.ai para baixar e analisar o replay
//   GET    /d2ai/<match>/review?hero=<slug>    relatório de um herói: primeiro o guardado no D1, senão o andamento no dota2.ai
//   POST   /d2ai/<match>/review {hero}         pede ao dota2.ai o relatório de um herói (em inglês)
//   GET    /plan?k=<seleção>                   plano de jogo guardado da seleção (status ready) ou status none, se a chave da Anthropic está configurada e quantos planos novos restam hoje
//   POST   /plan {lang, bracket, side ('radiant' | 'dire', opcional), us: [{hero, acc, games, wins, rank}] (Pos 1→5), them: [{hero}] (Pos estimada 1→5)}
//                                               gera o plano de jogo com o Claude (ou devolve o guardado) — usa o secret ANTHROPIC_API_KEY
//   GET    /duos?side=r|d&us=a.b.c.d.e&them=f.g.h.i.j   partidas e vitórias de cada herói, de cada par do mesmo time e de cada
//                                               confronto (seu herói x herói do inimigo), do lado de cada time, nos últimos dias
//                                               de partidas ranqueadas All Pick coletadas do OpenDota (sinergia e counter do Assistente de Seleção)
//
// Tarefa agendada (PAUSADA: `crons = []` no wrangler.toml). Quando ativa, a cada minuto busca uma página de partidas públicas do OpenDota (/publicMatches, ~4 h atrás)
// e soma as ranqueadas All Pick com os 10 heróis nos contadores do dia (tabela duo_days). Ver collectDuoPublicMatches().
//
// Publicação: automática pelo GitHub Actions a cada push na main que altere worker/
// (.github/workflows/deploy-worker.yml, configuração em worker/wrangler.toml).
//
// Secrets no painel da Cloudflare (Settings → Variables and Secrets); o D1 fica em wrangler.toml:
//   STEAM_KEY          secret com a chave da Steam Web API
//   ANTHROPIC_API_KEY  secret com a chave da API da Anthropic (plano de jogo do Assistente de Seleção; opcional)
//   DB         banco D1 (a tabela é criada automaticamente)
//
// Para voltar à lista padrão do código (DEFAULT_PLAYERS em index.html),
// rode no console do D1:  DELETE FROM players;

import { CORS_HEADERS, jsonResponse } from './infrastructure/cors.js';
import { createUsageCounter, persistUsageMetrics } from './infrastructure/database.js';
import { handlePlayerRequests } from './routes/players.js';
import { handleUsageRequest } from './routes/usage.js';
import { handleBenchRequests } from './routes/bench.js';
import { handleHistoryRequests } from './routes/history.js';
import { handleReviewRequests } from './routes/reviews.js';
import { handleMatchRequests } from './routes/matches.js';
import { handleRatingsRequests } from './routes/ratings.js';
import { handleHeroesRequests } from './routes/heroes.js';
import { getGameCoordinatorStatus } from './routes/dota2.js';
import { lookupSteamProfile } from './routes/steam.js';
import { handleDuoRequests, collectDuoPublicMatches } from './routes/duos.js';
import { orchestratePlanRequest } from './routes/plan.js';
import { handleDota2AiRequests } from './routes/dota2ai.js';

export default {
  async fetch(request, env, context) {
    const usage = createUsageCounter();
    const finalize = response => {
      context.waitUntil(persistUsageMetrics(env, usage));
      return response;
    };

    if (request.method === 'OPTIONS') {
      return finalize(new Response(null, { headers: CORS_HEADERS }));
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    try {
      const playerMatch = pathname.match(/^\/players(?:\/([\w-]{1,40}))?\/?$/);
      if (playerMatch) {
        return finalize(await handlePlayerRequests(request, env, url, playerMatch[1], usage));
      }
      if (/^\/usage\/?$/.test(pathname)) {
        return finalize(await handleUsageRequest(env, usage));
      }
      if (/^\/dota2\/?$/.test(pathname)) {
        return finalize(await getGameCoordinatorStatus(usage));
      }
      if (/^\/bench\/?$/.test(pathname)) {
        return finalize(await handleBenchRequests(request, env, url, usage));
      }
      if (/^\/history\/?$/.test(pathname)) {
        return finalize(await handleHistoryRequests(request, env, url, usage));
      }
      if (/^\/reviews\/?$/.test(pathname)) {
        return finalize(await handleReviewRequests(request, env, url, usage, context));
      }
      if (/^\/matches\/?$/.test(pathname)) {
        return finalize(await handleMatchRequests(request, env, url, usage));
      }
      if (/^\/ratings(?:\/recompute)?\/?$/.test(pathname)) {
        return finalize(await handleRatingsRequests(request, env, url, usage));
      }
      if (/^\/heroes\/?$/.test(pathname)) {
        return finalize(await handleHeroesRequests(request, env, url, usage));
      }
      if (/^\/plan\/?$/.test(pathname)) {
        return finalize(await orchestratePlanRequest(request, env, url, usage));
      }
      if (/^\/duos\/?$/.test(pathname)) {
        return finalize(await handleDuoRequests(env, url, usage));
      }
      const d2aiMatch = pathname.match(/^\/d2ai\/(\d{1,13})\/(scoreboard|status|prepare|review)\/?$/);
      if (d2aiMatch) {
        return finalize(await handleDota2AiRequests(request, env, url, usage, Number(d2aiMatch[1]), d2aiMatch[2]));
      }
      return finalize(await lookupSteamProfile(url, env, usage));
    } catch (error) {
      return finalize(jsonResponse({ error: 'Erro no servidor: ' + error.message }, 500));
    }
  },

  async scheduled(event, env, context) {
    context.waitUntil(collectDuoPublicMatches(env));
  }
};