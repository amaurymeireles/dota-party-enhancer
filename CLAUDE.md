# Convenções do projeto

Regras para qualquer mudança no Dota Tools (antes Roles Assistant).

## Estrutura do projeto
```
index.html              — HTML estático, único ponto de entrada
css/app.css             — estilos (1311 linhas)
js/core/                — base do app: i18n.js, config.js, dom.js, model.js, match-list.js, app.js, router.js
js/features/            — funcionalidades: roles.js, draft.js, match-review.js, players.js, usage.js
js/app.js               — inicialização e seletor de idioma (carrega por último; 40 linhas)
worker/src/index.js     — entrypoint do Worker, roteamento
worker/src/routes/      — handlers: players, reviews, history, plan, duos, bench, dota2, dota2ai, steam, usage
worker/src/infrastructure/ — cors.js, database.js
worker/src/lib/         — anthropic.js, dota2ai-api.js, duo-statistics.js, plan-helpers.js
worker/test/            — route-parity.mjs (19/19), executado com `npm test`
worker/package.json     — name dota-worker, engine node>=18, script test
worker/wrangler.toml    — binding DB → dota-roles (D1), cron pausado (`crons = []`), main src/index.js
docs/schema.drawio      — diagrama do banco (atualizado pelo Tech Lead)
```

## Versão e histórico
- `APP_VERSION` e `APP_DATE` ficam em `js/core/config.js` (não mais em `index.html`).
- Toda mudança publicada sobe a versão (correção → PATCH, recurso novo → MINOR, mudança grande → MAJOR).
- Toda mudança publicada ganha uma entrada em `CHANGELOG.md`, em português, com o que mudou para quem usa o app.
- A versão vem sempre no início, nunca no final: título do PR (`v2.37.0: o que mudou`), mensagem do commit, entrada do CHANGELOG (`## [2.37.0] - data`), nome e descrição do Release (começam por `v2.37.0`).

## Interface
- Textos da interface em português do Brasil, em frases completas e diretas.
- **Estados de carregamento:** se um dado ainda não chegou quando o usuário abre uma tela, mostre um bloco de carregamento (`SK(...)` em `js/core/dom.js`, classe `.sk`) no lugar dele. Nunca mostre campo vazio, valor provisório ("Carregando…", "Consultando…") ou informação incompleta que pareça definitiva. Quando o carregamento falhar, troque o bloco por uma mensagem de erro clara.
- Cards lado a lado têm estrutura fixa e a mesma altura: textos em uma linha com reticências, áreas opcionais com altura reservada.
- Cores de posição: `--p1` a `--p5`. Classes S–F: `GRADE_C`. Status sempre com texto, não só cor.
- Respeitar `prefers-reduced-motion` em toda animação.
- Testar no computador e em celular (390 px e 360 px de largura).

## Dados e segurança
- Chaves e tokens nunca no código nem no navegador: ficam como secrets do Cloudflare Worker (`STEAM_KEY`, `ANTHROPIC_API_KEY`, `TOKEN_KEY`, `STRATZ_TOKEN`) ou criptografados no D1.
- O Worker nunca devolve tokens; no máximo os 4 últimos caracteres.
- Configuração do app só pelo código-fonte (constantes em `js/core/config.js`).
- Respeitar os limites gratuitos: OpenDota 60/min e 2.000/dia por IP; usar cache e carregamento incremental.

## Banco de dados (D1)
- Engine: Cloudflare D1 (SQLite), binding `DB`, database `dota-roles`.
- Schema criado em runtime por `initializeTables()` em `worker/src/infrastructure/database.js` (CREATE TABLE IF NOT EXISTS + ALTER TABLE try/catch).
- 10 tabelas: `players`, `usage`, `bench`, `history`, `plans`, `duo_days`, `meta`, `review_matches`, `review_players`, `review_reports`.
- Migrações: sem arquivos versionados. Adicionar coluna com `ALTER TABLE … ADD COLUMN` em try/catch dentro de `initializeTables()`. **Cuidado:** o try/catch engole qualquer erro, não só duplicata de coluna. Prefira verificar com `PRAGMA table_info` antes de alterar.
- Sem FOREIGN KEY no D1 de produção: a engine é pooled, `PRAGMA foreign_keys=ON` não é confiável entre requisições. A limpeza de registros órfãos depende da ordem manual dos DELETEs em código.
- Schema visual: `docs/schema.drawio` (abrir no draw.io).

## Worker
- Mudanças no app que dependem do Worker devem funcionar (com aviso claro) enquanto o Worker publicado ainda for a versão anterior.
- Toda rota nova vai no comentário do topo de `worker/src/index.js` e no README.
- Deploy automático via GitHub Actions (`.github/workflows/deploy-worker.yml`): push na main que altere `worker/` publica com `wrangler deploy`. O workflow roda `npm test` (route-parity) + `npm ci` antes do deploy.
- Worker local: `cd worker && npx wrangler dev`. D1 simulado localmente pelo binding de `wrangler.toml`.
