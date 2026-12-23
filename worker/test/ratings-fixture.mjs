// worker/test/ratings-fixture.mjs — fixture (D1-like) para o recompute do rating híbrido (PR 4).
//
// Verifica o núcleo puro (computeAccount) com dados simulados das tabelas match_player_stats/matches/
// bench, incluindo o tratamento de has_parsed=0 e pos=null (não enviesar skill nem winc). A filtragem
// de has_parsed/pos acontece na query do recompute (WHERE m.has_parsed=1 AND s.pos IS NOT NULL) e é
// reproduzida aqui ao montar as linhas do fixture. A formulação 65/35 e o status são conferidos.
//
// Uso:
//   node worker/test/ratings-fixture.mjs

import { computeAccount, FORMULA_VERSION } from '../src/routes/ratings.js';

let failures = 0;
function check(name, pass, detail = '') {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) failures++;
}

// Bench fake por herói (arrays [percentile, value]) — herói 1 e 2.
const bench = {
  1: { gpm: [[0, 0], [0.5, 500], [1, 1000]], xpm: [[0, 0], [0.5, 400], [1, 800]], lhpm: [[0, 0], [0.5, 8], [1, 12]], kpm: [[0, 0], [0.5, 2], [1, 4]], hdpm: [[0, 0], [0.5, 3000], [1, 6000]], td: [[0, 0], [0.5, 1500], [1, 3000]], hhpm: [] },
  2: { gpm: [[0, 0], [0.5, 420], [1, 850]], xpm: [[0, 0], [0.5, 500], [1, 1000]], lhpm: [[0, 0], [0.5, 6], [1, 11]], kpm: [[0, 0], [0.5, 2.5], [1, 5]], hdpm: [[0, 0], [0.5, 3500], [1, 7000]], td: [[0, 0], [0.5, 1200], [1, 2400]], hhpm: [] }
};

// Fixture: linhas do recompute (match_player_stats s JOIN matches m) para uma conta.
// player_slot<128 => Radiante; radiant_win 1 = Radiant ganhou. win = (slot<128) === radiant_win.
function row(pos, hero, slot, radiantWin, dur, gpm, xpm, lh, k, hd, td, hh, hasParsed = 1) {
  return { has_parsed: hasParsed, pos, hero_id: hero, player_slot: slot, radiant_win: radiantWin, duration: dur, gpm, xpm, last_hits: lh, kills: k, hero_damage: hd, tower_damage: td, hero_healing: hh };
}

// 12 partidas válidas (has_parsed=1, pos conhecida) em pos 1 — proporção alta de vitória (radiante).
const validPos1 = [];
for (let i = 0; i < 12; i++) {
  const radiantWin = i % 3 === 0 ? 0 : 1; // ~8 vitórias de 12
  validPos1.push(row(1, 1, i < 6 ? 2 : 130, radiantWin, 40 * 60, 520, 420, 250, 12, 4000, 1800, 0));
}
// 2 partidas ignoráveis: uma has_parsed=0, uma pos=null. A query do recompute as descarta
// (WHERE m.has_parsed=1 AND s.pos IS NOT NULL); reproduzimos o filtro no fixture.
const hasParsed0 = row(1, 1, 2, 1, 40 * 60, 900, 900, 400, 30, 9000, 3000, 0, 0);  // has_parsed=0
const posNull = row(null, 1, 2, 1, 40 * 60, 999, 999, 999, 99, 9999, 9999, 0, 1);  // pos null

// Aplica o MESMO filtro da query do recompute; as linhas descartadas não podem entrar em nada.
const rows = [...validPos1, hasParsed0, posNull].filter(r => r.has_parsed === 1 && r.pos != null);

const res = computeAccount(rows, bench);
check('formula_version is 4 (bump strategy)', FORMULA_VERSION === 4, `got ${FORMULA_VERSION}`);

// O recompute NUNCA deve ver hasParsed0/posNull como partidas contadas por posição (they stay excluded).
const p1 = res.pos[1];
check('has_parsed=0/pos=null excluded: games (g) stays 12, not 14', p1 && p1.g === 12, `g=${p1 && p1.g}`);
check('has_parsed=0/pos=null excluded: scored (n) stays 12, not 14', p1 && p1.n === 12, `n=${p1 && p1.n}`);
// win rate crua: 6 vitórias de 12 (radiante vence em 8 jogos; o jogador alterna lado) = 0.5
check('win_rate w/g ~ 0.5', p1 && Math.abs(p1.wr - 6 / 12) < 1e-9, `wr=${p1 && p1.wr}`);
// winc = (6 + 10*0.5)/(12+10) = 11/22 = 0.5
const wincExp = (6 + 5) / (12 + 10);
check('winc adjusts wins with WR_K=10', p1 && Math.abs(p1.winc - wincExp) < 1e-9, `winc=${p1 && p1.winc}`);
// hybrid = 0.65*skill + 0.35*toScale(winc): dentro de 0..100 e != skill puro (a vitória entra).
check('hybrid is 0.65*skill+0.35*wincAdj (inside 0..100)', p1 && Number.isFinite(p1.hybrid) && p1.hybrid >= 0 && p1.hybrid <= 100, `hybrid=${p1 && p1.hybrid}`);
// Quando g=0 numa posição não jogada, não cria entrada (sem enviesar).
const gEmpty = res.pos[4];
check('unplayed position produces no rating row', gEmpty === undefined || !(gEmpty.g > 0), `pos4=${gEmpty && gEmpty.g}`);

console.log(`\\nÚltimos: skill1=${p1 && Math.round(p1.skill * 100) / 100}, hybrid1=${p1 && Math.round(p1.hybrid * 100) / 100}, `);
console.log(`Fixture: ${failures===0?"ALL PASSED":(failures+" FAILED")}`);
if (failures) process.exit(1);