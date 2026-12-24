// Lista de partidas compartilhada (js/core/match-list.js) e memória de 6 h da Análise de Partidas.
// Carrega os scripts reais do app num contexto isolado, com OpenDota e Worker falsos (nada sai pela rede).
// `BASE=<commit anterior> node test/match-list.mjs` compara também a saída de cada tela com a daquele commit.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';

const root = new URL('..', import.meta.url).pathname;
let fails = 0;
const check = (name, ok, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !extra ? '' : ' — ' + extra}`); };
const eq = (name, a, b) => check(name, JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)?.slice(0, 300)} != ${JSON.stringify(b)?.slice(0, 300)}`);

const ACCS = Array.from({ length: 13 }, (_, i) => 1000 + i);
const NOW = Date.now();
// Histórico falso, do mais novo para o mais antigo. 1000–1009: ativos; 1010: poucas partidas, todas vitórias
// (a sequência continua em partidas antigas); 1011: nada recente; 1012: sem estatísticas (usa recentMatches).
function history(acc) {
  const i = acc - 1000, rows = [];
  const ages = i === 10 ? [2, 5, 200, 210, 400] : i === 11 ? [300, 310, 320] : Array.from({ length: 160 }, (_, k) => 1 + k * (0.8 + i / 10));
  ages.forEach((age, k) => {
    const win = i >= 10 ? true : (k + i) % 3 !== 0;
    const bare = i === 12;
    rows.push({
      match_id: 9e9 - Math.round(age * 1000) - i, start_time: Math.floor(NOW / 1000 - age * 86400), hero_id: 1 + (k % 20),
      player_slot: k % 5, radiant_win: win, duration: 2000 + k, lane_role: 1 + (k % 4), is_roaming: false,
      gold_per_min: bare ? null : 400 + k, last_hits: bare ? null : 100 + k, kills: k % 11, deaths: k % 7, assists: k % 13,
      xp_per_min: 500, lobby_type: k % 4 === 3 ? 0 : 7, hero_damage: 9000, tower_damage: 800, hero_healing: 100,
      average_rank: 50, heroes: { [k % 5]: { account_id: acc, hero_id: 1 + (k % 20) }, 130: { account_id: 555555, hero_id: 30 } },
    });
  });
  return rows;
}

