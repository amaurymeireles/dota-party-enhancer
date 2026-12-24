# Dota Tools

Página única que reúne ferramentas para ajudar o grupo no Dota 2. A principal é o **Assistente de Funções** (Roles Assistant, em inglês), que sugere a melhor distribuição de posições (Pos 1 a 5) para o grupo. O app também tem Análise de Partidas, gerenciamento de jogadores e acompanhamento de uso dos serviços.

O repositório agora se chama `dota-tools` (antes `dota-roles-assistant`). O Worker continua com o nome antigo. O endereço antigo do site deixou de funcionar; use o novo.

**Acesse:** https://henriquemsa.github.io/dota-tools/

## Rodando o app localmente

O frontend não tem build nem dependências — é só HTML, CSS e JavaScript estáticos. A ordem de carregamento é definida em `index.html` (veja abaixo); não reordene os `<script>` sem conferir as dependências.

**Estrutura do frontend:**

| Caminho | Conteúdo |
|---|---|
| `js/core/` | Base do app: `i18n.js` (traduções e máquina de idioma), `config.js` (constantes e configuração), `dom.js` (helpers de DOM), `model.js` (dados e motor de cálculo), `app.js` (estado compartilhado e serviços) e `router.js` |
| `js/features/` | Cada funcionalidade: `roles.js` (Assistente de Funções), `role-picks.js` (heróis sugeridos na composição), `draft.js` (Assistente de Seleção), `match-review.js` (Análise de Partidas e relatórios do dota2.ai), `players.js` (jogadores e editor) e `usage.js` (Consumo, Novidades e Sobre) |
| `js/app.js` | Inicialização do app e seletor de idioma (carrega por último) |

Por padrão ele fala com o Worker já publicado (`STEAM_PROXY`), então a interface já funciona de verdade, sem subir nada local.

**Frontend (usar o app ou mexer na interface):**

- VS Code: instale a extensão **Live Server** e abra `index.html` com **Open with Live Server**.
- Node: `npx serve .` (ou `npx http-server . -p 8000`) e abra `http://localhost:8000`.
- Python: `python -m http.server 8000` e abra `http://localhost:8000`.
- Também dá para abrir `index.html` direto, mas servir por HTTP fica igual ao site publicado.

**Worker local (só se for mexer em `worker/src/`):**

1. Instale o Node 18+.
2. `cd worker`
3. Para nomes e avatares da Steam, crie `worker/.dev.vars` com `STEAM_KEY=sua_chave` (não comite esse arquivo).
4. Rode `npx wrangler dev` → Worker em `http://localhost:8787`. O D1 é simulado, pelo binding de `worker/wrangler.toml`.
5. Para o frontend usar esse Worker, troque `STEAM_PROXY` para `http://localhost:8787`no início de `js/core/config.js` (configuração só pelo código-fonte; não comite).
 
Quase todas as rotas do Worker funcionam sem segredo; só a busca de perfil da Steam depende da `STEAM_KEY`.

## Como usar

1. Marque quem vai jogar (até 5) e confira a conta Steam de cada um.
2. Se quiser, fixe alguém numa posição. Com menos de 5 jogadores, as posições que sobrarem ficam para os aleatórios do matchmaking.
3. Clique em **Calcular posições**. O app mostra a composição sugerida, alternativas próximas, a nota de cada jogador por posição e os dados recentes.
4. **Copiar** gera o texto pronto para colar, uma posição por linha (por exemplo, `Carry - Nome`).

## Idioma

O app funciona em português (padrão) e inglês. O idioma é escolhido em **Configurações → Idioma** ou no seletor com bandeiras **PT-BR | EN** no canto superior direito e fica salvo no navegador (`dota-roles-lang`). Termos técnicos do Dota (Carry, Mid, Offlane, GPM, XPM, MMR, Skill Rating, ranks, heróis) e o nome Dota Tools não são traduzidos. Menus e títulos seguem o idioma: Assistente de Funções / Roles Assistant, Assistente de Seleção / Draft Assistant, Análise de Partidas / Match Review, Configurações / Settings, Jogadores / Players, Consumo / Usage, Sobre / About.

Para traduzir um texto novo: no JavaScript, use `t('texto em português')` (com `{n}` para partes variáveis e `tn(n, singular, plural)` para plurais); no HTML fixo, basta escrever em português. Depois, acrescente a tradução em `I18N_EN` (em `js/core/i18n.js`), com o texto em português como chave. Mensagens de erro do Worker continuam em português e são traduzidas no navegador pela mesma tabela.

