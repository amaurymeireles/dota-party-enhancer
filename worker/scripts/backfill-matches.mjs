// worker/scripts/backfill-matches.mjs
// Backfill de partidas de 60 dias: OpenDota -> POST /matches (Worker).
//
// Uso:
//   node worker/scripts/backfill-matches.mjs               # 60 dias (padrão)
//   node worker/scripts/backfill-matches.mjs --days 30     # janela customizada
//   node worker/scripts/backfill-matches.mjs --dry-run     # só mostra o plano, não envia
//   node worker/scripts/backfill-matches.mjs --max 200     # teto de partidas detalhadas por execução
//   node worker/scripts/backfill-matches.mjs --no-strangers  --max 600   # PR 4c: preenchimento dos
//                                                          # portraits de estranho das partidas já
//                                                          # guardadas (sem chamada nova de lista).
//
// Custo OpenDota: 1 chamada /players/{acc}/matches por conta + 1 chamada /matches/{id}
// por partida nova. Respeita 60/min (pausa entre chamadas) e usa margem do teto diário.
// É resumível: partidas já guardadas (GET /matches) são puladas.

const WORKER = process.env.WORKER_URL || 'https://steam-proxy.amaurymeireles.workers.dev';
const OPENDOTA = 'https://api.opendota.com/api';
const UA = 'dota-tools-backfill';
const THROTTLE_MS = 1100;   // ~54 chamadas/min, abaixo do limite de 60/min
const BATCH = 100;          // teto do POST /matches
const RANKED_LOBBY = 7;     // lobby_type ranqueado

const args = new Set(process.argv.slice(2));
const argVal = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const DAYS = parseInt(argVal('--days', '60'), 10);
const MAX_MATCHES = parseInt(argVal('--max', '2000'), 10);
const DRY = args.has('--dry-run');
const LIMIT_PER_ACCOUNT = parseInt(argVal('--per-account', '300'), 10);

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url, tries = 3) {
  for (let t = 0; t < tries; t++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) {
        const wait = parseInt(res.headers.get('retry-after') || '5', 10) * 1000;
        console.warn(`  429 em ${url} — aguardando ${wait / 1000}s`);
        await sleep(wait);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (t === tries - 1) throw e;
      await sleep(1500 * (t + 1));
    }
  }
}

function steamUrlToId64(url) {
  const last = url.replace(/\/+$/, '').split('/').pop();
  if (/^\d{17}$/.test(last)) return last;
  return null; // vanity — precisa de resolução pela Steam
}

async function resolveAccountId(steamId64) {
  return Number(BigInt(steamId64) - 76561197960265728n);
}

// Reshape de um match do OpenDota (detalhe completo) para o payload do POST /matches.
// Só inclui jogadores do grupo (filtrados por account_id em `groupAccounts`).
function reshape(match, groupAccounts) {
  const players = (match.players || [])
    .filter(p => groupAccounts.has(p.account_id))
    .map(p => ({
      account_id: p.account_id,
      player_slot: p.player_slot,
      hero_id: p.hero_id,
      lane_role: p.lane_role ?? null,
      is_roaming: p.is_roaming ?? null,
      pos: null,
      kills: p.kills ?? null,
      deaths: p.deaths ?? null,
      assists: p.assists ?? null,
      gold_per_min: p.gold_per_min ?? null,
      xp_per_min: p.xp_per_min ?? null,
      last_hits: p.last_hits ?? null,
      denies: p.denies ?? null,
      hero_damage: p.hero_damage ?? null,
      tower_damage: p.tower_damage ?? null,
      hero_healing: p.hero_healing ?? null,
      net_worth: p.net_worth ?? null,
      obs_placed: p.obs_placed ?? null,
      sen_placed: p.sen_placed ?? null,
      camps_stacked: p.camps_stacked ?? null,
      stuns: p.stuns ?? null,
      teamfight_participation: p.teamfight_participation ?? null
    }));
  if (!players.length) return null;
  // PR 4c — estranhos (não-grupo): portrait do herói no card, sem identidade. Só match_id + slot +
  // hero_id + lado (player_slot<128 => Radiante). NUNCA o account_id do estranho.
  const strangers = [];
  for (const p of match.players || []) {
    if (groupAccounts.has(p.account_id)) continue;
    if (!Number.isInteger(p.player_slot) || p.player_slot < 0 || p.player_slot > 255) continue;
    const h = Number.isInteger(p.hero_id) && p.hero_id > 0 ? p.hero_id : null;
    if (!h) continue;
    strangers.push({ match_id: match.match_id, player_slot: p.player_slot, hero_id: h, side: p.player_slot < 128 ? 1 : 0 });
  }
  return {
    match_id: match.match_id,
    start_time: match.start_time,
    duration: match.duration ?? null,
    radiant_win: match.radiant_win ? 1 : 0,
    lobby_type: match.lobby_type ?? null,
    average_rank: match.average_rank ?? null,
    radiant_score: match.radiant_score ?? null,
    dire_score: match.dire_score ?? null,
    has_parsed: match.version ? 1 : 0,
    patch: match.patch ?? null,
    players,
    strangers
  };
}

