# Convenções do projeto

Regras para qualquer mudança no Roles Assistant.

## Versão e histórico
- Toda mudança publicada sobe `APP_VERSION` e `APP_DATE` em `index.html` (correção → PATCH, recurso novo → MINOR, mudança grande → MAJOR).
- Toda mudança publicada ganha uma entrada em `CHANGELOG.md`, em português, com o que mudou para quem usa o app.
- A versão vem sempre no início, nunca no final: título do PR (`v2.37.0: o que mudou`), mensagem do commit, entrada do CHANGELOG (`## [2.37.0] - data`), nome e descrição do Release (começam por `v2.37.0`).

## Interface
- Textos da interface em português do Brasil, em frases completas e diretas.
- **Estados de carregamento:** se um dado ainda não chegou quando o usuário abre uma tela, mostre um bloco de carregamento (`SK(...)` em `index.html`, classe `.sk`) no lugar dele. Nunca mostre campo vazio, valor provisório ("Carregando…", "Consultando…") ou informação incompleta que pareça definitiva. Quando o carregamento falhar, troque o bloco por uma mensagem de erro clara.
- Cards lado a lado têm estrutura fixa e a mesma altura: textos em uma linha com reticências, áreas opcionais com altura reservada.
- Cores de posição: `--p1` a `--p5`. Classes S–F: `GRADE_C`. Status sempre com texto, não só cor.
- Respeitar `prefers-reduced-motion` em toda animação.
- Testar no computador e em celular (390 px e 360 px de largura).

## Dados e segurança
- Chaves e tokens nunca no código nem no navegador: ficam como secrets do Cloudflare Worker (`STEAM_KEY`) ou criptografados no D1.
- O Worker nunca devolve tokens; no máximo os 4 últimos caracteres.
- Configuração do app só pelo código-fonte (constantes no início do `<script>` em `index.html`).
- Respeitar os limites gratuitos: OpenDota 60/min e 2.000/dia por IP; usar cache e carregamento incremental.

## Worker
- Mudanças no app que dependem do Worker devem funcionar (com aviso claro) enquanto o Worker publicado ainda for a versão anterior.
- Toda rota nova vai no comentário do topo de `worker/steam-proxy.js` e no README.
