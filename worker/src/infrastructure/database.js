let tableReady = false;

export function createUsageCounter() {
  return { req: 1, steam: 0, d1r: 0, d1w: 0, stratz: 0, d2ai: 0, d2rv: 0, d2lim: 0 };
}

export async function executeQuery(env, usage, sql, ...binds) {
  const result = await env.DB.prepare(sql).bind(...binds).all();
  usage.d1r += result.meta?.rows_read || 0;
  usage.d1w += result.meta?.rows_written || 0;
  return result.results || [];
}

// O D1 aceita no máximo 100 parâmetros por consulta. Consultas `IN (...)` com lista de ids são feitas em
// grupos desse tamanho; `sql` recebe os `?` do grupo e devolve a consulta.
export const D1_MAX_PARAMS = 100;

export async function queryByIds(env, usage, sql, ids) {
  const rows = [];
  for (let i = 0; i < ids.length; i += D1_MAX_PARAMS) {
    const group = ids.slice(i, i + D1_MAX_PARAMS);
    rows.push(...await executeQuery(env, usage, sql(group.map(() => '?').join(',')), ...group));
  }
  return rows;
}

// Grava tudo ou nada: o D1 executa o batch como uma única transação. `statements` = [[sql, ...binds], ...].
export async function executeBatch(env, usage, statements) {
  const results = await env.DB.batch(statements.map(([sql, ...binds]) => env.DB.prepare(sql).bind(...binds)));
  for (const result of results) {
    usage.d1r += result.meta?.rows_read || 0;
    usage.d1w += result.meta?.rows_written || 0;
  }
}

function getCurrentDateString() {
  return new Date().toISOString().slice(0, 10);
}

