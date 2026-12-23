// routes/ratings.js — Rating híbrido (PR 4) calculado no Worker.
//
// POST /ratings/recompute — recalcula o rating de cada conta do grupo a partir de match_player_stats
//   JOIN matches (has_parsed=1 e pos conhecida alimentam o Skill; has_parsed=0 e pos null ficam fora
//   tanto do skill quanto do winc, para não enviesar). Gravado em player_ratings, todas as linhas
//   reescritas de uma vez (idempotente e re-executável); formula_version segue FORMULA_VERSION.
//   Retorna { recomputed, accounts } com o nº de contas recalibradas e o de linhas gravadas.
// GET /ratings — devolve os ratings atuais filtrados pela formula_version vigente (antigos nunca
//   se misturam): { ref, now, formula_version, recomputed_at, ratings:[{account_id, player_id, positions,
//   radar}] }. Se não houver linha pré-computada, ratings vem vazio e a UI cai no fallback local.
//
// Fórmula híbrida (decisão CTO: 65/35 Skill:WinRate, reusando o winc existente com WR_K=10):
//   skill = percentis por herói contra o bench do grupo (paridade full com o navegador: pct(),
//           matchMetrics(), robust(), toScale() reproduzidos aqui, com o bench vindo de GET /bench)
//   winc  = (w + WR_K*0.5) / (g + WR_K)  -> escala 0-100 como toScale
//   hybrid= 0.65*skill + 0.35*winc_adj
//   mortes e assistências (v4): comparadas com o esperado da posição x herói no próprio grupo
//           (buildReference). Mortes pesam 10% da partida; assistências entram na parte de luta
//           (15% carry/mid, 25% offlane, 50% suportes). A referência é gravada em meta no recálculo e
//           devolvida em GET /ratings (campo ref) para o navegador calcular igual.
//   partidas recentes (v4): peso 0,5^(idade em dias/90) na média do skill e na taxa de vitória que
//           entra na nota. Quantidade de jogos (encolhimento, conf, "!") continua sem peso.
//   wards e stacks (v5): só suportes (4 e 5). Wards observer 4%, sentry 4% e stacks 2% da partida,
//           comparados com o esperado da posição no grupo. Só o Worker usa: o navegador não recebe
//           esses campos do OpenDota, então o skill calculado nele (sem nota do servidor) os ignora.
//   tier  = grade S-F do rating (cortes 90/80/70/60/50, sobre o número arredondado);
//   skill_tier = o mesmo para o skill; conf = n/(n+CONF_K)
//   radar continua calculado no navegador (roles.js), não entra aqui.

import { jsonResponse } from '../infrastructure/cors.js';
import { executeQuery, queryByIds, executeBatch, initializeTables } from '../infrastructure/database.js';
import { parseBenchData } from './bench.js';

// Forma a mesma referência que o navegador guarda no cache/bench (arrays [percentile, value]).
function benchPoint(p) { return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [p[0], p[1]] : null; }

const MIN_DUR = 15 * 60;
const SHRINK_K = 8, NEW_POS_PENALTY = 0.04, CONF_K = 10, WR_K = 10;
export const FORMULA_VERSION = 5; // bump a cada mudança de pesos/fórmula/WR_K/bench bin.

// Fallback de posição a partir da LANE (v2.49.11). Espelha EXATAMENTE o classify() do navegador
// (js/core/model.js) para paridade: mesmos thresholds e mesmas ramificações de lane_role.
// IMPORTANTE — ficar em sincronia com js/core/model.js classify():
//   * lane_role é LANE, não posição: o resultado é uma APROXIMAÇÃO (o comentário de precisão fica aqui).
//   * Uma posição real (position_est / s.pos) sempre ganha — este fallback só roda quando s.pos é null.
// Ambiguidade (buckets J/C/S): o navegador distribui essas partidas entre posições na proporção do
// histórico conhecido (allocate()). No servidor resolvemos num 1-5 concreto com a regra documentada:
//   J (core na jungle -> carry ou offlane)  : posição mais jogada entre {1,3}; padrão 1.
//   C (core 1/2/3)                         : posição mais jogada entre {1,2,3}; padrão 1.
//   S (suporte 4/5)                        : posição mais jogada entre {4,5}; padrão 5.
function classifyLaneFallback(role, roam, gpm, lh, dur, resolve) {
  const mins = dur ? dur / 60 : null; let core;
  if (lh != null && mins) core = lh / mins >= 2.6;
  else if (gpm != null) core = gpm >= 430;
  else return null; // sem lh e sem gpm: não dá para classificar (mesmo que o navegador)
  if (roam) return 4;
  if (role === 2) return core ? 2 : 4;
  if (role === 1) return core ? 1 : 5;
  if (role === 3) return core ? 3 : 4;
  if (role === 4) return core ? resolve('J') : 4;
  return core ? resolve('C') : resolve('S');
}