// Um "navegador": localStorage, fetch falso e um DOM que aceita qualquer coisa.
function browser({ ref, store = new Map(), settings = {}, fail = {} } = {}) {
  const calls = [], posts = [];
  const anything = () => {
    const bag = {};
    const f = function () {};
    return new Proxy(f, {
      get: (_, k) => k in bag ? bag[k] : k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined
        : k === 'length' ? 0 : (bag[k] = anything()),
      set: (_, k, v) => { bag[k] = v; return true; },
      apply: () => anything(), construct: () => anything(),
    });
  };
  const els = {};
  const document = anything();
  document.getElementById = id => (els[id] ||= anything());
  const res = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => JSON.parse(JSON.stringify(body)) });
  const fetch = async (url, opt) => {
    const u = new URL(url);
    if (u.host === 'api.opendota.com') {
      const path = u.pathname.replace('/api', ''), q = u.searchParams;
      calls.push(path + u.search);
      await new Promise(r => setTimeout(r, 1));
      if (fail.status && fail.match.test(path)) { if (fail.status === 'net') throw new TypeError('rede'); return res({}, fail.status); }
      let m;
      if ((m = path.match(/^\/players\/(\d+)\/matches$/))) {
        let rows = history(+m[1]);
        if (q.get('date')) rows = rows.filter(r => r.start_time >= Date.now() / 1000 - q.get('date') * 86400);
        if (q.get('lobby_type')) rows = rows.filter(r => r.lobby_type === +q.get('lobby_type'));
        if (q.get('limit')) rows = rows.slice(0, +q.get('limit'));
        const project = q.getAll('project');
        return res(rows.map(r => Object.fromEntries(['match_id', ...project].map(k => [k, r[k]]))));
      }
      if ((m = path.match(/^\/players\/(\d+)\/recentMatches$/))) return res(history(+m[1]).slice(0, 20).map(r => ({ ...r, gold_per_min: 300, heroes: undefined })));
      if ((m = path.match(/^\/players\/(\d+)$/))) return res({ profile: { personaname: 'p' + m[1] }, rank_tier: 55 });
      if ((m = path.match(/^\/matches\/(\d+)$/))) return res({ match_id: +m[1], start_time: Math.floor(NOW / 1000) - 3600, radiant_win: true, od_data: { has_parsed: !!fail.parsed }, players: [{ account_id: 1000, player_slot: 0, hero_id: 1 }] });
      return res([]);
    }
    const path = u.pathname;
    if (opt?.method === 'POST') {
      posts.push([path, JSON.parse(opt.body)]);
      if (fail.save && path === '/matches') return res({ error: 'D1' }, 500);
      return res({ saved: 1, asked: 1 });
    }
    if (path === '/matches') return res({ matches: fail.d1 || [], has_more: false });
    return res({});
  };
  const localStorage = {
    getItem: k => store.get(k) ?? null, setItem: (k, v) => { if (fail.quota && k.includes(':ml1:')) throw new Error('quota'); store.set(k, String(v)); },
    removeItem: k => store.delete(k),
  };
  Object.defineProperty(localStorage, 'length', { get: () => store.size });
  const clock = { skew: 0 };
  class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [Date.now() + clock.skew])); } static now() { return Date.now() + clock.skew; } }
  const ctx = vm.createContext({
    console: { log() {}, warn() {}, error: console.error }, document, localStorage, fetch, Date: FakeDate, URL, URLSearchParams,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, performance, navigator: anything(), location: anything(), history: anything(),
    matchMedia: () => anything(), requestAnimationFrame() {}, addEventListener() {}, innerHeight: 800, Image: anything(), IntersectionObserver: anything(), ResizeObserver: anything(), MutationObserver: anything(),
    getComputedStyle: () => anything(), scrollTo() {},
  });
  ctx.window = ctx;
  const read = f => ref ? execFileSync('git', ['show', `${ref}:${f}`], { cwd: root, encoding: 'utf8' }) : readFileSync(root + f, 'utf8');
  const files = ['js/core/i18n.js', 'js/core/config.js', 'js/core/dom.js', 'js/core/heroes-data.js', 'js/core/model.js', ...(ref ? [] : ['js/core/match-list.js']),
    'js/core/app.js', 'js/core/router.js', 'js/core/picks.js', 'js/features/roles.js', 'js/features/role-picks.js', 'js/features/players.js', 'js/features/match-review.js'];
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  const run = code => vm.runInContext(code, ctx);
  ctx.__players = ACCS.map(id => ({ id: 'p' + id, name: 'J' + id, prefs: [1, 2, 3, 4, 5], vetos: [], accounts: [{ url: 'u' + id, accountId: id, persona: 'p', nameAt: Date.now() }] }));
  ctx.__settings = settings;
  run('state.players=__players; Object.assign(state.settings,__settings); state.sel={}; state.acc={}; renderRoster=()=>{}; renderReview=()=>{}');
  calls.length = 0;
  return { ctx, run, calls, posts, store, clock, fail, els };
}

const account = async (b, id, force = true) => { const o = await b.run(`fetchAccount(state.players.find(p=>p.accounts[0].accountId===${id}).accounts[0],${force})`); return JSON.parse(JSON.stringify({ source: o.source, rank: o.rank_tier, matches: o.matches })); };
const streaks = async b => { await b.run('loadStreaks()'); return Object.fromEntries(Object.entries(JSON.parse(b.run('JSON.stringify(STREAK)'))).sort().map(([k, v]) => [k, [v.n, v.l, v.more, v.last]])); };
const review = async b => { b.posts.length = 0; await b.run('refreshReviews()'); return { posts: JSON.parse(JSON.stringify(b.posts)), local: JSON.parse(b.run('JSON.stringify(rv.local)')), msg: b.run('rv.msg') }; };
const sync = async b => { b.posts.length = 0; await b.run('syncMatches()'); return JSON.parse(JSON.stringify(b.posts)); };
const lists = (b, id) => b.calls.filter(c => c.startsWith(`/players/${id ?? ''}`) && c.includes('/matches?'));

