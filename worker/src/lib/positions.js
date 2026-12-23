// lib/positions.js — posição estimada (pos_est) para os cards de partida, por rota e farm.
// Usa o mesmo fallback das notas (resolveCollisions): posição real nunca muda; aqui, além disso, ninguém
// repete posição no mesmo time: quem sobra vai para uma vaga livre (cores 1-3 ou suportes 4-5 primeiro).
// Sem GPM nem last hits não há estimativa. Nada disso é gravado no banco nem entra nas notas.
import { resolveCollisions } from '../routes/ratings.js';

export function estimatePositions(matches, history = []) {
  const rows = [];
  let anonymous = 0;
  for (const m of matches) {
    const slots = new Set(m.players.map(p => p.player_slot));
    for (const p of [...m.players, ...(m.strangers || []).filter(s => !slots.has(s.player_slot))]) {
      rows.push({
        ref: p, match_id: m.match_id, account_id: p.account_id ?? --anonymous, player_slot: p.player_slot, pos: p.pos,
        lane_role: p.lane_role, is_roaming: p.is_roaming, gpm: p.gold_per_min, last_hits: p.last_hits, duration: m.duration
      });
    }
  }
  resolveCollisions(rows.concat(history.map(h => ({ account_id: h.account_id, pos: h.pos, match_id: null }))));

  const teams = new Map();
  for (const r of rows) {
    const key = `${r.match_id}:${r.player_slot < 128 ? 'r' : 'd'}`;
    if (!teams.has(key)) teams.set(key, []);
    teams.get(key).push(r);
  }
  for (const team of teams.values()) {
    const taken = new Set(team.filter(r => r.pos != null).map(r => r.pos));
    const left = [];
    for (const r of team.filter(r => r.guess != null).sort((a, b) => (b.gpm || 0) - (a.gpm || 0))) {
      if (taken.has(r.guess)) left.push(r);
      else { taken.add(r.guess); r.ref.pos_est = r.guess; }
    }
    for (const r of left) {
      const free = (r.guess <= 3 ? [1, 2, 3, 4, 5] : [4, 5, 3, 2, 1]).find(pos => !taken.has(pos));
      if (free) { taken.add(free); r.ref.pos_est = free; }
    }
  }
  return matches;
}