// Resolve um bucket ambíguo (J/C/S) para 1-5 pela posição mais jogada do jogador nas suas OUTRAS
// partidas (com pos conhecida). Sem histórico, usa o padrão documentado (J->1, C->1, S->5).
function makeAmbiguityResolver(knownCount) {
  return (bucket) => {
    if (bucket === 'J') return knownCount[1] + knownCount[3] === 0 ? 1 : (knownCount[1] >= knownCount[3] ? 1 : 3);
    if (bucket === 'C') {
      const sum = knownCount[1] + knownCount[2] + knownCount[3];
      if (sum === 0) return 1;
      let best = 1; for (const p of [2, 3]) if (knownCount[p] > knownCount[best]) best = p;
      return best;
    }
    if (bucket === 'S') return knownCount[4] + knownCount[5] === 0 ? 5 : (knownCount[4] >= knownCount[5] ? 4 : 5);
    return 1;
  };
}
const COMP_W = { 1: { farm: .50, xp: .15, fight: .25, push: .10 }, 2: { farm: .35, xp: .25, fight: .30, push: .10 }, 3: { farm: .30, xp: .25, fight: .30, push: .15 }, 4: { farm: .20, xp: .35, fight: .45, push: 0 }, 5: { farm: .20, xp: .45, fight: .35, push: 0 } };

// Mortes, assistências e partidas recentes (v4). IMPORTANTE: manter igual a js/core/model.js.
const DEATH_W = .10, ASSIST_SHARE = { 1: .15, 2: .15, 3: .25, 4: .50, 5: .50 }, HERO_K = 20, HALF_LIFE_DAYS = 90;
// Wards e stacks (v5): peso na partida dos suportes. Cada item: [coluna, peso].
const SUPPORT_PARTS = [['obs', .04], ['sen', .04], ['st', .02]], SUPPORT_POS = [4, 5];
const clamp01 = v => Math.max(0, Math.min(1, v));
// Sem data, a partida pesa 1. Como a média é normalizada, só a diferença de idade entre partidas importa.
const recencyW = (t, now) => t ? Math.pow(.5, Math.max(0, now / 1000 - t) / 86400 / HALF_LIFE_DAYS) : 1;
const weighted = l => l.reduce((s, x) => s + x.v * x.w, 0) / l.reduce((s, x) => s + x.w, 0);

// Referência do grupo: mortes e assistências por minuto de cada posição, e um fator por herói
// (total real do herói / total que as posições em que ele foi jogado esperariam), puxado para 1.
// Só entram partidas com posição (real ou estimada, já sem colisão): chame depois de resolveCollisions.
export function buildReference(rows) {
  const used = rows.filter(r => (r.pos ?? r.guess) != null && r.duration >= MIN_DUR && r.deaths != null && r.assists != null);
  if (!used.length) return null;
  const sum = {};
  for (const r of used) {
    const s = sum[r.pos ?? r.guess] = sum[r.pos ?? r.guess] || { d: 0, a: 0, m: 0 };
    s.d += r.deaths; s.a += r.assists; s.m += r.duration / 60;
  }
  const pos = {}, heroes = {}, hero = {};
  for (const [p, s] of Object.entries(sum)) pos[p] = [s.d / s.m, s.a / s.m];
  for (const r of used) {
    const h = heroes[r.hero_id] = heroes[r.hero_id] || { n: 0, d: 0, a: 0, ed: 0, ea: 0 }, [d, a] = pos[r.pos ?? r.guess], mins = r.duration / 60;
    h.n++; h.d += r.deaths; h.a += r.assists; h.ed += d * mins; h.ea += a * mins;
  }
  const factor = (n, real, expected) => expected > 0 ? (n * (real / expected) + HERO_K) / (n + HERO_K) : 1;
  for (const [id, h] of Object.entries(heroes)) hero[id] = [factor(h.n, h.d, h.ed), factor(h.n, h.a, h.ea)];
  // Média por minuto de wards e stacks de cada posição de suporte. Campo ausente fica fora da média.
  const sup = {};
  for (const p of SUPPORT_POS) {
    const list = used.filter(r => (r.pos ?? r.guess) === p);
    sup[p] = SUPPORT_PARTS.map(([k]) => {
      const with_ = list.filter(r => r[k] != null), mins = with_.reduce((s, r) => s + r.duration / 60, 0);
      return mins ? with_.reduce((s, r) => s + r[k], 0) / mins : null;
    });
  }
  return { v: FORMULA_VERSION, pos, hero, sup };
}