// ---------- mesma saída que o pedido direto de cada tela ----------
const direct = (b, id, q) => b.run(`api('/players/${id}/matches',${JSON.stringify(q)})`);
for (const settings of [{}, { ranked: false }, { days: 30, limit: 20 }, { days: 365, limit: 500 }, { days: 0 }, { limit: 0 }]) {
  const b = browser({ settings }), tag = JSON.stringify(settings);
  const st = b.run('state.settings');
  await streaks(b); // enche a lista guardada, como na abertura do app
  for (const id of [1000, 1003, 1010, 1011]) {
    const got = await account(b, id);
    b.store.forEach((v, k) => { if (k.includes(':v3:')) b.store.delete(k); });
    const cached = await account(b, id, false); // agora a partir da lista guardada
    const q = { project: b.run('FIELDS') }; if (st.days) q.date = st.days; if (st.limit) q.limit = st.limit; if (st.ranked) q.lobby_type = 7;
    const want = JSON.parse(JSON.stringify((await direct(b, id, q)).map(m => q.project.map(f => m[f] ?? null))));
    eq(`cálculo ${id} ${tag}`, got.matches, want);
    eq(`cálculo ${id} ${tag}, lista guardada`, cached.matches, want);
  }
  const s = JSON.parse(b.run('JSON.stringify(STREAK)'));
  for (const id of ACCS) {
    const q = { limit: 20, project: ['start_time', 'radiant_win', 'player_slot'] }; if (st.ranked) q.lobby_type = 7;
    const rows = await direct(b, id, q), won = m => (m.player_slot < 128) === m.radiant_win;
    let n = 0; for (const m of rows) { if (won(m) !== won(rows[0])) break; n++; }
    const e = s[`${id}:${st.ranked ? 'r' : 'a'}`], w = rows.length && won(rows[0]);
    eq(`sequência ${id} ${tag}`, [e.n, e.l, e.more, e.last], [w ? n : 0, rows.length && !w ? n : 0, n >= 20, rows[0]?.start_time || null]);
  }
}

// ---------- fonte recentMatches ----------
{ const b = browser(); const o = await account(b, 1012); check('sem estatísticas: continua usando recentMatches', o.source === 'recent' && b.calls.some(c => c.includes('recentMatches'))); }

// ---------- reuso, validade, pedidos simultâneos, botão ----------
{
  const b = browser();
  await streaks(b);
  check('selos: 1 pedido por conta, mais o direto só para quem precisa (2 contas)', lists(b).length === ACCS.length + 2, lists(b).length);
  check('selos não pedem heroes', !b.calls.some(c => c.includes('project=heroes')));
  b.calls.length = 0; await account(b, 1000, false);
  check('cálculo reaproveita a lista dos selos', lists(b, 1000).length === 0);
  b.store.forEach((v, k) => { if (k.includes(':v3:')) b.store.delete(k); });
  b.clock.skew = 16 * 60e3; b.calls.length = 0; await account(b, 1000, false);
  check('depois de 15 min busca de novo', lists(b, 1000).length === 1);
  b.calls.length = 0; await account(b, 1000, true);
  check('Atualizar dados ignora a lista guardada', lists(b, 1000).length === 1);
  b.calls.length = 0; await b.run('Promise.all([matchList(1001),matchList(1001),matchList(1001,{force:true})])');
  check('pedidos ao mesmo tempo dividem uma chamada', b.calls.length === 1, b.calls.length);
  b.calls.length = 0; await b.run('Promise.all([matchList(1002),matchList(1002,{heroes:true,force:true}),matchList(1002,{heroes:true})])');
  check('quem precisa de heroes não recebe um pedido sem eles', b.calls.length === 2 && b.calls[1].includes('project=heroes'), b.calls.join(' | '));
  b.calls.length = 0; const rows = (await b.run('matchList(1002,{heroes:true})')).rows;
  check('heroes nunca vem do guardado', b.calls.length === 1 && !!rows[0].heroes);
  check('nada de estranhos nem heroes no navegador', ![...b.store].some(([k, v]) => k.includes(':ml1:') && (v.includes('555555') || v.includes('heroes'))));
  const size = [...b.store].filter(([k]) => k.includes(':ml1:')).map(([, v]) => v.length);
  check('guarda no máximo o limite de partidas (100) por conta', Math.max(...size) < 15000, Math.max(...size));
  b.run('state.settings.limit=30'); await b.run('matchList(1000,{force:true})'); b.calls.length = 0;
  await b.run('matchList(1000,{days:90,need:30})'); check('lista cortada serve para quem precisa de menos', b.calls.length === 0);
  b.run('state.settings.limit=200'); await b.run('matchList(1000,{days:90,need:200})');
  check('limite maior que o guardado: busca de novo', b.calls.length === 1);
}
{ const b = browser({ fail: { quota: true } }); await b.run('matchList(1000)'); b.calls.length = 0; await b.run('matchList(1000)');
  check('sem espaço: não guarda e pede direto na próxima vez', b.calls.length === 1); }
for (const status of [429, 500, 'net']) {
  const b = browser({ fail: { status, match: /matches$/ } });
  const errs = await b.run('Promise.all([matchList(1000).catch(e=>e),matchList(1000).catch(e=>e)])');
  check(`erro ${status}: chega a todos e não é guardado`, errs.every(e => e && (status !== 429 || e.rate)) && b.calls.length === 1 && ![...b.store.keys()].some(k => k.includes(':ml1:')));
  b.fail.status = null; b.calls.length = 0; await b.run('matchList(1000)');
  check(`erro ${status}: a próxima tentativa chama de novo`, b.calls.length === 1);
}

