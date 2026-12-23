// worker/test/lane-role-fallback.mjs — fixture do fallback de posição por LANE (v2.49.11).
//
// Caso real (Thales, account 87118353): linhas parseadas sem pos (position_est ausente no enrich),
// mas com lane_role presente. O fallback server-side espelha js/core/model.js classify() e resolve os
// buckets ambíguos (J/C/S) pela posição mais jogada do jogador; sem histórico, usa o padrão documentado.
//
// Uso:
//   node worker/test/lane-role-fallback.mjs

import { computeAccount, FORMULA_VERSION } from '../src/routes/ratings.js';

let failures = 0;
function check(name, pass, detail = '') {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) failures++;
}

// Bench fake (arrays [percentile, value]) — só precisa ser não-vazio para o skill ser calculado.
const bench = {
  74: { gpm: [[0, 0], [0.5, 600], [1, 1200]], xpm: [[0, 0], [0.5, 400], [1, 800]], lhpm: [[0, 0], [0.5, 8], [1, 12]], kpm: [[0, 0], [0.5, 2], [1, 4]], hdpm: [[0, 0], [0.5, 3000], [1, 6000]], td: [[0, 0], [0.5, 1500], [1, 3000]], hhpm: [] },
  1: { gpm: [[0, 0], [0.5, 600], [1, 1200]], xpm: [[0, 0], [0.5, 400], [1, 800]], lhpm: [[0, 0], [0.5, 8], [1, 12]], kpm: [[0, 0], [0.5, 2], [1, 4]], hdpm: [[0, 0], [0.5, 3000], [1, 6000]], td: [[0, 0], [0.5, 1500], [1, 3000]], hhpm: [] }
};
function row(pos, hero, slot, radiantWin, dur, gpm, xpm, lh, k, hd, td, hh, lane_role, is_roaming) {
  return { pos, hero_id: hero, player_slot: slot, radiant_win: radiantWin, duration: dur, gpm, xpm, last_hits: lh, kills: k, hero_damage: hd, tower_damage: td, hero_healing: hh, lane_role, is_roaming };
}

check('formula_version still 2', FORMULA_VERSION === 2);

// ---- A) Caso Thales: pos=null, lane_role=3, lh=88, duration=3157 => 1.67 lh/min < 2.6 => NOT core => lane3 => pos 4 ----
const thales = row(null, 74, 2, 1, 3157, 271, 439, 88, 4, 16200, 1118, 320, 3, 0);
const mins = 3157 / 60, coreThales = 88 / mins;
check('A: Thales lh/min = 88/(3157/60) < 2.6 (NOT core)', coreThales < 2.6, `lh/min=${coreThales.toFixed(3)}`);
const resA = computeAccount([thales], bench);
const p4 = resA.pos[4];
check('A: Thales match (lane3 non-core) -> pos 4 e entra no skill (n_eff>0)', p4 && p4.n > 0 && p4.g > 0, `pos4: g=${p4 && p4.g}, n=${p4 && p4.n}, skill=${p4 && Math.round(p4.skill * 100) / 100}, hybrid=${p4 && Math.round(p4.hybrid * 100) / 100}`);
check('A: NÃO criou linha em pos 3 (non-core em lane3 é 4)', resultHasPos(resA.pos, 3) === false);

function resultHasPos(posMap, p) { return posMap[p] && posMap[p].g > 0; }

// ---- B) lane_role=1 / 2 com core e não-core ----
// lane 1: core (lh alto) -> pos 1; não-core (lh baixo) -> pos 5
const lane1Core = row(null, 1, 2, 1, 40 * 60, 520, 420, 220, 12, 4000, 1800, 0, 1, 0); // 220/40=5.5 >=2.6 core
const lane1NotCore = row(null, 1, 2, 0, 40 * 60, 300, 300, 60, 6, 2000, 500, 0, 1, 0); // 60/40=1.5 <2.6
const resB1 = computeAccount([lane1Core], bench);
check('B: lane_role=1 core (lh/min 5.5) -> pos 1', resultHasPos(resB1.pos, 1), `pos1 g=${resB1.pos[1] && resB1.pos[1].g}`);
const resB2 = computeAccount([lane1NotCore], bench);
check('B: lane_role=1 não-core (lh/min 1.5) -> pos 5', resultHasPos(resB2.pos, 5), `pos5 g=${resB2.pos[5] && resB2.pos[5].g}`);
// lane 2: core -> pos 2; não-core -> pos 4
const lane2Core = row(null, 1, 2, 1, 40 * 60, 520, 420, 220, 12, 4000, 1800, 0, 2, 0);
const lane2NotCore = row(null, 1, 2, 0, 40 * 60, 300, 300, 60, 6, 2000, 500, 0, 2, 0);
check('B: lane_role=2 core -> pos 2', resultHasPos(computeAccount([lane2Core], bench).pos, 2));
check('B: lane_role=2 não-core -> pos 4', resultHasPos(computeAccount([lane2NotCore], bench).pos, 4));