## Como a nota é calculada

O app mantém três indicadores por jogador e posição:

- **Skill (0–100):** habilidade individual. Cada partida vira percentis contra quem jogou o mesmo herói (referências do OpenDota): farm (GPM e last hits/min), experiência (XPM), luta (abates/min e dano em heróis/min) e push (dano em torres). O peso de cada componente depende da posição (veja `COMP_W`). A média é robusta (descarta os 10% extremos) e encolhida para o nível geral do jogador quando há poucas partidas na posição; esse nível geral, por sua vez, é puxado para 50 quando o jogador tem poucas partidas no total. Partidas com menos de 15 minutos ficam de fora. Partidas recentes pesam mais (metade do peso a cada 90 dias), depois do descarte dos extremos; a quantidade de jogos usada para encolher a nota não muda. Escala: percentil médio 0,5 → 50, 0,7 → 75, 0,82 → 90.
- **Mortes e assistências:** comparadas com o esperado (média por minuto da posição, nos jogos do grupo, vezes um fator do herói puxado para 1 com k=20). Mortes: `0,5 + (esperado − real) / (2 × esperado)`, valendo 10% de cada partida. Assistências: `real / (2 × esperado)`, ocupando 15% (carry e mid), 25% (offlane) ou 50% (suportes) da parte de luta. A referência é gravada a cada **Recalcular Notas**; antes disso, o cálculo ignora as duas.
- **Wards e stacks:** só nas posições 4 e 5, comparados com a média por minuto da posição no grupo: `real / (2 × esperado)`, limitado a 1. Observer 4%, sentry 4% e stacks 2% de cada partida; o resto da partida vale os outros 90%. Só a nota do servidor usa esses dados.
- **Confiança:** partidas avaliadas ÷ (partidas avaliadas + 10). 10 partidas → 50%, 30 → 75%.
- **Contribuição para vitórias:** taxa de vitória na posição ajustada para poucas partidas: `(vitórias + 5) / (partidas + 10)`.

**Nota do servidor:** depois de **Recalcular Notas**, o número mostrado é `65% skill + 35% vitórias` (a taxa de vitória aqui também pesa mais as partidas recentes), e é ele que a distribuição usa. Sem nota do servidor, o número é o skill calculado no navegador.

**Letras:** com nota do servidor aparecem duas: a primeira é a do número (nota), a segunda a do skill. A letra segue o número arredondado. Com menos de 5 partidas avaliadas na posição, aparece `!` (amostra pequena) no lugar das letras.

**Posição sem replay analisado:** é estimada pela lane e pelo farm. No servidor, se dois companheiros caem na mesma posição estimada, quem teve mais GPM fica e o outro vai para o suporte (1→5, 2 e 3→4, 4↔5), desde que a vaga esteja livre.

| Classificação | S | A | B | C | D | F |
|---|---|---|---|---|---|---|
| Número | 90–100 | 80–89 | 70–79 | 60–69 | 50–59 | 0–49 |

**Radar:** Fighting, Farming, Pushing e Versatility (variedade de heróis e de posições) são medidos. Supporting só mede cura, porque visão (wards) não está disponível sem replay analisado; sem dados suficientes, aparece como "sem dados".

**Distribuição:** o app testa todas as combinações e escolhe a de maior soma de `Skill + preferência (+ rodízio) (+ sinergia)`, com pesos fixos: preferência ±15 pontos (1ª vs 5ª = 30), rodízio até 15, sinergia ±10 por dupla. Posições vetadas nunca são sugeridas.

**Limitações:** as referências por herói misturam todos os ranks e patches, então a nota compara com o jogador típico daquele herói, não com o do mesmo rank. Os pesos dos componentes e da distribuição são escolhas justificadas, não estimados estatisticamente.

## Fonte dos dados

As estatísticas vêm do **OpenDota**, consultado direto do navegador. A posição de cada partida é estimada pela lane e pelo farm. O STRATZ foi removido na v2.26.0: ele recusa o Worker (403 "You can only use one Steam Account.") porque os endereços da Cloudflare são compartilhados.

## Status no rodapé

