// Sugestões de heróis (js/core/picks.js) e a pontuação comum com o Assistente de Seleção. `node test/role-picks.mjs`.
import { readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url).pathname;
const read = f => readFileSync(root + f, 'utf8');
let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };

const P = new Function('data', read('js/core/picks.js') + ';return {DRD,drFitCalc,pkComfort,pkCandidates,pkTeam,drMeta,drBalance}')({});
// 40 heróis de exemplo (dados inventados, só para o teste).
const ROLES = [['Carry'], ['Support', 'Disabler'], ['Initiator', 'Durable'], ['Nuker'], ['Pusher', 'Carry']];
const hs = {}, lanes = {};
for (let i = 1; i <= 40; i++) {
  hs[i] = { s: 'h' + i, n: 'H' + i, r: ROLES[i % 5], a: '', t: i % 2 ? 'Melee' : 'Ranged', b: Array(8).fill([1000, 480 + i]), pp: 1000, pw: 480 + i };
  lanes[i] = [40, 30, 30, 0];
}
P.DRD.hs = hs; P.DRD.lanes = lanes; P.drFitCalc();
for (let i = 1; i <= 40; i++) for (const p of [1, 2, 3, 4, 5]) P.DRD.fit[i][p] = 1;

const comfort = P.pkComfort(1, 1, { 1: [30, 20] }, [{ hero: 1, pos: 1, win: 1 }, { hero: 1, pos: 1, win: 1 }, { hero: 1, pos: 1, win: 1 }]);
// valor calculado com a fórmula do drComfort antes da mudança para o core
const old = 3 + Math.max(-4, Math.min(4, (25 / 40 - .5) * 50)) + Math.max(-2, Math.min(2, (5.5 / 8 - .5) * 30));
check('conforto igual ao do Assistente de Seleção', Math.abs(comfort.v - old) < 1e-9 && comfort.gp === 3, String(comfort.v));
check('nunca jogou em posição de core perde 1,5', P.pkComfort(2, 1, {}, null).v - P.pkComfort(2, 4, {}, null).v === -1.5);

// todos gostam dos mesmos heróis, para forçar a disputa
const mine = { 3: [20, 15], 7: [12, 8], 9: [6, 3], 11: [4, 4] };
const lists = [1, 2, 3, 4, 5].map(pos => P.pkCandidates(pos, mine, null, 3));
check('heróis com 5+ jogos vêm antes dos outros', lists[0].slice(0, 3).every(x => x.known) && !lists[0][3].known);
const team = P.pkTeam(lists, null), all = team.flat().map(x => x.h);
check('3 heróis para cada um dos 5', team.length === 5 && team.every(l => l.length === 3));
check('nenhum herói repetido entre os 15', new Set(all).size === 15, String(all));
check('os três conhecidos são usados', [3, 7, 9].every(h => all.includes(h)));
check('4 jogos não conta como conhecido', team.flat().every(x => x.h !== 11 || !x.known));
// herói muito jogado e perdido (1 vitória em 10) não passa na frente de um forte que o jogador nunca jogou
const bad = P.pkCandidates(1, { 1: [10, 1], 3: [10, 5] }, null, 3);
const loser = bad.find(x => x.h === 1), strong = bad.find(x => x.h === 40);
check('5+ jogos com resultado ruim não conta como conhecido', !loser.known && bad.find(x => x.h === 3).known);
check('herói forte nunca jogado fica à frente do perdedor', bad.indexOf(strong) < bad.indexOf(loser));
check('herói perdedor não é sugerido', P.pkTeam([bad], null)[0].every(x => x.h !== 1));
check('com 1 jogador também dá 3', P.pkTeam([lists[2]], null)[0].length === 3);
const rest = P.pkTeam([P.pkCandidates(1, null, null, 0), P.pkCandidates(5, null, null, 0)], null);
check('sem dados do jogador usa o meta', rest.flat().length === 6 && rest.flat().every(x => !x.known));
const plain = P.pkTeam([P.pkCandidates(1, null, null, 0), P.pkCandidates(5, null, null, 0)], null);
const syn = (a, b) => (a === 2 && b === 4) || (a === 4 && b === 2) ? 50 : null;
const withSyn = P.pkTeam([P.pkCandidates(1, null, null, 0).concat(), P.pkCandidates(5, null, null, 0)].map(l => l.filter(x => [2, 4].includes(x.h) || x.h > 34)), syn);
check('sinergia, quando houver, muda o 1º pick', [withSyn[0][0].h, withSyn[1][0].h].sort().join() === '2,4' && plain.length === 2);

// Pontuação do Assistente de Seleção: os valores abaixo saíram do draft.js anterior à mudança para o core.
const draft = read('js/features/draft.js');
const scoring = draft.slice(draft.indexOf('// ---------- pontuação'), draft.indexOf('// Candidatos de uma posição'));
const D = new Function('data', read('js/core/picks.js') + `;const drPl=()=>({id:'a'}),drAccId=()=>7;` + scoring + ';return {DRD,drFitCalc,drScore}')(
  { a: { accId: 7, an: { recs: [1, 0, 1].map(win => ({ hero: 1, pos: 1, win })) } } });
const h2 = {};
for (let i = 1; i <= 20; i++) h2[i] = { s: 'h' + i, n: '', r: [['Carry'], ['Support', 'Disabler'], ['Initiator'], ['Nuker', 'Pusher']][i % 4], a: '', t: i % 2 ? 'Melee' : 'Ranged', b: Array(8).fill([1000, 470 + i * 3]), pp: 1000, pw: 470 + i * 3 };
Object.assign(D.DRD, { hs: h2, lanes: { 1: [50, 10, 5, 0], 2: [5, 5, 60, 3] }, ph: { 7: { st: 'ok', v: { 1: [25, 15], 2: [2, 0] } } }, mu: { 9: { st: 'ok', v: { base: .51, m: { 1: [300, 130], 2: [10, 9] } } } } });
D.drFitCalc();
const got = [[1, 1], [1, 2], [2, 3], [3, 4], [20, 2]].map(([h, p]) => D.drScore(h, p, { enemies: [9], allies: [2, 3, 5], b: 3 }).total);
const want = [3.717766962351577, 1.8427669623515772, -8.16523030088766, -2.8749999999999982, -2.124999999999995];
check('pontuação do Assistente de Seleção sem mudança', got.every((v, i) => Math.abs(v - want[i]) < 1e-9), got.map(v => v.toFixed(3)).join(' '));

console.log(`\nRole picks: ${fails === 0 ? 'ALL PASSED' : fails + ' FAILED'}`);
if (fails) process.exit(1);