async function main() {
  console.log(`Backfill: ${DAYS} dias, teto ${MAX_MATCHES} partidas, worker ${WORKER}${DRY ? ' [DRY-RUN]' : ''}`);
  const cutoff = Math.floor(Date.now() / 1000) - DAYS * 86400;

  // 1. Jogadores do grupo -> account_ids
  const roster = await getJson(`${WORKER}/players?since=0`);
  const vanity = [];
  const steamIds = [];
  for (const row of roster.rows || []) {
    for (const acc of row.accounts || []) {
      const id64 = steamUrlToId64(acc.url);
      if (id64) steamIds.push(id64);
      else vanity.push(acc.url);
    }
  }
  for (const url of vanity) {
    const vanityName = url.replace(/^.*steamcommunity\.com\/(?:id\/)?/, '').replace(/\/+$/, '');
    let id64 = null;
    for (const path of [`id/${vanityName}`, `profiles/${vanityName}`]) {
      const profile = await getJson(`${WORKER}/?path=${encodeURIComponent(path)}`).catch(() => null);
      if (profile && profile.steamid) { id64 = profile.steamid; break; }
      await sleep(300);
    }
    if (id64) steamIds.push(id64);
    else console.warn(`  vanity não resolvido: ${vanityName}`);
  }
  const groupAccounts = new Set();
  for (const id64 of steamIds) groupAccounts.add(await resolveAccountId(id64));
  console.log(`Grupo: ${groupAccounts.size} contas Steam: ${[...groupAccounts].join(', ')}`);

  // 2. Partidas já guardadas (para pular)
  const stored = new Set();
  for (const acc of groupAccounts) {
    const got = await getJson(`${WORKER}/matches?days=365&account_id=${acc}`).catch(() => ({ matches: [] }));
    for (const m of got.matches || []) stored.add(m.match_id);
    await sleep(200);
  }
  console.log(`Já guardadas: ${stored.size} partidas`);

  // PR 4c — passe incremental de estranhos (--no-strangers): preenche portraits de estranho nas
  // partidas JÁ guardadas no D1 (sem chamada nova de lista). Para cada partida sem linha em
  // match_strangers, re-detala /matches/{id} (1 chamada), reshape() agora inclui strangers e o
  // POST /matches grava. Resumível: partidas com strangers preenchidos não são candidatas.
  // Custo OpenDota: 1 /matches/{id} por partida sem estranho (~560), throttle 1,1s (~54/min).
  if (args.has('--no-strangers')) {
    console.log(`Passe incremental de estranhos (--no-strangers), teto ${MAX_MATCHES} partidas...`);
    const all = await getJson(`${WORKER}/matches?days=365`).catch(() => ({ matches: [] }));
    const missing = (Array.isArray(all.matches) ? all.matches : [])
      .filter(m => !(Array.isArray(m.strangers) && m.strangers.length));
    const todo = missing.slice(0, MAX_MATCHES);
    console.log(`Sem estranhos no D1: ${missing.length} partidas (a detalhar: ${todo.length})`);
    if (DRY) {
      console.log('DRY-RUN: nenhum POST enviado.');
      return;
    }
    let done = 0, matched = 0, strangerRows = 0, batch = [];
    const flush = async () => {
      if (!batch.length) return;
      const res = await fetch(`${WORKER}/matches`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matches: batch })
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`POST /matches falhou: HTTP ${res.status} ${JSON.stringify(body)}`);
      strangerRows += body.strangers || 0;
      console.log(`  lote: +${body.saved || 0} partidas, +${body.strangers || 0} estranhos (total ${strangerRows})`);
      batch = [];
    };
    for (let i = 0; i < todo.length; i++) {
      const id = todo[i].match_id;
      const detail = await getJson(`${OPENDOTA}/matches/${id}`).catch(() => null);
      if (detail) {
        const shaped = reshape(detail, groupAccounts);
        if (shaped) { batch.push(shaped); matched++; }
      }
      if (batch.length >= BATCH) await flush();
      done++;
      if (done % 25 === 0) console.log(`  ${done}/${todo.length} detalhadas`);
      await sleep(THROTTLE_MS);
    }
    await flush();
    console.log(`\n[--no-strangers] Concluído: ${matched} partidas detalhadas, ${strangerRows} linhas de estranho enviadas.`);
    return;
  }

  // 3. Listar partidas recentes por conta e filtrar a janela ranqueada
  const wanted = new Map();
  for (const acc of groupAccounts) {
    const list = await getJson(`${OPENDOTA}/players/${acc}/matches?limit=${LIMIT_PER_ACCOUNT}`).catch(() => []);
    let n = 0;
    for (const m of Array.isArray(list) ? list : []) {
      if (m.start_time < cutoff) continue;
      if (m.lobby_type !== RANKED_LOBBY) continue;
      wanted.set(m.match_id, m.start_time);
      n++;
    }
    console.log(`  conta ${acc}: ${n} partidas ranqueadas na janela`);
    await sleep(THROTTLE_MS);
  }
  const todo = [...wanted.keys()].filter(id => !stored.has(id)).slice(0, MAX_MATCHES);
  console.log(`A detalhar: ${todo.length} partidas novas (${wanted.size} na janela, ${stored.size} já guardadas)`);

  if (DRY) {
    console.log('DRY-RUN: nenhum POST enviado.');
    return;
  }

  // 4. Detalhar + enviar em lotes
  let sentMatches = 0, sentPlayers = 0, sentStrangers = 0, batch = [];
  const flush = async () => {
    if (!batch.length) return;
    const res = await fetch(`${WORKER}/matches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matches: batch })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`POST /matches falhou: HTTP ${res.status} ${JSON.stringify(body)}`);
    sentMatches += body.saved || 0;
    sentPlayers += body.players || 0;
    sentStrangers += body.strangers || 0;
    console.log(`  lote enviado: +${body.saved} partidas (total ${sentMatches})`);
    batch = [];
  };

  for (let i = 0; i < todo.length; i++) {
    const detail = await getJson(`${OPENDOTA}/matches/${todo[i]}`).catch(e => {
      console.warn(`  partida ${todo[i]} falhou: ${e.message}`);
      return null;
    });
    if (detail) {
      const shaped = reshape(detail, groupAccounts);
      if (shaped) batch.push(shaped);
    }
    if (batch.length >= BATCH) await flush();
    if ((i + 1) % 25 === 0) console.log(`  ${i + 1}/${todo.length} detalhadas`);
    await sleep(THROTTLE_MS);
  }
  await flush();

  console.log(`\nConcluído: ${sentMatches} partidas e ${sentPlayers} linhas de jogador + ${sentStrangers} linhas de estranho enviadas.`);
}

main().catch(e => { console.error('Falhou:', e); process.exit(1); });