Acima da lista de serviços, o rodapé mostra se o **Dota 2** está no ar. O Worker consulta a rota oficial da Valve `IGCVersion_570/GetServerVersion` (rota `/dota2` do Worker, a cada 5 minutos com a página aberta), que é respondida pelo Game Coordinator, o servidor que forma as partidas. Abaixo, os serviços que o app usa: OpenDota e Worker.

## Heróis sugeridos na composição

Cada card da composição sugerida mostra 3 heróis para o jogador naquela posição (`js/features/role-picks.js`; a pontuação fica em `js/core/picks.js`, a mesma do Assistente de Seleção). Entram o meta da faixa de rank do time (`GET /heroStats`, sem filtro por patch), o encaixe na posição, os jogos do jogador nos últimos 365 dias (`GET /players/<id>/heroes?date=365`, cache de 6 horas) e o equilíbrio do time. Heróis com 5 ou mais jogos e taxa de vitória suavizada de 47% ou mais vêm antes (os demais disputam só pela nota); o 1º de cada jogador é escolhido em conjunto e nenhum herói se repete. **A sinergia entre duplas de heróis ainda não entra.**

## Assistente de Seleção (Draft Assistant)

> **Tela escondida desde a versão 2.54.3**, porque ninguém estava usando: sem item no menu, sem o botão **Escolher composição**, e `#draft` abre o Assistente de Funções. O código e as rotas do Worker continuam. Para trazer de volta, mude `DRAFT_ON` para `true` em `js/core/config.js`. A descrição abaixo vale quando a tela está ligada.

Indica os melhores heróis para cada posição durante a seleção. A composição (jogador por posição) vem do botão **Escolher composição** do Assistente de Funções (segurar 1,2 s para confirmar) ou é montada à mão nos seletores de cada posição.

A tela segue o **Ranked All Pick** (`DR_ROUNDS` em `js/features/draft.js`): 3 rounds de picks, 2-2-1 para cada time. Em cada round os dois times escolhem ao mesmo tempo e os heróis do inimigo só aparecem quando o round termina, então não existe first pick. O time de cada herói adicionado vem do passo do fluxo: em cada round, primeiro os picks do seu time e depois os do inimigo. Os bans (16 por partida, entre votação e bans automáticos) são opcionais, pelo botão **+ Ban**. O Captains Mode saiu na v2.27.1 porque o grupo quase não joga esse modo.

A tela segue o passo a passo da seleção e mostra só a seção do passo atual, no topo: (1) se faltar jogador em alguma posição, **Quem joga em cada posição** (cada seletor lista as contas Steam do grupo, pelo apelido, e **Outro**; as sugestões usam os heróis e o rank da conta escolhida; para quem é de fora e completa o time de 5; vindo do Assistente de Funções, as posições sem jogador do grupo já entram como Outro); (2) na vez do seu time, **Melhores picks por posição**, com **Escolher outro herói** para abrir a lista completa; (3) depois dos picks do seu time no round, a lista de heróis para marcar os picks do inimigo. Os passos 2 e 3 se repetem a cada round. Do passo 2 até o fim, um card compacto, suspenso na parte inferior da tela, mostra em uma linha os picks dos dois times por round (a vaga atual pulsa na cor do time), os bans (ícone de proibido, um por vez) e os botões de ícone Jogadores (volta ao passo 1 para trocar alguém), Desfazer e Recomeçar. Na seleção concluída, os heróis do inimigo aparecem na posição mais provável: a combinação de posições com o maior encaixe somado pelas lanes do OpenDota e pelos papéis core/suporte (`drEnemyPos`). A troca de passo e a troca de tela no app são animadas com View Transitions (sem a API, só a seção nova entra animada) e respeitam `prefers-reduced-motion`.

A cada herói adicionado, a recomendação é refeita. A nota de cada herói, em pontos percentuais estimados de chance de vitória, soma:

- **Meta:** taxa de vitória do herói na faixa de rank do time (mediana das medalhas dos jogadores), de `GET /heroStats`.
- **Counter:** vantagem contra cada herói inimigo já escolhido, de `GET /heroes/<id>/matchups` (1 chamada por herói escolhido, cache de 7 dias).
- **Equilíbrio do time:** bônus para quem cobre papéis que faltam (Disabler, Initiator, Durable, Nuker, Pusher) e mistura corpo a corpo e à distância.
- **Conforto do jogador:** jogos e vitórias do jogador da posição com o herói (`GET /players/<id>/heroes`, cache de 6 horas) e, se o Assistente de Funções já calculou, as partidas recentes com o herói naquela posição.
- **Encaixe na posição:** lanes em que o herói é jogado (`GET /scenarios/laneRoles`, 4 chamadas, cache de 7 dias) combinadas com os papéis Carry/Support, mais um ajuste manual para suportes que o OpenDota não marca como Support (`DR_CORE`).