// ---------- 2a: detalhe da partida lembrado por 6 h ----------
const d1 = Array.from({ length: 3 }, (_, i) => ({ match_id: 7000 + i, start_time: Math.floor(NOW / 1000) - 3600, radiant_win: 1, has_parsed: 0, players: [{ account_id: 1000, player_slot: 0, hero_id: 1 }] }));
const details = b => b.calls.filter(c => /^\/matches\/\d/.test(c)).length;
const press = async b => { b.calls.length = 0; await b.run('refreshReviews()'); return details(b); };
{
  const store = new Map();
  check('1º Atualizar consulta as não analisadas', await press(browser({ store, fail: { d1 } })) === 3);
  const b = browser({ store, fail: { d1 } });
  check('depois de recarregar não consulta de novo', await press(b) === 0);
  b.clock.skew = 6 * 3600e3 + 1000;
  check('depois de 6 h consulta de novo', await press(b) === 3);
  b.run('save(RV_TRIED_KEY,{...rvTried(),1:0})'); b.run('rvForget([])');
  check('entradas vencidas são apagadas', !('1' in JSON.parse(store.get('dota-roles-enrich'))));
  await b.run('parseRecentReview()');
  check('Analisar libera as partidas pedidas', await press(b) === 3);
}
for (const [name, fail, again] of [['429', { status: 429, match: /^\/matches\// }, 1], ['erro de rede', { status: 'net', match: /^\/matches\// }, 3],
  ['analisada mas não salva', { parsed: true, save: true }, 3], ['analisada e salva', { parsed: true }, 0], ['não analisada e não salva', { save: true }, 0]]) {
  const store = new Map(); await press(browser({ store, fail: { d1, ...fail } }));
  const n = await press(browser({ store, fail: { d1, ...fail } }));
  check(`${name}: ${again ? 'tenta de novo' : 'marca'}`, n === again, `${n} consultas`);
}

// ---------- comparação com um commit anterior (opcional) ----------
if (process.env.BASE) {
  const ref = process.env.BASE;
  const known = history(1000).slice(0, 4).map((m, i) => ({ match_id: m.match_id, start_time: m.start_time, radiant_win: 1, has_parsed: i % 2, players: [{ account_id: 1000, player_slot: m.player_slot, hero_id: m.hero_id }] }));
  const strip = o => JSON.parse(JSON.stringify(o));
  for (const settings of [{}, { ranked: false }, { days: 14, limit: 20 }, { days: 365 }]) {
    const tag = JSON.stringify(settings), a = browser({ ref, settings, fail: { d1: known } }), b = browser({ settings, fail: { d1: known } });
    eq(`vs ${ref}: selos ${tag}`, await streaks(b), await streaks(a));
    for (const id of ACCS) eq(`vs ${ref}: cálculo ${id} ${tag}`, await account(b, id), await account(a, id));
    eq(`vs ${ref}: Análise de Partidas ${tag}`, strip(await review(b)), strip(await review(a)));
    eq(`vs ${ref}: atualização de partidas ${tag}`, await sync(b), await sync(a));
  }
  // chamadas ao OpenDota numa visita (13 contas, 5 no cálculo), contadas com o OpenDota falso
  const visit = async opts => {
    const b = browser({ ...opts, fail: { d1 } }), out = [];
    const step = async (name, fn) => { const n = b.calls.length; await fn(); out.push([name, b.calls.length - n]); };
    const five = async force => { for (const id of ACCS.slice(0, 5)) await account(b, id, force); };
    await step('abrir o app (selos)', () => streaks(b));
    await step('calcular 5', () => five(false));
    await step('Análise: Atualizar', () => review(b));
    await step('recarregar e Atualizar', async () => { const c = browser({ ...opts, store: b.store, fail: { d1 } }); await c.run('refreshReviews()'); b.calls.push(...c.calls); });
    await step('Atualizar dados (5)', () => five(true));
    return out;
  };
  const before = await visit({ ref }), after = await visit({});
  console.log('chamadas (antes → depois):', before.map(([n, v], i) => `${n}: ${v} → ${after[i][1]}`).join(' · '));
}

console.log(`\nMatch list: ${fails === 0 ? 'ALL PASSED' : fails + ' FAILED'}`);
process.exit(fails ? 1 : 0);