// Notas (0-1) de mortes e assistências da partida; null quando não há referência ou dado.
function deathAssist(r, ref, mins) {
  const base = ref && ref.pos[r.pos];
  if (!base) return { death: null, assist: null };
  const f = ref.hero[r.hero] || [1, 1], ed = base[0] * f[0] * mins, ea = base[1] * f[1] * mins;
  return {
    death: r.d != null && ed > 0 ? clamp01(.5 + (ed - r.d) / (2 * ed)) : null,
    assist: r.a != null && ea > 0 ? clamp01(r.a / (2 * ea)) : null
  };
}

// Aplica wards e stacks à nota (0-1) de uma partida de suporte; sem dado ou referência, não muda nada.
function withSupport(m, r, ref, mins) {
  const base = ref && ref.sup && ref.sup[r.pos];
  if (!base) return m;
  let used = 0, sum = 0;
  SUPPORT_PARTS.forEach(([k, w], i) => {
    if (r[k] == null || !(base[i] > 0)) return;
    used += w; sum += w * clamp01(r[k] / (2 * base[i] * mins));
  });
  return (1 - used) * m + sum;
}

const avgV = a => { const v = (a || []).filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };

// Percentil (interpolação linear) — idêntico ao pct() do navegador.
function pct(arr, v) {
  if (v == null || !isFinite(v) || !arr || !arr.length) return null;
  if (v <= arr[0][1]) return arr[0][1] > 0 ? Math.max(0, arr[0][0] * v / arr[0][1]) : 0;
  for (let k = 1; k < arr.length; k++) { const [p0, v0] = arr[k - 1], [p1, v1] = arr[k]; if (v <= v1) return v1 === v0 ? p1 : p0 + (p1 - p0) * (v - v0) / (v1 - v0); }
  return arr[arr.length - 1][0];
}
// Média robusta: descarta os 10% extremos quando há 10+ partidas; depois pesa pelas datas. `l` = [{v,w}].
function robust(l) {
  if (!l.length) return null;
  const v = l.slice().sort((x, y) => x.v - y.v), cut = l.length >= 10 ? Math.floor(l.length * .1) : 0;
  return weighted(v.slice(cut, v.length - cut));
}
const toScale = m => Math.max(0, Math.min(100, 50 + (m - .5) * 125));
const grade = n => n >= 90 ? 'S' : n >= 80 ? 'A' : n >= 70 ? 'B' : n >= 60 ? 'C' : n >= 50 ? 'D' : 'F';
// A letra sai do número arredondado que a tela mostra (69,6 aparece como 70, então é B).
const gradeOf = n => grade(Math.round(n));

// matchMetrics replicado: usa o bench do herói (arrays [percentile,value]) + os campos guardados.
// Retorna null quando a partida não pode ser avaliada (sem bench, sem duração, sem componente), igual
// ao navegador — essas partidas contam para games/wins mas não para o skill.
function matchMetrics(r, bench, ref) {
  const b = bench; if (!b || !r.dur || r.dur < MIN_DUR) return null;
  const mins = r.dur / 60;
  const c = {
    farm: avgV([pct(b.gpm, r.gpm), pct(b.lhpm, r.lh != null ? r.lh / mins : null)]),
    xp: pct(b.xpm, r.xpm),
    fight: avgV([pct(b.kpm, r.k != null ? r.k / mins : null), pct(b.hdpm, r.hd != null ? r.hd / mins : null)]),
    push: pct(b.td, r.td),
    heal: b.hhpm && b.hhpm.length && b.hhpm[b.hhpm.length - 1][1] > 1 ? pct(b.hhpm, r.hh != null ? r.hh / mins : null) : null
  };
  const { death, assist } = deathAssist(r, ref, mins);
  if (assist != null && c.fight != null) c.fight = (1 - ASSIST_SHARE[r.pos]) * c.fight + ASSIST_SHARE[r.pos] * assist;
  const W = COMP_W[r.pos]; let s = 0, w = 0;
  for (const k of ['farm', 'xp', 'fight', 'push']) if (W[k] && c[k] != null) { s += W[k] * c[k]; w += W[k]; }
  if (!w) return null;
  return withSupport(death == null ? s / w : (1 - DEATH_W) * (s / w) + DEATH_W * death, r, ref, mins);
}