Na vez do seu time, **Peguem agora** indica os picks do round em posições diferentes; enquanto o inimigo ainda tem picks, Mid e Offlane ficam um pouco para os últimos rounds. Não há sugestões de ban: cada jogador já deixa 4 heróis pré-definidos para banir antes de entrar na partida. O OpenDota não tem dados públicos de sinergia entre heróis aliados, então a parte do time nas sugestões usa só os papéis. A seleção em andamento fica salva no navegador (`dota-roles-draft`).

A seleção começa pelo **lado do mapa** (Radiant ou Dire). Na seleção concluída, uma barra mostra a **chance de vitória pela composição** (estimativa) e cada herói mostra a **sinergia** média com os aliados e a **vantagem** média contra o inimigo. Passando o mouse (ou tocando) em um herói, os outros cards mostram os valores do ponto de vista dele. Quando a posição estimada de um herói do inimigo não é confiável (por exemplo, dois heróis que só jogam de carry), aparece "?" no lugar do número.

**A coleta está pausada** (`crons = []` em `worker/wrangler.toml`) porque não estava juntando partidas: a sinergia fica sem dados e a vantagem usa os confrontos gerais, sem o lado. Quando ativa, a tarefa agendada (a cada minuto) busca uma página de `GET /publicMatches` do OpenDota (~4 h atrás) e soma as partidas ranqueadas All Pick com os 10 heróis nos contadores do dia (tabela `duo_days`, 3 dias guardados). São ~1.440 chamadas por dia, que saem do IP da Cloudflare e não do navegador. O Explorer (SQL) do OpenDota não aguentava essas consultas.

- `GET /duos?side=r|d&us=a.b.c.d.e&them=f.g.h.i.j`: partidas e vitórias de cada herói, de cada par do mesmo time e de cada confronto, com cada herói do lado em que está. Com menos de 2.000 partidas guardadas, o app usa os confrontos gerais para a vantagem e avisa que não há dados de sinergia.

### Plano de jogo (Claude)

Na seleção concluída, abaixo dos dois times, **Plano de jogo** traz um plano curto para a partida: o plano geral do time, como vencer, a maior ameaça do inimigo e, para cada posição, a função principal na partida (farmar, brigar cedo, pressionar alguém, ajudar o Mid etc.) com até 3 dicas. O texto é escrito pelo Claude (modelo em `ANTHROPIC_MODEL`, em [`worker/src/lib/anthropic.js`](worker/src/lib/anthropic.js)), no idioma do app.

O botão **Gerar plano de jogo** só age depois de segurado (1,2 s), para ninguém gastar créditos sem querer. O Worker monta o contexto com os 10 heróis (nomes e papéis de `GET /constants/heroes` do OpenDota), as posições (as do inimigo são estimadas por `drEnemyPos`), a faixa de rank do time, quantas partidas cada conta tem com o herói escolhido e os confrontos de rota do dota2.ai (`GET https://dota2.ai/api/agent/matchup`, gratuito e sem IA: taxa de vitória e resultado da rota por faixa de rank, habilidades que atravessam BKB e itens que funcionam no confronto). São até 10 consultas ao dota2.ai por plano, cada herói contra os heróis da rota em frente.

- `GET /plan?k=<seleção>`: devolve o plano guardado da seleção, ou `status: none` com `configured` (se a chave está no Worker) e `left` (planos novos que restam hoje). Não gasta créditos.
- `POST /plan` `{lang, bracket, side, us: [{hero, acc, games, wins, rank}], them: [{hero}]}`: gera o plano (ou devolve o guardado). `us` vem na ordem das posições 1 a 5 e `them` na posição estimada. `side` (`radiant` ou `dire`, opcional) entra na chave da seleção e faz o plano dizer entre parênteses se a safe lane ou a offlane citada é o top ou o bot.

Cada plano fica na tabela `plans` do D1 por 30 dias, pela chave da seleção (idioma, heróis, contas e faixa de rank): quem abrir a mesma seleção vê o plano salvo, sem gastar de novo. Como o Worker não tem login, há um teto de 30 planos novos por dia (`PLAN_DAY_MAX`). Cada plano custa alguns centavos de dólar.

