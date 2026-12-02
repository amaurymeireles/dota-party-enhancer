# Histórico de versões

Todas as mudanças publicadas do Roles Assistant. A versão em uso aparece no rodapé do app (`APP_VERSION` em `index.html`).

Numeração `MAJOR.MINOR.PATCH`:
- **PATCH** (1.0.**1**): correções e ajustes pequenos.
- **MINOR** (1.**1**.0): recursos novos.
- **MAJOR** (**2**.0.0): mudanças grandes ou que alteram o funcionamento.

## [1.0.0] - 2026-12-02

Primeira versão numerada. Reúne tudo o que foi construído até aqui.

### Draft
- Seleção de 1 a 5 jogadores, com escolha da conta Steam de cada um e fixação de posição.
- Cálculo da melhor distribuição testando todas as combinações possíveis. Posições que sobram ficam para aleatórios do matchmaking.
- Nota de 0 a 100 por jogador e posição, combinando preferência, desempenho, experiência e rank.
- Composição sugerida, alternativas próximas, tabela de pontuação e dados recentes de cada jogador.
- Insígnia de rank própria do app, links para Steam, Dotabuff, OpenDota e STRATZ.
- Barra de ações fixa, progresso com tempo restante estimado e botão para copiar o resultado para o Discord.
- "Limpar seleção" e o item Draft do menu reiniciam a seleção e escondem o resultado.

### Dados
- Fonte selecionável: OpenDota (posição estimada pela lane e pelo farm) ou STRATZ (posição calculada pelo STRATZ), com uso automático do OpenDota se o STRATZ falhar.
- Contagem de jogos por posição sempre em números inteiros.
- Período analisado de 7 dias a sem limite e máximo de partidas de 20 a todas.
- Cache de 6 horas por fonte, com limpeza automática se o navegador ficar sem espaço.

### Jogadores
- Lista compartilhada por todo o grupo no banco D1 do Cloudflare Worker, com atualização para todos em poucos segundos.
- Edição por jogador: preferência ordenada arrastando cards, contas Steam adicionadas e removidas por link, Salvar e Descartar.
- Lista padrão no código (`DEFAULT_PLAYERS`), recriada se o banco estiver vazio.

### Ajustes
- Pesos dos critérios ajustáveis por navegador, com botão para restaurar o padrão.

### Usage
- Consumo diário de Steam Web API, Cloudflare Workers, Cloudflare D1, STRATZ e OpenDota contra os limites gratuitos, com histórico de 7 dias e contagem regressiva até o reset às 00:00 UTC.

### Infraestrutura
- Site no GitHub Pages; Cloudflare Worker (`worker/steam-proxy.js`) para Steam, STRATZ, lista de jogadores e contagem de uso.
- Menu lateral (abas no topo no celular), logo própria e versão no rodapé.