export async function loadBenchByHero(env, usage, heroes) {
  const ids = [...new Set(heroes.filter(h => h != null))];
  const out = {};
  if (!ids.length) return out;
  const rows = await queryByIds(env, usage, marks => `SELECT hero, data, at FROM bench WHERE hero IN (${marks})`, ids);
  for (const row of rows) {
    try {
      const d = parseBenchData(row.data);
      if (d && d.v === 2) {
        out[row.hero] = {
          gpm: (d.gpm || []).map(benchPoint).filter(Boolean), xpm: (d.xpm || []).map(benchPoint).filter(Boolean),
          lhpm: (d.lhpm || []).map(benchPoint).filter(Boolean), kpm: (d.kpm || []).map(benchPoint).filter(Boolean),
          hdpm: (d.hdpm || []).map(benchPoint).filter(Boolean), hhpm: (d.hhpm || []).map(benchPoint).filter(Boolean),
          td: (d.td || []).map(benchPoint).filter(Boolean)
        };
      }
    } catch (e) { /* linha de bench corrompida: ignora */ }
  }
  return out;
}

// Dois companheiros não ocupam a mesma posição. Só palpites (pos null) mudam de lugar: a posição real
// sempre fica; entre palpites iguais fica quem teve mais GPM; o outro vai para a posição de apoio.
// Se o destino também estiver ocupado no time, o palpite fica como está. Grava o palpite em r.guess.
const MOVE_TO = { 1: 5, 2: 4, 3: 4, 4: 5, 5: 4 };
export function resolveCollisions(rows) {
  const byAcc = {}, teams = {};
  for (const r of rows) (byAcc[r.account_id] = byAcc[r.account_id] || []).push(r);
  for (const list of Object.values(byAcc)) {
    const resolve = resolverFor(list);
    for (const r of list) r.guess = r.pos != null ? null : classifyLaneFallback(r.lane_role, r.is_roaming, r.gpm, r.last_hits, r.duration, resolve);
  }
  for (const r of rows) {
    if (r.match_id == null) continue;
    const key = r.match_id + ':' + (r.player_slot < 128 ? 'r' : 'd');
    (teams[key] = teams[key] || []).push(r);
  }
  for (const team of Object.values(teams)) {
    const taken = new Set(team.filter(r => r.pos != null).map(r => r.pos));
    const losers = [];
    for (const r of team.filter(r => r.guess != null).sort((a, b) => (b.gpm || 0) - (a.gpm || 0) || a.account_id - b.account_id)) {
      if (taken.has(r.guess)) losers.push(r); else taken.add(r.guess);
    }
    for (const r of losers) {
      const to = MOVE_TO[r.guess];
      if (!taken.has(to)) { r.guess = to; taken.add(to); }
    }
  }
  return rows;
}

// Resolvedor das ambiguidades de uma conta: só as posições REAIS contam.
function resolverFor(rows) {
  const knownCount = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of rows) if (r.pos != null && knownCount[r.pos] != null) knownCount[r.pos]++;
  return makeAmbiguityResolver(knownCount);
}