**Configurar (uma vez):** os créditos ficam numa organização compartilhada do grupo no [Console da Anthropic](https://platform.claude.com). Crie a organização, convide os amigos em [Settings → Members](https://platform.claude.com/settings/members) (**+ Invite**; quem for colocar créditos precisa da função **Billing** ou **Admin**), adicione créditos em **Billing**, crie uma chave em **API Keys** e guarde-a no Worker como o secret `ANTHROPIC_API_KEY` (Cloudflare → Workers & Pages → `steam-proxy` → **Settings → Variables and Secrets → Add → Secret**). Sem a chave, o app mostra que o plano ainda não foi configurado.

## Análise de Partidas (Match Review)

A tela **Análise de Partidas** lista as partidas ranqueadas dos últimos 14 dias de todas as contas do grupo, sem duplicar partidas com mais de um jogador do grupo. O botão **Atualizar** busca no OpenDota, pelo navegador, as partidas de cada conta (`/players/<id>/matches`, 1 chamada por conta) e envia ao Worker (`POST /reviews`). Quando o OpenDota não traz o nível médio (`average_rank`), o app consulta a partida (`/matches/<id>`, no máximo 10 por atualização) e calcula a média dos ranks visíveis. Sob o ícone do herói, cada jogador do grupo mostra a posição em que jogou (1–5, na cor da posição), estimada pelo OpenDota (`position_est`); para partidas que ele ainda não analisou, o Worker pede a análise (ver abaixo) e a posição aparece em uma próxima atualização. Nas partidas analisadas, os jogadores aparecem em ordem de posição (1 a 5); nas outras, na ordem em que foram guardados. Quem completou o time sem ser do grupo aparece com um ícone genérico de perfil e o herói que usou; dessas pessoas o app guarda só o slot na partida (como ID negativo, de -1 a -10), o lado, o herói e a posição, nunca a conta.

**Análise do replay:** quem pede ao OpenDota (`POST /request/<match>`, que pesa 10 chamadas no limite) é o Worker, a partir do `POST /reviews`. Só pede partidas que o banco não marca como analisadas, as mais recentes primeiro: até 5 por envio, 100 por dia (UTC) e 3 tentativas por partida, com 6 horas entre elas. Um pedido recusado ou com falha não gasta tentativa.

O Worker guarda tudo no D1 em duas tabelas criadas automaticamente: `review_matches` (Match Id, início, time vencedor, nível médio) e `review_players` (Match Id, ID da conta, lado, herói usado e posição 1–5, pelo OpenDota; as colunas são adicionadas sozinhas em bancos antigos). Partidas com mais de 14 dias são apagadas a cada envio (a Valve guarda os replays por cerca de 2 semanas, e sem replay não há relatório completo). Nome e avatar não são guardados: vêm dos perfis já cadastrados no app. `GET /reviews` devolve a lista. Os Match Ids ficam como número puro para serem reaproveitados em ferramentas de análise de partidas.

Os cards sempre mostram 5 vagas em cada time em que o grupo jogou. Jogadores do grupo aparecem com nome e foto; os demais como "Aleatório" (nenhuma conta ou nome deles é guardado, só herói, lado e rota/farm). Sem posição informada, ela é estimada pela rota e pelo farm e marcada com `≈`. Os retratos ficam no repositório (`img/heroes/`), então não dependem do OpenDota; para atualizá-los quando sair herói novo: `node worker/scripts/update-heroes.mjs` (macOS).

### Relatório por jogador (dota2.ai)

O botão **Relatório** de cada partida abre a análise de cada jogador do grupo feita pelo [dota2.ai](https://dota2.ai/) ([código aberto](https://github.com/qianhaoq/dota2.ai), licença PolyForm Noncommercial: uso pessoal e sem fins comerciais). O dota2.ai baixa o replay da partida, analisa e escreve, por herói, um resumo, o que foi bem, o que mudar (com tempos e números do replay) e um foco para a próxima partida. Os textos vêm em inglês.

O app usa a API pública e gratuita do site, sem chave. Como o site não libera CORS, o navegador chama o Worker, que repassa ao dota2.ai e só atende partidas que estão na Análise de Partidas:

- `GET /d2ai/<match>/scoreboard`: placar enxuto (herói, K/D/A, GPM, XPM, patrimônio) para ligar cada conta do grupo ao seu herói.
- `GET /d2ai/<match>/status` e `POST /d2ai/<match>/prepare`: andamento e pedido da análise do replay (cerca de 1 minuto).
- `POST /d2ai/<match>/review` `{hero}` e `GET /d2ai/<match>/review?hero=<slug>`: pede e acompanha o relatório de um herói (cerca de 3 minutos). O app consulta a cada 15 segundos enquanto a tela está aberta.

Ao abrir a partida, o app só mostra relatórios já prontos ou em geração. Para os outros jogadores, o relatório só é pedido quando alguém clica em **Gerar relatório** (ou **Gerar para todos**), para gastar o limite do dota2.ai apenas com quem interessa.

Relatórios prontos ficam na tabela `review_reports` do D1 (Match Id, herói, relatório) e são apagados junto com a partida, depois de 14 dias. Quem abrir a mesma partida depois vê o relatório guardado, sem nova análise. O dota2.ai limita cerca de 5 análises a cada 10 minutos; quando o limite é atingido, o app mostra a fila e tenta de novo sozinho.

## Consumo (Usage)

A tela **Consumo** mostra o consumo do dia em relação aos limites gratuitos, com histórico de 7 dias e contagem regressiva até o reset diário (00:00 UTC):

| Serviço | Limite diário | Quem conta |
|---|---|---|
| Steam Web API | 100.000 chamadas por chave | O Worker, a cada chamada que faz à Steam |
| Cloudflare Workers | 100.000 requisições | O Worker, a cada requisição recebida |
| Cloudflare D1 | 100.000 linhas gravadas e 5 milhões lidas | O Worker, somando o `meta` de cada consulta |
| OpenDota | 2.000 chamadas por IP (60/min) | Cada navegador, para as próprias chamadas |
| dota2.ai | Sem limite diário publicado; limite por IP em intervalos curtos | O Worker: chamadas ao site (relatórios e confrontos do plano de jogo), relatórios pedidos e respostas 429 (colunas `d2ai`, `d2rv`, `d2lim`), mais o total de relatórios guardados |

Os números do Worker ficam na tabela `usage` do D1 (uma linha por dia UTC). São contagens do próprio app e podem diferir um pouco do painel da Cloudflare.

## Padrões de interface

- **Carregamento:** enquanto um dado ainda não chegou, a tela mostra um bloco piscando no lugar dele (função `SK` em `js/core/dom.js` e a classe `.sk` em `css/app.css`), nunca um campo vazio ou um texto provisório. Se o carregamento falhar, o bloco dá lugar a uma mensagem de erro.
- **Cards:** estrutura fixa e mesma altura entre cards lado a lado.
- As demais convenções (versão, histórico, segurança) estão em [`CLAUDE.md`](CLAUDE.md).

## Dados

- **OpenDota:** rank e partidas. Funciona sem chave: 60 chamadas/min e 2.000/dia, com cache de 6 h no navegador.
- **Steam:** IDs numéricos de perfis `/id/nome`, nomes e avatares atuais.
- **Dotabuff:** só como link em cada jogador.

## Configuração (só pelo código-fonte)

Tudo fica em `js/core/config.js`:

| Constante | Para que serve |
|---|---|
| `STEAM_PROXY` | URL do Cloudflare Worker (Steam e lista de jogadores). Hoje: `https://steam-proxy.amaurymeireles.workers.dev`. Se ele falhar, o app recorre a proxies públicos. |
| `OPENDOTA_KEY` | Chave opcional do OpenDota. Vazia por padrão: sem chave, o limite é de 60 chamadas/min e 2.000/dia. Como a página é pública, qualquer chave colocada aqui fica visível. |
| `DEFAULT_PLAYERS` | Lista padrão de segurança dos jogadores. A lista em uso fica no banco D1 (veja abaixo). |
| `APP_VERSION`, `APP_DATE` | Versão e data mostradas no rodapé. Aumente a cada publicação (correção → 1.0.**1**, recurso novo → 1.**1**.0, mudança grande → **2**.0.0) e registre a mudança em [`CHANGELOG.md`](CHANGELOG.md). |
| `COMP_W`, `PREF_PTS`, `ROT_PTS`, `SYN_PTS` | Pesos do modelo e da distribuição (fixos). |

### Worker da Steam

O código está em [`worker/src/`](worker/src/). A chave da Steam fica só no secret `STEAM_KEY` do Worker, no painel da Cloudflare, e nunca neste repositório. Para trocar o Worker, publique o código em outro e atualize `STEAM_PROXY`.

### Jogadores (compartilhados)

A lista de jogadores fica num banco D1 ligado ao Worker. Cada jogador tem nome, ordem de preferência e uma ou mais contas, informadas só pelo link do perfil da Steam (`steamcommunity.com/id/…` ou `/profiles/…`). O nome exibido é sempre o nome atual na Steam. A preferência é definida arrastando os cards das posições (ou com as setas ← → do teclado), da mais para a menos preferida. Qualquer pessoa com o link pode adicionar, editar ou remover jogadores em **Jogadores**, e as mudanças aparecem para todos em poucos segundos (o app verifica a cada 4 s enquanto a aba está aberta).

`DEFAULT_PLAYERS` em `js/core/config.js` é a lista padrão de segurança. Se o banco estiver vazio, o app recria a lista a partir dela. Para voltar a essa lista um dia, rode no console do D1 (Cloudflare → Storage & Databases → D1 → seu banco → Console):

```sql
DELETE FROM players;
```

Na próxima vez que alguém abrir o app, a lista padrão é recriada.

Pesos e a conta escolhida para cada jogador continuam salvos por navegador.

### Backfill de partidas (uma vez)

O script [`worker/scripts/backfill-matches.mjs`](worker/scripts/backfill-matches.mjs) carrega as partidas ranqueadas dos últimos 60 dias para o banco do Worker (`POST /matches`), a partir do OpenDota. É resumível: pula o que já está guardado.

```bash
node worker/scripts/backfill-matches.mjs              # 60 dias
node worker/scripts/backfill-matches.mjs --days 30    # janela customizada
node worker/scripts/backfill-matches.mjs --dry-run    # só mostra o plano, não envia
node worker/scripts/backfill-matches.mjs --incomplete                     # conta as partidas guardadas sem os 5 heróis
node worker/scripts/backfill-matches.mjs --incomplete --apply --max 400   # completa (1 chamada por partida; para com folga na cota)
```

Custo OpenDota: 1 chamada `/players/{id}/matches` por conta + 1 chamada `/matches/{id}` por partida nova. O ritmo de ~1 chamada por segundo respeita o limite de 60/min; 429 são aguardados e repetidos. As estatísticas completas (GPM, XPM, last hits, etc.) só existem quando o replay já foi analisado (`has_parsed = 1`); o restante é enriquecido depois.

### Configurar o banco D1 (uma vez)

1. Na Cloudflare, vá em **Storage & Databases → D1 → Create database** e crie um banco (por exemplo, `dota-roles`).
2. No Worker, vá em **Settings → Bindings → Add → D1 database**, com o nome de variável `DB`, e selecione o banco.
3. Coloque o nome e o ID do banco (aparecem na página do banco no D1) em `database_name` e `database_id` de [`worker/wrangler.toml`](worker/wrangler.toml). A tabela é criada sozinha na primeira chamada.

### Publicação automática do Worker

A cada push na `main` que altere `worker/`, o GitHub Actions publica o Worker com o `wrangler` ([`.github/workflows/deploy-worker.yml`](.github/workflows/deploy-worker.yml)). Não é preciso colar o código no painel da Cloudflare. Para publicar de novo sem mudar nada, abra **Actions → Publicar Worker → Run workflow**.

Configuração (uma vez):

1. **Token da Cloudflare:** em Cloudflare → **My Profile → API Tokens → Create Token**, use o modelo **Edit Cloudflare Workers**. Em **Account Resources** escolha a sua conta e, em **Permissions**, adicione também **Account → D1 → Edit**. Copie o token gerado.
2. **ID da conta:** aparece em Cloudflare → **Workers & Pages**, na coluna da direita (**Account ID**).
3. No GitHub, em **Settings → Secrets and variables → Actions → New repository secret**, crie `CLOUDFLARE_API_TOKEN` (o token) e `CLOUDFLARE_ACCOUNT_ID` (o ID da conta).

A publicação usa os bindings de [`worker/wrangler.toml`](worker/wrangler.toml), que substituem os do painel. Os secrets `STEAM_KEY` e `ANTHROPIC_API_KEY` continuam no painel e não são apagados. Edições feitas direto no editor do painel são sobrescritas na próxima publicação.