// ---- C) is_roaming=1 -> pos 4 sempre (independente de farm) ----
const roamCore = row(null, 1, 2, 1, 40 * 60, 520, 420, 220, 12, 4000, 1800, 0, 2, 1); // core mesmo, mas roaming
check('C: is_roaming=1 (lane2 core) -> pos 4 (roam ganha)', resultHasPos(computeAccount([roamCore], bench).pos, 4), 'roam derruba a lane');

// ---- D) Buckets ambíguos: sem histórico usa o padrão documentado (J->1, C->1, S->5) ----
// S: lane ausente (null), não-core -> bucket 'S' -> padrão 5
const noLaneNotCore = row(null, 1, 2, 1, 40 * 60, 300, 300, 60, 6, 2000, 500, 0, null, 0); // 1.5 <2.6 => core=false => S
const resDNon = computeAccount([noLaneNotCore], bench);
check('D: lane ausente + não-core -> S -> padrão 5', resultHasPos(resDNon.pos, 5), `pos5 g=${resDNon.pos[5] && resDNon.pos[5].g}`);
// C: lane ausente + core -> bucket 'C' -> padrão 1
const noLaneCore = row(null, 1, 2, 1, 40 * 60, 520, 420, 220, 12, 4000, 1800, 0, null, 0); // 5.5 >=2.6 core => C
check('D: lane ausente + core -> C -> padrão 1', resultHasPos(computeAccount([noLaneCore], bench).pos, 1));
// J: lane_role=4 core -> bucket 'J' -> padrão 1 (carry)
const lane4Core = row(null, 1, 2, 1, 40 * 60, 520, 420, 220, 12, 4000, 1800, 0, 4, 0);
check('D: lane_role=4 core -> J -> padrão 1', resultHasPos(computeAccount([lane4Core], bench).pos, 1));

// ---- E) Resolução pelo histórico conhecido: posições reais de OUTRAS partidas dirão o bucket ----
// Jogador com 3 partidas reais em pos 3 e 1 em pos 1 -> bucket J deve resolver para 3 (offlane).
const histReal3 = [
  row(3, 74, 2, 1, 40 * 60, 520, 500, 200, 12, 5000, 2000, 0, 5, 0),
  row(3, 74, 130, 1, 40 * 60, 520, 500, 200, 12, 5000, 2000, 0, 5, 0),
  row(3, 74, 2, 0, 40 * 60, 520, 500, 200, 12, 5000, 2000, 0, 5, 0),
  row(1, 74, 130, 1, 40 * 60, 520, 500, 200, 12, 5000, 2000, 0, 5, 0),
  row(null, 74, 2, 1, 40 * 60, 520, 500, 220, 12, 5000, 2000, 0, 4, 0) // J (lane4 core): histórico tem mais pos3
];
const resE = computeAccount(histReal3, bench);
// 3 reais em pos3 + 1 real em pos1 + 1 fallback J. Se o fallback resolveu certo (pela mais jogada em
// {1,3} = pos3), pos3.g==4 e pos1.g fica 1. Se ERRADO (pos1), pos3.g==3 e pos1.g==2.
check('E: bucket J resolve pela posição mais jogada -> pos 3 (3x pos3 > 1x pos1)',
  resE.pos[3].g === 4 && resE.pos[1].g === 1,
  `pos3 g=${resE.pos[3] && resE.pos[3].g}, pos1 g=${resE.pos[1] && resE.pos[1].g}`);

// ---- F) pos real NUNCA é sobrescrita/bulida pelo fallback (a lane_role não muda uma pos real) ----
// linha com pos=4 E lane_role=3 (lançaria 4 também, mas o importante: pos real 2 não é mudada pela lane).
const realPos = [
  row(2, 74, 2, 1, 45 * 60, 560, 520, 240, 10, 4600, 2100, 0, 3, 0), // pos real 2, lane_role 3 (core) -> manteria 2
  row(null, 74, 130, 1, 40 * 60, 271, 439, 88, 4, 16200, 1118, 320, 3, 0) // fallback: lane3 não-core -> 4
];
const resF = computeAccount(realPos, bench);
check('F: pos REAL (2) mantida mesmo com lane_role conflitante (core lane3)', resultHasPos(resF.pos, 2) && !resultHasPos(resF.pos, 3), `pos2 g=${resF.pos[2] && resF.pos[2].g}, pos3=${resF.pos[3] && resF.pos[3].g}`);
check('F: fallback ainda ocorre na linha sem pos (lane3 não-core -> 4)', resultHasPos(resF.pos, 4), `pos4 g=${resF.pos[4] && resF.pos[4].g}`);

console.log(`\nLane-role fallback: ${failures === 0 ? 'ALL PASSED' : failures + ' FAILED'}`);
if (failures) process.exit(1);