// Recalcula por conta. `rows` = match_player_stats JOIN matches para has_parsed=1 da conta, com pos.
// Exportado para o fixture de teste (worker/test/ratings-fixture.mjs).
export function computeAccount(rows, bench, ref = null, now = Date.now()) {
  // Fallback v2.49.11: posições REAIS (pos conhecida) do jogador resolvem os buckets ambíguos
  // (J/C/S) do fallback de lane.
  const resolve = resolverFor(rows);
  // rec por partida (has_parsed=1). win = (slot<128) === radiant_win (lado do jogador == lado vencedor).
  // pos REAL sempre ganha; só usa o fallback de lane quando pos é null (e não sobrescreve nunca).
  const recs = [];
  for (const r of rows) {
    // r.guess: palpite já sem colisão no time (resolveCollisions).
    let pos = r.pos ?? r.guess;
    if (pos == null) pos = classifyLaneFallback(r.lane_role, r.is_roaming, r.gpm, r.last_hits, r.duration, resolve);
    if (pos == null) continue; // sem pos real e sem lane para fallback: fora do skill e do winc
    const rec = { hero: r.hero_id, pos, dur: r.duration, gpm: r.gpm, xpm: r.xpm, lh: r.last_hits, k: r.kills, d: r.deaths, a: r.assists, hd: r.hero_damage, td: r.tower_damage, hh: r.hero_healing, obs: r.obs, sen: r.sen, st: r.st, win: Number((r.player_slot < 128) === (r.radiant_win === 1)), w: recencyW(r.start_time, now) };
    recs.push(rec);
  }
  if (!recs.length) return null;
  const by = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  for (const r of recs) { r.m = matchMetrics(r, bench[r.hero], ref); if (r.pos) by[r.pos].push(r); }
  const scored = recs.filter(r => r.m && r.pos);
  const overall = scored.length ? robust(scored.map(r => ({ v: r.m, w: r.w }))) : .5;
  // Com poucas partidas no total, o nível geral do jogador também é puxado para o típico (50).
  const overallAdj = (scored.length * overall + SHRINK_K * .5) / (scored.length + SHRINK_K);
  const pos = {};
  for (const p of [1, 2, 3, 4, 5]) {
    const all = by[p], sc = all.filter(r => r.m).map(r => ({ v: r.m, w: r.w })), n = sc.length, g = all.length, w = all.reduce((s, r) => s + r.win, 0);
    const prior = overallAdj - NEW_POS_PENALTY, m = n ? (n * robust(sc) + SHRINK_K * prior) / (n + SHRINK_K) : prior;
    const skill = toScale(m);
    // Partidas recentes pesam mais na taxa, mas a puxada para 50 usa a quantidade real de jogos.
    const winc = g ? (g * weighted(all.map(r => ({ v: r.win, w: r.w }))) + WR_K * .5) / (g + WR_K) : null;
    const wincAdj = winc == null ? null : toScale(winc);
    pos[p] = {
      g, n, skill,
      conf: n / (n + CONF_K),
      winc: winc == null ? null : winc,
      wr: g ? w / g : null,
      hybrid: skill !== null && wincAdj != null ? 0.65 * skill + 0.35 * wincAdj : null
    };
  }
  return { pos, overall };
}