// Guarda cada ALTER ADD COLUMN atrás de um PRAGMA table_info: só altera quando a coluna ainda não existe.
// Assim um erro real (banco travado, tipo conflitante, NOT NULL sem DEFAULT em tabela populada) não é
// engolido em silêncio deixando a coluna faltando — o ALTER só roda de verdade quando há o que adicionar.
// `table`/`column` são constantes internas do código, não entrada do usuário.
async function ensureColumn(env, usage, table, column, ddl) {
  const cols = await executeQuery(env, usage, `PRAGMA table_info(${table})`);
  if (!cols.some(c => c.name === column)) {
    await executeQuery(env, usage, `ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

export async function initializeTables(env, usage) {
  if (tableReady) return;
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0)');
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, req INTEGER NOT NULL DEFAULT 0, steam INTEGER NOT NULL DEFAULT 0, d1r INTEGER NOT NULL DEFAULT 0, d1w INTEGER NOT NULL DEFAULT 0, stratz INTEGER NOT NULL DEFAULT 0)');
  await ensureColumn(env, usage, 'usage', 'stratz', 'stratz INTEGER NOT NULL DEFAULT 0');
  for (const column of ['d2ai', 'd2rv', 'd2lim']) {
    await ensureColumn(env, usage, 'usage', column, `${column} INTEGER NOT NULL DEFAULT 0`);
  }
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS bench (hero INTEGER PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)');
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, data TEXT NOT NULL)');
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS review_matches (id INTEGER PRIMARY KEY, start INTEGER NOT NULL, rw INTEGER NOT NULL, avg INTEGER)');
  await ensureColumn(env, usage, 'review_matches', 'has_parsed', 'has_parsed INTEGER NOT NULL DEFAULT 0');
  // Controle dos pedidos de análise ao OpenDota: quando foi o último e quantas tentativas já gastou.
  await ensureColumn(env, usage, 'review_matches', 'parse_asked', 'parse_asked INTEGER');
  await ensureColumn(env, usage, 'review_matches', 'parse_tries', 'parse_tries INTEGER NOT NULL DEFAULT 0');
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS review_players (match_id INTEGER NOT NULL, account_id INTEGER NOT NULL, radiant INTEGER NOT NULL, PRIMARY KEY (match_id, account_id))');
  await ensureColumn(env, usage, 'review_players', 'hero', 'hero INTEGER');
  await ensureColumn(env, usage, 'review_players', 'pos', 'pos INTEGER');
  await executeQuery(env, usage, 'CREATE INDEX IF NOT EXISTS review_matches_start ON review_matches (start)');
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS review_reports (match_id INTEGER NOT NULL, hero TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (match_id, hero))');
  // Fix 2: coluna nova hero_id (INTEGER) para unificar o tipo com review_players.hero e permitir join.
  // O slug TEXT continua como PRIMARY KEY na fase de saída; o hero_id é gravado em dual-write pelo dota2ai.js.
  await ensureColumn(env, usage, 'review_reports', 'hero_id', 'hero_id INTEGER');
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS plans (key TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)');
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS duo_days (day TEXT PRIMARY KEY, n INTEGER NOT NULL, data TEXT NOT NULL)');
  await executeQuery(env, usage, 'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
  // PR 1 — armazenamento persistente de partidas (roteiro 5 PRs).
  await executeQuery(env, usage,
    'CREATE TABLE IF NOT EXISTS matches (' +
    'match_id INTEGER PRIMARY KEY, start_time INTEGER NOT NULL, duration INTEGER, radiant_win INTEGER NOT NULL, ' +
    'lobby_type INTEGER, average_rank INTEGER, radiant_score INTEGER, dire_score INTEGER, ' +
    'has_parsed INTEGER NOT NULL DEFAULT 0, patch INTEGER, updated_at INTEGER NOT NULL)');
  await executeQuery(env, usage, 'CREATE INDEX IF NOT EXISTS matches_start_time ON matches (start_time)');
  await executeQuery(env, usage,
    'CREATE TABLE IF NOT EXISTS match_player_stats (' +
    'match_id INTEGER NOT NULL, account_id INTEGER NOT NULL, player_slot INTEGER NOT NULL, hero_id INTEGER NOT NULL, ' +
    'lane_role INTEGER, is_roaming INTEGER, pos INTEGER, ' +
    'kills INTEGER, deaths INTEGER, assists INTEGER, gold_per_min INTEGER, xp_per_min INTEGER, ' +
    'last_hits INTEGER, denies INTEGER, hero_damage INTEGER, tower_damage INTEGER, hero_healing INTEGER, net_worth INTEGER, ' +
    'obs_placed INTEGER, sen_placed INTEGER, camps_stacked INTEGER, stuns REAL, teamfight_participation REAL, ' +
    'PRIMARY KEY (match_id, account_id))');
  await executeQuery(env, usage, 'CREATE INDEX IF NOT EXISTS match_player_stats_account ON match_player_stats (account_id, match_id)');
  // PR 4c — portraits de estranhos (não-grupo) nos cards da lista. Guarda SÓ match_id + player_slot +
  // hero_id + side (lado). NENHUM account_id de estranho é gravado (privacidade); o resultado
  // (radiant_win) é lido de matches por match_id no card.
  await executeQuery(env, usage,
    'CREATE TABLE IF NOT EXISTS match_strangers (' +
    'match_id INTEGER NOT NULL, player_slot INTEGER NOT NULL, hero_id INTEGER NOT NULL, ' +
    'side INTEGER NOT NULL, PRIMARY KEY (match_id, player_slot))');
  // Rota e farm dos estranhos, para estimar a posição no card. Continuam sem conta nem nome.
  for (const column of ['lane_role', 'is_roaming', 'gold_per_min', 'last_hits', 'pos']) {
    await ensureColumn(env, usage, 'match_strangers', column, `${column} INTEGER`);
  }
  await executeQuery(env, usage, 'CREATE INDEX IF NOT EXISTS match_strangers_match ON match_strangers (match_id)');
  await executeQuery(env, usage,
    'CREATE TABLE IF NOT EXISTS player_ratings (' +
    'player_id TEXT NOT NULL, pos INTEGER NOT NULL, rating REAL NOT NULL, tier TEXT NOT NULL, games INTEGER NOT NULL, ' +
    'n_eff REAL NOT NULL, win_rate REAL, formula_version INTEGER NOT NULL, computed_at INTEGER NOT NULL, ' +
    'PRIMARY KEY (player_id, pos))');
  // PR 4 — colunas novas (skill e adjusted_win_rate) para o rating híbrido 65/35; PRAGMA-guarded,
  // não destrutivas. `recomputed_at` chega via `computed_at`. FORMULA_VERSION começa em 2; qualquer
  // mudança de pesos/fórmula/WR_K faz o bump e o recompute reescreve todas as linhas de uma vez.
  await ensureColumn(env, usage, 'player_ratings', 'skill', 'skill REAL');
  await ensureColumn(env, usage, 'player_ratings', 'adjusted_win_rate', 'adjusted_win_rate REAL');
  tableReady = true;
}

export async function persistUsageMetrics(env, usage) {
  if (!env.DB) return;
  try {
    await initializeTables(env, usage);
    await env.DB.prepare(
      'INSERT INTO usage (day, req, steam, d1r, d1w, stratz, d2ai, d2rv, d2lim) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(day) DO UPDATE SET req = req + excluded.req, steam = steam + excluded.steam, d1r = d1r + excluded.d1r, d1w = d1w + excluded.d1w, stratz = stratz + excluded.stratz, d2ai = d2ai + excluded.d2ai, d2rv = d2rv + excluded.d2rv, d2lim = d2lim + excluded.d2lim'
    ).bind(getCurrentDateString(), usage.req, usage.steam, usage.d1r, usage.d1w, usage.stratz, usage.d2ai, usage.d2rv, usage.d2lim).run();
  } catch (e) { /* usage recording never fails the request */ }
}