export async function handleRatingsRequests(request, env, url, usage) {
  if (!env.DB) return jsonResponse({ error: 'Banco D1 não configurado (binding DB).' }, 503);
  await initializeTables(env, usage);

  if (request.method === 'POST' && /^\/ratings\/recompute\/?$/.test(url.pathname)) {
    // Contas do grupo: todas as account_id presentes em match_player_stats (o enrich só grava o grupo).
    const accRows = await executeQuery(env, usage, 'SELECT DISTINCT account_id FROM match_player_stats');
    const accounts = accRows.map(r => r.account_id).filter(Number.isInteger);
    // Linhas (has_parsed=1) de todas as contas de uma vez, com os campos e o resultado.
    // v2.49.11: inclui lane_role/is_roaming e aceita linhas sem pos mas COM lane_role, para o fallback
    // de posição derivado da lane (pos real continua sempre ganhando; linhas sem pos e sem lane ficam fora).
    const rows = await executeQuery(env, usage,
      'SELECT s.account_id, s.match_id, s.player_slot, s.hero_id, s.pos, s.lane_role, s.is_roaming, s.gold_per_min AS gpm, s.xp_per_min AS xpm, s.last_hits, s.kills, s.deaths, s.assists, ' +
        's.hero_damage, s.tower_damage, s.hero_healing, s.obs_placed AS obs, s.sen_placed AS sen, s.camps_stacked AS st, m.duration, m.radiant_win, m.start_time ' +
        'FROM match_player_stats s JOIN matches m ON m.match_id = s.match_id ' +
        'WHERE m.has_parsed = 1 AND (s.pos IS NOT NULL OR s.lane_role IS NOT NULL) AND m.start_time >= ?',
      Math.floor(Date.now() / 1000) - 365 * 86400
    );
    const bench = await loadBenchByHero(env, usage, rows.map(r => r.hero_id));
    const now = Date.now();
    const byAcc = {};
    resolveCollisions(rows);
    const ref = buildReference(rows);
    for (const r of rows) (byAcc[r.account_id] = byAcc[r.account_id] || []).push(r);
    let written = 0, recomputed = 0;
    // Apaga as linhas atuais (todas as versões) para regravar com a versão vigente — evita mistura.
    // Calcula tudo antes e grava num único batch: se algo falhar, as notas antigas continuam lá.
    const statements = [['DELETE FROM player_ratings']];
    for (const accountId of accounts) {
      const res = computeAccount(byAcc[accountId] || [], bench, ref, now);
      if (!res) continue;
      const playerId = 'acc:' + accountId;
      let n = 0;
      for (const p of [1, 2, 3, 4, 5]) {
        const v = res.pos[p];
        if (!v || !(v.g > 0)) continue;
        statements.push([
          'INSERT INTO player_ratings (player_id, pos, rating, tier, games, n_eff, win_rate, formula_version, computed_at, skill, adjusted_win_rate) ' +
          'VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(player_id, pos) DO UPDATE SET ' +
          'rating=excluded.rating, tier=excluded.tier, games=excluded.games, n_eff=excluded.n_eff, win_rate=excluded.win_rate, ' +
          'formula_version=excluded.formula_version, computed_at=excluded.computed_at, skill=excluded.skill, adjusted_win_rate=excluded.adjusted_win_rate',
          playerId, p, v.hybrid == null ? v.skill : v.hybrid, gradeOf(v.hybrid == null ? v.skill : v.hybrid), v.g, v.n, v.wr, FORMULA_VERSION, now, v.skill, v.hybrid == null ? null : toScale(v.winc)]);
        n++; written++;
      }
      if (n) recomputed++;
    }
    // A referência de mortes/assistências vai no mesmo batch: notas e referência nunca se desencontram.
    if (ref) statements.push(["INSERT OR REPLACE INTO meta (k, v) VALUES ('rating_ref', ?)", JSON.stringify(ref)]);
    await executeBatch(env, usage, statements);
    return jsonResponse({ recomputed, written, formula_version: FORMULA_VERSION, recomputed_at: now });
  }

  if (request.method === 'GET' && /^\/ratings\/?$/.test(url.pathname)) {
    const rows = await executeQuery(env, usage,
      'SELECT player_id, pos, rating, tier, games, n_eff, win_rate, formula_version, computed_at, skill, adjusted_win_rate FROM player_ratings WHERE formula_version = ?',
      FORMULA_VERSION
    );
    const byPlayer = {};
    for (const r of rows) (byPlayer[r.player_id] = byPlayer[r.player_id] || []).push(r);
    const ratings = [];
    for (const [playerId, posRows] of Object.entries(byPlayer)) {
      const accountId = Number(playerId.slice(4));
      ratings.push({
        account_id: accountId,
        player_id: playerId,
        positions: posRows.map(r => ({
          pos: r.pos, rating: r.rating, tier: r.tier, skill: r.skill, skill_tier: r.skill == null ? null : gradeOf(r.skill), win_rate: r.win_rate,
          adjusted_win_rate: r.adjusted_win_rate, games: r.games, n_eff: r.n_eff,
          confidence: r.n_eff == null ? null : Math.min(1, r.n_eff / (r.n_eff + CONF_K)), computed_at: r.computed_at
        })).sort((a, b) => a.pos - b.pos)
      });
    }
    const stored = await executeQuery(env, usage, "SELECT v FROM meta WHERE k = 'rating_ref'");
    let ref = null;
    try { const d = stored.length ? JSON.parse(stored[0].v) : null; if (d && d.v === FORMULA_VERSION) ref = d; } catch (e) { /* referência corrompida: o navegador calcula sem ela */ }
    return jsonResponse({ ref, now: Date.now(), formula_version: FORMULA_VERSION, recomputed_at: rows.length ? rows[0].computed_at : null, ratings });
  }

  return jsonResponse({ error: 'Método não suportado.' }, 405);
}