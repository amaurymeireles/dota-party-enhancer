# Histórico de versões

Todas as mudanças publicadas do Dota Tools (antes Roles Assistant). A versão em uso aparece no rodapé do app (`APP_VERSION` em `js/core/config.js`).

Numeração `MAJOR.MINOR.PATCH`:
- **PATCH** (1.0.**1**): correções e ajustes pequenos.
- **MINOR** (1.**1**.0): recursos novos.
- **MAJOR** (**2**.0.0): mudanças grandes ou que alteram o funcionamento.

## [2.54.4] - 2026-12-24

### Alterado
- **Menos chamadas ao OpenDota:** a lista de partidas de cada conta agora é buscada uma vez e reaproveitada por 15 minutos entre o cálculo de funções e os selos de sequência. Os botões **Atualizar** continuam buscando dados novos.
- **Análise de Partidas:** uma partida cujo detalhe já foi consultado não é consultada de novo por 6 horas, mesmo depois de recarregar a página. Pedir a análise libera a partida para ser lida de novo.

## [2.54.3] - 2026-12-24

### Alterado
- **Assistente de Seleção escondido**, porque ninguém estava usando: saiu do menu e o botão **Escolher composição** saiu do Assistente de Funções. Links antigos abrem o Assistente de Funções. Nada foi apagado; a tela pode voltar depois.

## [2.54.2] - 2026-12-23

### Corrigido
- **Análise de replay sem repetir pedidos:** o servidor pedia de novo a mesma partida a cada atualização. Agora cada partida é pedida no máximo 3 vezes, com 6 horas de espera entre elas, até 5 por envio e 100 por dia. Um pedido recusado pelo OpenDota não gasta tentativa.
- Os botões **Analisar** e **Atualizar e analisar** mostram quantas análises foram de fato pedidas.
- A tela **Consumo** não soma mais os pedidos ao OpenDota nos "Relatórios pedidos" do dota2.ai (os dias anteriores continuam com o número inflado).

### Alterado
- **Coleta de partidas para a sinergia pausada:** ela consumia o OpenDota a cada minuto sem juntar partidas. O Assistente de Seleção avisa que não há dados de sinergia e usa os confrontos gerais.

## [2.54.1] - 2026-12-23

### Assistente de Funções
- Heróis sugeridos: só vêm na frente os que o jogador usou pelo menos 5 vezes no último ano **e** com os quais vai bem (taxa de vitória ajustada de 47% ou mais). Os de resultado ruim disputam as vagas só pela nota.
- O aviso da tela agora diz apenas que a sinergia entre heróis ainda não é considerada.

## [2.54.0] - 2026-12-23

### Assistente de Funções
- Cada jogador da composição sugerida agora vem com **3 heróis sugeridos** para a posição, com retrato e um motivo curto (jogos e vitórias no último ano, "pouco jogado" ou "pelo meta").
- Os heróis são escolhidos para o time todo: nenhum se repete entre os jogadores e o 1º de cada um leva em conta o equilíbrio do time.
- Heróis com pelo menos 5 jogos do jogador no último ano vêm primeiro. Trocar para uma composição alternativa atualiza as sugestões.
- **Ainda não entra:** sinergia entre heróis. A coleta de partidas públicas está sem dados porque o OpenDota recusa as chamadas por limite; a tela avisa isso.

## [2.53.0] - 2026-12-23

### Análise de Partidas
- Os retratos dos heróis agora vêm junto com o app: aparecem mesmo quando o OpenDota está no limite.
- Cada card mostra sempre os 5 heróis do time do grupo. Quem é de fora aparece como "Aleatório", sem nome nem conta; vaga sem herói registrado fica com "?".
- Sem posição informada, o card estima pela rota e pelo farm e marca com "≈".
- Corrigido: o jogador de fora na primeira vaga do Radiant sumia do card.
- Corrigido: no celular, os 5 heróis agora cabem no card sem cortar.
- O botão Atualizar passa a completar os heróis que faltam com a mesma lista que já buscava, sem chamadas a mais.

## [2.52.0] - 2026-12-23

### Ajustes na nota
- Wards e stacks agora contam para os suportes: wards observer 4%, sentry 4% e stacks 2% de cada partida.
- Carry, mid e offlane não mudam.
- Depois da publicação, clique em **Recalcular Notas** (em Jogadores).

## [2.51.0] - 2026-12-23

### Ajustes na nota
- Mortes agora contam: morrer menos que o esperado para a posição e o herói sobe a nota (10% de cada partida).
- Assistências entram na parte de luta, principalmente nos suportes.
- Partidas recentes pesam mais: um jogo de 3 meses atrás vale metade de um de hoje.
- Depois da publicação, clique em **Recalcular Notas** (em Jogadores).

## [2.50.0] - 2026-12-23

### Novidades
- Cada nota do servidor agora mostra duas letras: a primeira vem do número (65% skill e 35% vitórias), a segunda só do skill. Sem nota do servidor, aparece uma letra só.
- Com menos de 5 partidas avaliadas na posição, as letras dão lugar a um "!" (amostra pequena). O número continua visível.

### Ajustes na nota
- Quem tem poucas partidas no histórico é puxado para o 50, para não aparecer como destaque (ou fraco demais) por acaso.
- Quando dois companheiros caíam no palpite da mesma posição, quem farmou mais fica nela e o outro vai para o suporte.
- A letra segue o número arredondado que aparece na tela.

**Depois de publicar, clique em Recalcular Notas:** as notas antigas do servidor deixam de ser exibidas até o recálculo.

## [2.49.13] - 2026-12-23

### Correções

- **Recalcular Notas mais seguro:** se o recálculo falhar no meio, as notas anteriores continuam lá, em vez de a tela ficar vazia ou pela metade.
- **Grupos com muitos heróis:** o recálculo e a leitura das referências de herói deixam de falhar quando passam de 100 heróis. As notas e as classes não mudam.

## [2.49.12] - 2026-12-23

### Correções

- **Partidas que ficavam fora da nota:** parte das referências de herói era salva num formato que o cálculo não reconhecia, e as partidas com esses heróis não contavam para o Skill Rating. Agora as referências já salvas voltam a ser lidas e as novas são gravadas no formato certo, o que também evita baixá-las de novo do OpenDota. Depois de publicar, use **Recalcular Notas** em **Jogadores** para atualizar as notas.

## [2.49.11] - 2026-12-22

### Correções

- **Nota de jogadores sem posição nas Análises:** quando a posição real (`position_est`) vem ausente no enrich, a linha ficava sem `pos` e a partida nunca alimentava o Skill Rating — jogadores como o Thales (58 partidas em D1, todas sem `pos`) ficavam sem nota no `GET /ratings`. Agora o Worker, no `POST /ratings/recompute`, **deriva a posição da lane** quando `pos` é null mas `lane_role` existe, espelhando EXATAMENTE o `classify()` do navegador (`js/core/model.js`): `lh/min ≥ 2.6` (ou `gpm ≥ 430`) marca core; `lane_role` 1/2/3/4 + roam → posições 1–5; e os buckets ambíguos (core na jungle `J`, core sem lane `C`, suporte sem lane `S`) resolvem para a posição **mais jogada do jogador** nas outras partidas, com padrão documentado `J→1`, `C→1`, `S→5`. A posição real, quando existe, **sempre ganha** — o fallback nunca a sobrescreve, e nada destrutivo é gravado nas linhas (`match_player_stats` permanece intacto).

### Observação

- `lane_role` indica **lane**, não posição — o fallback é uma **aproximação**; quando um `position_est` real chegar no enrich, ele passa à frente do fallback.

## [2.49.10] - 2026-12-22

### Novidades

- **Retratos de herói servidos primeiro do cache:** a lista de heróis fica no navegador (localStorage) como fonte de verdade entre visitas — quando o cache está presente e válido (mais de 100 heróis), a tela renderiza **imediatamente** do cache, sem bloquear a UI numa chamada de rede. O `GET /heroes` só é refeito em segundo plano quando o cache está ausente/inválido ou **mais velho que 30 dias** (a lista de heróis muda pouco). Falha no fetch (OpenDota 503/429 etc.) mantém o cache em silêncio, e um cache bom nunca é sobrescrito por uma resposta vazia/curta (mesmo guard de >100).

## [2.49.9] - 2026-12-22

### Correções

- **Heróis sem retrato na Análise de Partidas:** quando o OpenDota atingia o limite diário (429), o Worker devolvia `200 []` para `GET /heroes` e o navegador, entendendo como sucesso, **sobrescrevia a lista boa em cache com uma vazia** — sumindo os retratos em toda a tela. Agora o Worker **não serve 200 com array vazio**: se o upstream falhou (fetchHeroConstants devolve `{}`) ou o reshape não gera nada, responde `503 {error}`, e o cliente só guarda a lista quando ela vem completa (`array` com mais de 100 heróis; Dota tem ~120+). Em lista vazia/curta o navegador **preserva a lista em cache** e entra no caminho de falha da UI (degrade como hoje).

## [2.49.8] - 2026-12-22

### Correções

- **App quebrado por ordem de carregamento dos scripts:** a versão 2.49.7 injetava os scripts locais com `document.createElement('script')`, que são **async por padrão** — carregavam/executavam em paralelo e fora de ordem, deixando `js/app.js` rodar antes das dependências (`config.js`/`i18n.js`/`dom.js`) e o app **não inicializar** (erro de referência; telas em branco). A injeção agora marca `s.async = false` em cada script, então o navegador os executa **na ordem de inserção** (i18n → config → dom → model → app → router → features → app.js), como os `<script>` estáticos de antes. O `?v=` do cache-busting continua (fonte única `window.APP_V`) — só o mecanismo de carregamento foi corrigido. O teste `test/cache-busting-version.mjs` agora também falha se o loader perder o `async=false` (ordem não garantida), além de checar as versões/cache.

## [2.49.7] - 2026-12-22

### Correções

- **Cache do navegador (JS/CSS antigos) volta a quebrar de verdade:** a versão usada no `?v=` dos assets locais estava travada em `?v=2.49.1` no `index.html`, então após aquele release os URLs nunca mudavam — browsers que visitaram antes continuavam servindo `players.js`/`roles.js` antigos (em cache) e telas como Jogadores quebravam, mesmo com os arquivos no servidor já novos. Agora a versão é fonte única (`window.APP_V` definido num script inline no `<head>`) e o `?v=` de cada asset (CSS e scripts) é aplicado no carregamento a partir desse valor, que acompanha `APP_VERSION`. Corrige o bug para quem já tem a cópia velha em cache (o URL muda) e impede que volte a ficar preso no futuro. Um teste (`test/cache-busting-version.mjs`) falha se alguém volta a hard-codar um `?v=` literal nos tags ou editar a versão só num dos lugares.

## [2.49.6] - 2026-12-22

### Novidades

- **Quantidade de partidas por jogador (Jogadores):** cada card mostra quantas partidas do período (janela de 60 dias da retenção) e quantas delas já foram analisadas — e.g. `Partidas: 24 · analisadas: 9`. Os números vêm do D1 (GET /matches), contando uma partida quando qualquer conta resolvida daquele jogador aparece no `players[]`. Sem conta resolvida ou sem partidas na janela, o estado é neutro (“sem partidas”), nunca um “0” que pareça dado.
- **Botão “Atualizar e analisar” por jogador:** além de atualizar as partidas daquele jogador (mesmo caminho do “Atualizar”), dispara a análise das partidas ainda não analisadas dele, via POST /reviews em lotes de 5 (mesmo contrato e teto do botão Analisar). Mostra progresso e um resultado, e.g. `Atualizado: 3 partidas · análise pedida para 2. Posições aparecem em alguns minutos, no próximo refresh.` Respeita o limite diário do OpenDota: se bater 429, parar com mensagem clara — não trava nem entra em loop. Manual só (sem cron); idempotente — o Worker usa MAX e nunca rebaixa `has_parsed=1` → 0.

## [2.49.5] - 2026-12-22

### Novidades

- **Notas do servidor continuam visíveis sem o OpenDota (Roles):** se a busca local falhar (limite do OpenDota) a nota híbrida calculada no servidor **não desaparece** — cada posição mostra o número + classe do servidor, com confiança neutra (“—”, sem valor inventado). Radar/confiança/jogos continuam vindos de dados locais quando existem; sem nada, o estado neutro. O aviso discreto “use Recálculo” aparece só para contas que realmente não têm nota no servidor.
- **Número de partidas da nota por posição:** a tela Roles agora mostra, junto de cada nota, quantas partidas o servidor usou para calcular aquele valor (ex.: `2: 63 · 5 jogos`). Quando há nota do servidor, é esse número (não um recalculado local); quando só há dado local, continua o de antes. Jogadores sem dado ficam neutros (“nenhum”).


## [2.49.4] - 2026-12-22

### Novidades

- **Recalcular Notas funcionando:** corrige um erro que fazia o **Recalcular Notas** falhar com “não há coluna s.gpm” no servidor. A recomputação (`POST /ratings/recompute`) lia as colunas erradas (`gpm`/`xpm`) que não existem no banco (o correto é `gold_per_min`/`xp_per_min`); o `SELECT` agora faz o alias para `gpm`/`xpm`, preservando todo o cálculo de nota por posição.

## [2.49.3] - 2026-12-22

### Novidades

- **Lista de heróis servida pelo Worker (primeira visita / perfil novo):** o navegador não chama mais o OpenDota direto para `/heroes` (que retorna 429 em primeira visita e deixava os heróis sem nome/arte). O Worker responde `GET /heroes` com a mesma lista que o app espera (`id`, `name` = `npc_dota_hero_<slug>`, `localized_name`), reusando um único fetch do `constants/heroes` com cache Cloudflare de 24h. O cache local do navegador continua; se o Worker falhar, o app degrada exatamente como antes (sem crash).

## [2.49.2] - 2026-12-22

### Novidades

- **Cabecalho do card de Análise de Partidas à prova de 6º tile:** cada partida agora desenha as tiles de heróis **por lado** (uma linha Radiant, uma linha Dire), com **no máximo 5 por lado**. Um eventual 6º jogador num lado já não “encerra” numa linha nova lida como duplicado — os extras são descartados (com um `console.warn` em dev), sem mudar a deduplicação por (lado, slot) em que o jogador do grupo sempre vence.

## [2.49.1] - 2026-12-22

### Correções

- **Cache do navegador (JS/CSS antigos):** os arquivos locais (`css/app.css` e todos os `js/**`) agora são carregados com `?v=2.49.1` no `index.html`. Isso força o navegador a baixar a versão nova a cada release, evitando que um arquivo antigo em cache (por exemplo, o `match-review.js` anterior à correção do “Aleatório” duplicado) continue sendo executado. Não havia service worker; o problema era só cache HTTP.

## [2.49.0] - 2026-12-22

### Novidades

- **Notas por posição em Jogadores:** novo botão **Recalcular Notas** no cabeçalho da tela **Jogadores**. Ele recalcula no servidor o **rating híbrido** (65/35 Skill:WinRate, já calculado pelo Worker) e mostra em cada card a nota por posição (chips “1: 78 … 5: 65”), com a cor do nível (grau) e o número de partidas no detalhe. Se ainda não houver notas, aparece um aviso discreto “Sem notas ainda. Clique em Recalcular Notas.” Sem nota, o app não trava. Manual (não roda automaticamente ao carregar a página). Para jogadores com várias contas, usa a primeira conta resolvida que tenha nota.
- **Correção: “Aleatório” duplicado em Análise de Partidas:** uma partida agora renderiza **no máximo uma entrada por posição (lado + slot)**. Estranhos (jogadores de fora do grupo) que duplicassem um slot já ocupado por um jogador do grupo — ou outro estranho — são ignorados no desenho (em `rvMerge` e `rvLineup`), preferindo sempre o jogador do grupo com o retrato já guardado. Nenhum cache local é apagado: os retratos continuam sendo usados.

## [2.48.0] - 2026-12-22

### Novidades

- **Botão “Analisar” em Análise de Partidas:** além de **Atualizar**, a tela ganha um botão que **pede a análise** das 10 partidas mais recentes do histórico (D1) que ainda não foram processadas — manualmente, quando você quiser. Ele só dispara os pedidos: o OpenDota processa em segundo plano e as posições aparecem após alguns minutos, ao atualizar. Os pedidos são enviados em lotes de 5 (o Worker dispara até 5 análises por envio), sem tocar no fluxo do **Atualizar**, na paginação ou no enriquecimento já existentes.

## [2.47.0] - 2026-12-22

### Novidades

- **Rating híbrido calculado no servidor (Skill + vitórias):** a nota da aba **Jogadores** passa a ser uma combinação **65/35** entre o Skill (percentis por herói, 0–100) e a **taxa de vitória ajustada** (`winc = (vitórias + 5)/(jogos + 10)`), calculada no Worker a partir do histórico na D1. O `player_ratings` é recalculado de uma vez (`POST /ratings/recompute`) e lido por `GET /ratings`, com a versão da fórmula (`formula_version`) separando base antiga e nova. Se o servidor ainda não tiver a nota de uma conta, o app usa o cálculo local de antes, com um aviso discreto de “Recálculo”. Radar e confiança continuam calculados no navegador.
- **Parity full com o navegador:** o Skill do servidor usa o **mesmo** bench por herói (percentis), os mesmos pesos de posição (`COMP_W`) e a mesma média robusta, encolhimento bayesiano e escala do navegador — a nota é idêntica quando os mesmos jogos alimentam ambos. Partidas não analisadas (`has_parsed=0`) ou sem posição ficam fora tanto do Skill quanto da vitória, para não enviesar.

## [2.46.0] - 2026-12-22
- **Portraits de estranhos voltam aos cards da lista:** jogadores de fora do grupo (“Aleatório”) aparecem de novo em **Análise de Partidas** com o **portrait do herói** que escolheram. A identidade continua anônima: nenhum nome, Steam, avatar ou perfil; sem selo de posição. Novo banco `match_strangers` guarda **só** `match_id + player_slot + hero_id + lado` — **nunca** o `account_id` do estranho (privacidade). O resultado (Vitória/Derrota) continua vindo do `radiant_win` da partida.
- **Preenchimento dos 560 jogos anteriores:** um passe incremental (`--no-strangers` no `backfill-matches.mjs`) re-busca o detalhe das partidas já guardadas sem estranho (1 chamada `/matches/{id}` por partida, respeitando o limite do OpenDota) e grava os portraits.

## [2.45.0] - 2026-12-22

### Novidades
- **Estatísticas analisadas ganham detalhe sem gastar mais o limite do OpenDota:** quando a tela **Análise de Partidas** já busca o detalhe de cada replay para conferir posição e nível médio, esse detalhe — abates, mortes, assistências, ouro e XP por minuto, last hits, denies, dano, patrimônio, visão, stuns, participação em lutas, papéis de rota e posição — passa a ser reenviado ao histórico de partidas do grupo (`/matches`). A tela mostra quantas partidas ganharam estatísticas analisadas. Não há chamada extra ao OpenDota: só reenvia o que já foi baixado, e valores que faltam entram como vazios (nunca zeram o que já está analisado, pois o Worker preserva o valor guardado via `COALESCE` e o marcador de “replay analisado” só avança via `MAX`).
- **Análise de Partidas lê o histórico guardado (D1), não mais o OpenDota:** a lista de partidas agora vem do banco do Worker (`/matches`), que já guarda os últimos 14 dias do grupo. O OpenDota só é consultado para descobrir partidas novas ainda fora do histórico ou que ainda não foram analisadas — uma coisa por conta, só a lista. Partidas já guardadas e analisadas não são rebuscadas nem re-disparadas.
- **Paginação: “Carregar mais”:** a tela mostra as 30 partidas mais recentes primeiro e, ao tocar no botão **Carregar mais**, busca o próximo bloco de 30 sem recarregar a lista. Respeita `prefers-reduced-motion` e usa esqueletos de carregamento (SK) enquanto busca.
- **Nota de fidelidade:** enquanto o histórico vem do D1, os jogadores de fora do grupo (“Aleatório”) deixam de aparecer nos cards da lista (o banco guarda só contas do grupo); eles continuam dentro do relatório de cada partida e voltam à lista em uma próxima versão.

## [2.44.0] - 2026-12-22

### Novidades
- **Atualizar todas as partidas na tela de Jogadores:** um botão novo no cabeçalho da tela "Jogadores" busca as partidas ranqueadas recentes de todas as contas do grupo no OpenDota e as guarda no banco do Worker (a mesma tabela de partidas do `/matches`), com tudo o que já está disponível sem baixar cada replay. Assim o histórico compartilhado passa a ser preenchido por qualquer pessoa, não só pelo processo de carga inicial. Ao lado do botão aparece quando foi a última sincronização.
- **Atualização por jogador:** cada card de jogador ganhou um botão para atualizar as partidas só daquele jogador.
- **Uso seguro do limite do OpenDota:** a busca usa apenas a lista de partidas de cada conta (não baixa o detalhe de cada replay), respeita o limite diário — se restarem menos de 300 chamadas no dia, ela não é executada e informa o motivo — e, se o OpenDota responder "limite atingido" no meio do caminho, a busca é interrompida com uma mensagem clara em vez de continuar a gastar o limite. Re-executar não duplica partidas.

## [2.43.0] - 2026-12-22

### Novidades
- **Partidas guardadas no banco do Worker:** as partidas do grupo e as estatísticas de cada jogador (abates, mortes, assistências, ouro por minuto, dano, posição etc.) passam a ficar guardadas no banco D1, em vez de viverem só no navegador de quem atualizou a tela. Um envio antigo nunca apaga o que já foi analisado: os campos que chegam vazios mantêm o valor guardado e a marca de “replay analisado” só avança, nunca volta atrás. Uma regra de retenção de 365 dias remove o que é mais antigo que isso.
- **Nova API de partidas (`/matches`):** o Worker ganhou um endereço para guardar um lote de partidas (`POST /matches`) e para consultá-las por janela de dias (`GET /matches?days=1..365`, padrão 365) e por conta (`?account_id=`). É a base para os próximos passos do histórico compartilhado. Um `account_id` inválido devolve uma lista vazia em vez de vazar as partidas de todas as contas.

## [2.42.0] - 2026-12-22

### Novidades
- **Análise de Partidas sem depender do navegador:** quem pede a análise do replay ao OpenDota agora é o Worker, no envio do histórico, em vez de cada navegador. O app não dispara mais essa chamada a cada visita; a posição dos jogadores aparece na próxima atualização, quando a partida já está analisada. Isso reduz chamadas repetidas e evita rajadas quando várias pessoas abrem a tela ao mesmo tempo. O envio respeita um teto (até 5 análises por envio e um limite diário).

### Correções
- **Relatórios por herói mais confiáveis no banco:** a tabela `review_reports` (que guarda o relatório de cada partida por herói) agora grava também o **id numérico do herói** (`hero_id`), além do nome usado antes. Isso alinha o tipo com o resto do banco e permite cruzar os relatórios com os dados salvos dos jogadores. Se a consulta de heróis estiver fora do ar, o relatório continua funcionando normalmente pelo nome e o id é preenchido na próxima visita. Relatórios antigos ganham o id sozinhos.

## [2.41.1] - 2026-12-22

### Ajustes
- **Insígnias de rank com a medalha inteira:** as sete medalhas (Herald a Divine) foram extraídas de novo a partir da arte original do jogo, agora com o formato completo (asas, escudo e cauda inferior) e sem corte. O fundo foi recortado para transparente, então a medalha se funde com o card em vez de aparecer num quadrado escuro.

## [2.41.0] - 2026-12-07

### Novidades
- **Insígnia de rank com a medalha do jogo:** no lugar do hexágono com a letra e dos pontinhos, a insígnia agora mostra a **medalha** da faixa (Herald a Divine) e, acima dela, as **estrelas** de progresso (1 a 5), desenhadas como estrelas de verdade em vez de bolinhas. Vale para os cards da Análise de Partidas e para os perfis na página Jogadores, que usam o mesmo componente. Immortal continua mostrando a posição no leaderboard (sem estrelas), porque o jogo troca o desenho de Immortal a cada temporada.
- **Acessibilidade:** as estrelas seguem com nome no `aria-label` (“{n} de 5 estrelas”) e um `title` na insígnia com o rank completo (ex.: “Ancient 2”). Se a imagem da medalha não carregar, aparece uma letra de reserva na cor da faixa, sem quebrar o layout.

**Arquivos novos:** `img/ranks/` com as sete medalhas (`herald.png` … `divine.png`).

## [2.40.3] - 2026-12-07

### Correções
- **Jogador duplicado nos cards da Análise de Partidas:** quando o casamento por herói pegava a linha errada em `/matches`, o loop de posições criava um slot de fora (id negativo) para um jogador do grupo que já tinha a linha real no mesmo lado — mesmo herói, mesma posição. Como cada conta tem chave própria, o clone sobrevivia a toda mesclagem e continuava aparecendo. Agora: (1) o loop não cria o slot de fora quando o herói já está ocupado por um jogador do grupo no mesmo lado; (2) a mesclagem (`rvMerge`) descarta os clones já guardados no navegador, então o histórico local se corrige sozinho ao carregar a página. Os registros duplicados do banco (7 linhas em `review_players`) foram removidos à parte.

## [2.40.2] - 2026-12-07

### Novidades
- **Ícones de posição na Análise de Partidas:** o selo de posição nos cards de cada partida e no painel “Por posição” agora mostra o ícone da função (espada = Carry, arco = Mid, escudo = Offlane, chama = Suporte 4, faíscas = Suporte 5) junto do número 1–5. Cada ícone usa a cor da posição (as mesmas `--p1`–`--p5` do restante do app) e reaproveita o mesmo componente nos dois lugares, então o encaixe é consistente em todos os cards que têm a posição.
- **Acessibilidade:** o selo mantém o nome da posição no `title`/`aria-label` (“Pos 1 · Carry”) e o ícone fica marcado como decorativo, já que o texto continua ao lado no painel e no tooltip.

## [2.40.1] - 2026-12-07

### Correções
- **Análise de Partidas:** a posição de cada jogador voltou a aparecer no retrato do herói nos cards (selo colorido com o número 1–5 no canto superior esquerdo). O dado já ficava salvo no histórico do grupo e usado para ordenar os cards e no painel “Por posição”, mas o selo deixou de ser desenhado na refatoração do frontend (v2.40.0).

## [2.40.0] - 2026-12-07

### Novidades
- **Análise de Partidas mais rápida:** o Worker agora guarda se uma partida já foi analisada pelo OpenDota (`has_parsed` na tabela `review_matches`). O app não busca mais os detalhes (`/matches/{id}`) de partidas que já estão completas, reduzindo as chamadas ao OpenDota. A posição dos jogadores e os heróis continuam aparecendo normalmente — só não são baixados de novo a cada visita.

### Refatorações
- **Worker reorganizado:** o código do Worker saiu de `worker/steam-proxy.js` (arquivo único) para `worker/src/` com as rotas separadas (`routes/players.js`, `reviews.js`, `plan.js`, `duos.js` etc.), infraestrutura (`infrastructure/cors.js`, `database.js`) e bibliotecas (`lib/anthropic.js`, `dota2ai-api.js` etc.).
- **Frontend modularizado:** `js/app.js` (monólito de 2.625 linhas) foi dividido em `js/core/` (`i18n.js`, `config.js`, `dom.js`, `model.js`, `app.js`, `router.js`) e `js/features/` (`roles.js`, `draft.js`, `match-review.js`, `players.js`, `usage.js`). A ordem de carregamento dos scripts em `index.html` continua a mesma e o app funciona sem build.
- **CI integrada:** o deploy do Worker agora roda `npm test` (teste de paridade de rotas) e uma checagem de sintaxe antes de publicar. O Worker ganhou `worker/package.json` (name `dota-worker`, engine `node>=18`).
- **CLAUDE.md atualizado:** agora reflete a estrutura atual do projeto, as localizações corretas de `APP_VERSION` e `SK()`, e inclui uma seção sobre o banco de dados D1.
- **Schema visual atualizado:** `docs/schema.drawio` agora inclui a coluna `has_parsed` em `review_matches`.

## [2.39.3] - 2026-12-05

### Ajustes
- **Assistente de Seleção sem marcação de banidos:** o botão "Marcar um herói banido" e as fotos dos banidos saíram do card de picks e do painel do inimigo. Bans marcados antes são descartados. Com o espaço livre, os 10 picks ficam maiores no card suspenso (70 × 39 em 1366 px, antes 55 × 31).

## [2.39.2] - 2026-12-05

### Correções
- **Assistente de Seleção:** no computador, os 10 picks do card suspenso voltam a caber sem cortar o último. Os retratos encolhem conforme o espaço (até 80 × 45), todos no mesmo tamanho. Em telas entre 701 e 1200 px, os botões descem para uma segunda linha para sobrar espaço aos heróis. No celular o card continua rolando para os lados.

## [2.39.1] - 2026-12-05

### Ajustes
- **Análise de Partidas:** a posição de cada jogador agora aparece como um contorno na cor da posição em volta da foto de perfil da Steam, no lugar do número. Quem é de fora do grupo tem o ícone genérico com o mesmo contorno. O retrato do herói fica inteiro, sem nada por cima. No celular, os cards mostram só a foto, sem o nome, para os cinco heróis caberem inteiros.
- **Cards em telas médias:** entre 701 e 1360 px de largura, os cards da Análise de Partidas ficavam desalinhados, com o horário por cima do botão Relatório. Agora o resultado, o nível e o horário ficam numa linha e os heróis embaixo.
- **Assistente de Seleção:** os heróis no card de picks suspenso têm agora o mesmo tamanho dos retratos da Análise de Partidas (80 × 45 no computador, 58 × 33 no celular). Quando não cabem todos, o card rola para os lados.

## [2.39.0] - 2026-12-04

### Novidades
- **Análise de Partidas com visual novo:** o resumo do período agora tem três painéis. O primeiro mostra o aproveitamento num anel, as vitórias e derrotas, as últimas 10 partidas (V/D) e a sequência atual. O segundo mostra o aproveitamento do grupo em cada posição (1 a 5), e o terceiro, os 4 heróis mais jogados com o aproveitamento de cada um. Os painéis respeitam o filtro de contas.
- **Cards das partidas redesenhados:** cada jogador aparece com o retrato do herói maior, a posição no canto, o avatar sobreposto e o nome embaixo (ou "Aleatório"). O card mostra também o lado (Radiant ou Dire), e cada dia mostra o placar de vitórias e derrotas.

## [2.38.0] - 2026-12-04

### Novidades
- **Jogadores em ordem de posição na Análise de Partidas:** nas partidas que o OpenDota já analisou, os jogadores de cada card aparecem na ordem das posições, do 1 ao 5. As partidas ainda sem análise mantêm a ordem de antes. As abas do relatório da partida seguem a mesma ordem.
- **Quem jogou com o grupo sem ser do grupo:** quando o time teve jogadores aleatórios, eles aparecem no card com um ícone genérico de perfil, o herói que usaram e a posição. O app não guarda a conta dessas pessoas, só o herói, o lado e a posição. As partidas já salvas ganham esses jogadores aos poucos, até 10 por clique em Atualizar.

## [2.37.0] - 2026-12-04

### Novidades
- **Posição de cada conta na Análise de Partidas:** sob o ícone do herói, cada jogador do grupo mostra a posição em que jogou (1–5, na cor da posição), estimada pelo OpenDota. Para partidas que o OpenDota ainda não analisou, o app confere o `od_data`, pede a análise (`POST /request`) e a posição aparece na próxima visita.

## [2.36.0] - 2026-12-04

### Novidades
- **Chance de vitória pela composição:** na seleção concluída, uma barra acima dos times mostra a chance estimada de cada time. Ela soma a força de cada herói no lado dele, a sinergia dos pares e os confrontos.
- **"?" na posição do inimigo:** quando não dá para saber com segurança onde um herói do inimigo vai jogar (por exemplo, dois heróis que só jogam de carry), o card mostra "?" no lugar do número.

### Ajustes
- **Vantagem mais clara ao passar o mouse:** os outros cards mostram os valores do ponto de vista do herói em foco. Nos inimigos aparece "vantagem" ou "desvantagem" dele contra aquele herói, e nos aliados "combina" ou "não combina". A legenda abaixo dos times explica o que o verde e o vermelho significam.

### Correções
- **Sinergia indisponível:** a consulta ao OpenDota Explorer falhava sempre. Agora o Worker coleta partidas ranqueadas All Pick do OpenDota a cada minuto e calcula a sinergia e a vantagem por lado. Nas primeiras horas, enquanto junta as 2.000 partidas mínimas, a tela mostra quantas já foram coletadas e usa os confrontos gerais.

## [2.35.1] - 2026-12-04

### Correções
- **Roles Assistant:** "Calcular posições" voltava a falhar com a mensagem "O cálculo falhou: t is not a function", e a seção Dados recentes não aparecia, quando algum jogador selecionado estava sem rank no OpenDota (ou era Immortal com posição no ranking). O cálculo e os Dados recentes voltam a funcionar, e o card mostra "Sem rank" para esse jogador.

## [2.35.0] - 2026-12-04

### Novidades
- **Assistente de Seleção, passo 1: lado do mapa.** Antes dos jogadores, você informa se seu time está de Radiant ou de Dire. O lado aparece no painel do seu time e pode ser trocado no passo dos jogadores. Recomeçar a seleção pergunta o lado de novo.
- **Sinergia e counter na seleção concluída.** Cada herói mostra a sinergia média com os aliados e o counter médio contra o inimigo, em pontos percentuais de vitória. Passe o mouse (ou toque) em um herói para ver, nos cards dos outros, a sinergia e o counter com ele. Os números vêm das partidas públicas da última semana do OpenDota, com cada herói do lado em que está na partida. Se o OpenDota não responder, os counters usam os confrontos gerais e a sinergia avisa que está indisponível.
- **Plano de jogo com o lado.** O plano leva em conta o lado do seu time e, ao citar a safe lane ou a offlane, indica entre parênteses se é o top ou o bot.
- **Animação ao gerar o plano de jogo.** Enquanto o Claude escreve, os blocos de carregamento brilham. Quando o plano chega, as partes entram uma de cada vez.

## [2.34.1] - 2026-12-04

### Correções
- **Plano de jogo:** quando a API da Anthropic recusa o pedido (erro 400), o Worker tenta de novo sozinho de formas mais simples antes de desistir: primeiro sem o fallback automático de modelo e, depois, pedindo o plano só pelas instruções. Se ainda assim falhar, a mensagem de erro mostra o motivo dado pela API, e não só o código.

## [2.34.0] - 2026-12-04

### Novidades
- **Plano de jogo no Assistente de Seleção:** quando a seleção termina, aparece abaixo dos times um plano curto para a partida, escrito pelo Claude: o plano geral do time, como vencer, a maior ameaça do inimigo e, para cada posição, a função principal na partida com até 3 dicas. Ele leva em conta os 10 heróis, as posições, a faixa de rank do time, quantas partidas cada um tem com o herói e os confrontos de rota do dota2.ai.
- Para gerar, segure **Gerar plano de jogo** até a barra encher. O plano fica salvo para o grupo: quem abrir a mesma seleção vê o plano pronto, sem gastar de novo. O texto sai no idioma escolhido no app.
- Os planos usam os créditos da organização do grupo na Anthropic, com um teto de 30 planos novos por dia. Enquanto a chave não estiver no Worker, o app avisa que o plano ainda não foi configurado.

## [2.33.4] - 2026-12-04

### Correções
- **Dados recentes:** ao trocar a conta Steam de um jogador depois de calcular, o card dele vira um bloco de carregamento na hora e mostra os dados da conta nova quando chegam. Se uma busca antiga terminar depois da nova, ela é descartada e não sobrescreve mais o resultado.
- **Calcular posições:** a rolagem suave até a composição sugerida volta a começar no clique. Enquanto os dados carregam, a composição fica parada no lugar, mesmo quando a barra de progresso ou os avisos acima dela mudam de tamanho. Trocar a conta de um jogador recalcula sem mover a tela.
- Se o cálculo falhar no meio, a barra de progresso some e aparece uma mensagem de erro, em vez de o botão ficar preso em "Calculando…".

## [2.33.3] - 2026-12-04

### Ajustes
- Assistente de Seleção: no painel **Seu time** da seleção concluída, cada posição mostra a conta Steam (avatar e apelido) como texto fixo, sem a lista de seleção, já que as posições estão definidas. A lista aparece só no passo de escolher os jogadores (ou pelo botão Jogadores). O painel do inimigo esconde a linha de banidos quando não há nenhum.
- As contas nunca mais aparecem com o nome do jogador: sem o apelido da Steam, aparecem com o nome do link do perfil ou com o Friend ID.

## [2.33.2] - 2026-12-04

### Correções
- Assistente de Funções: ao clicar em **Calcular posições**, a tela agora rola uma vez só, direto para a composição sugerida, depois que os dados aparecem. Antes ela rolava, os cards mudavam de tamanho e a tela fazia um segundo ajuste.

## [2.33.1] - 2026-12-04

### Ajustes
- Assistente de Seleção: o card de picks suspenso ficou bem menor, com uma linha só. As fotos dos heróis ficaram maiores, e saíram os textos da vez, "Round 1 · 2 + 2", "Pick" e "Banidos". Agora cada round é marcado por um número, a vaga atual pulsa na cor do time e o ban aparece como um ícone. Jogadores, Desfazer e Recomeçar viraram botões só de ícone, com o nome ao passar o mouse.

## [2.33.0] - 2026-12-04

### Novidades
- Assistente de Funções: ao clicar em **Calcular posições** (ou **Atualizar**), a tela rola suavemente até a composição sugerida, no computador e no celular. Com animações reduzidas no sistema, ela vai direto, sem animação.
- Assistente de Seleção: cada posição agora mostra a conta Steam (apelido da conta), e não o nome do jogador. Quem tem mais de uma conta escolhe qual está jogando, e as sugestões usam os heróis e o rank dessa conta. Vindo do Assistente de Funções, a conta usada no cálculo já vem escolhida. A opção **Outro** continua.
- Assistente de Seleção: na seleção concluída, os heróis do inimigo aparecem na posição mais provável (Pos 1 a 5), estimada pelas lanes em que cada herói é jogado hoje (OpenDota) e pelos papéis de core ou suporte, e não mais na ordem em que foram escolhidos.

## [2.31.1] - 2026-12-04

### Ajustes
- As transições entre telas e entre os passos do Assistente de Seleção ficaram mais lentas e perceptíveis: a tela antiga sai em 0,3 s e a nova entra em 0,6 s.

## [2.31.0] - 2026-12-04

### Novidades
- Transições animadas ao trocar de tela no app, inclusive ao segurar **Escolher composição** e passar do Assistente de Funções para o Assistente de Seleção.
- Assistente de Seleção: a troca de passo também é animada, e cada passo mostra só a sua seção. Na vez do seu time, aparecem só as sugestões, com **Escolher outro herói** para abrir a lista completa. Na vez do inimigo, aparece só a lista de heróis. O card de picks continua suspenso embaixo em todos os passos.
- O card de picks ganhou os bans (**+ Ban**, um herói por vez) e o botão **Jogadores**, para trocar quem joga em cada posição no meio da seleção.
- Com animações reduzidas no sistema, as trocas são instantâneas.

## [2.30.1] - 2026-12-04

### Ajustes
- Assistente de Seleção: o seletor **Adicionar para (Seu time / Inimigo)** saiu do card de picks, porque o próprio fluxo define para qual time vai cada herói. O card mostra o round, de quem é a vez e quantos heróis faltam, também no celular.

## [2.30.0] - 2026-12-04

### Novidades
- Assistente de Seleção segue o passo a passo da seleção, com a seção do passo atual sempre no topo da tela:
  1. Se faltar definir quem joga em alguma posição, a escolha dos jogadores vem primeiro.
  2. Na vez do seu time, aparecem os **Melhores picks por posição**.
  3. Depois dos picks do seu time no round, o app passa para o inimigo e mostra a lista de heróis para marcar os picks dele.
  Os passos 2 e 3 se repetem nos 3 rounds.
- O card com os picks dos dois times agora fica suspenso na parte inferior da tela até o fim da seleção, com Desfazer, Recomeçar e para qual time vai o próximo herói.
- Os seletores de jogador ganharam a opção **Outro**, para quem é de fora do grupo e completa o time de 5. Ela substitui "Sem jogador".

## [2.29.0] - 2026-12-04

### Mudanças
- Assistente de Seleção: a seção **Sugestões de ban** saiu, porque hoje cada jogador já pré-define 4 heróis para banir antes de entrar na partida. Os bans ainda podem ser marcados pelo botão **+ Ban** para tirar esses heróis das recomendações.
- Assistente de Funções: o botão **Escolher composição** agora fica à direita do **Copiar**.

## [2.28.0] - 2026-12-04

### Novidades
- Assistente de Seleção: a lista de heróis agora fica no topo da tela, logo abaixo de um card fixo que acompanha a rolagem. O card mostra a vez, para qual time vai o próximo herói, Desfazer, Recomeçar, os picks dos dois times em cada round e a busca de heróis. Não é mais preciso rolar até o fim da página para escolher um herói, no computador e no celular.
- Ao adicionar um herói, a página fica na mesma posição em vez de pular.

## [2.27.2] - 2026-12-04

### Correções
- **Seletor de jogador no Assistente de Seleção:** ao tocar no seletor de jogador de uma posição, a lista abria e fechava na hora, porque o toque também marcava a posição do próximo pick e redesenhava a tela. Agora só a área do herói ("Toque para escolher") marca a posição, e o seletor funciona normalmente, no computador e no celular.

## [2.27.1] - 2026-12-04

### Mudanças
- **Assistente de Seleção só com Ranked All Pick:** o Captains Mode saiu, porque o grupo quase não joga esse modo. A escolha de first pick também saiu.
- A seleção agora segue os 3 rounds do Ranked All Pick: cada time escolhe 2, 2 e 1 heróis, os dois ao mesmo tempo. No topo, **Adicionar para** indica se o próximo herói vai para o seu time ou para o inimigo, com quantos picks faltam a cada um no round. Os heróis do inimigo podem ser adicionados quando o round termina e eles aparecem no jogo.
- Antes do primeiro pick, a tela mostra sugestões para a votação de bans, sem os heróis que o seu time deve querer pegar.

## [2.27.0] - 2026-12-04

### Novidades
- **Assistente de Seleção (Draft Assistant):** menu novo que indica os melhores heróis para cada posição durante a seleção. Escolha o modo (**Ranked All Pick** ou **Captains Mode**) e quem tem o first pick, e adicione cada herói escolhido ou banido pelo seu time e pelo inimigo, na ordem de rounds do Dota. A cada escolha, as indicações são refeitas.
- As indicações somam a força do herói na faixa de rank do time, a vantagem contra os heróis inimigos, o equilíbrio do time, os heróis que cada jogador mais joga e vence e o encaixe na posição. Passe o mouse ou segure um card para ver a conta.
- Na vez do seu time, o bloco **Peguem agora** mostra os picks do round. No Captains Mode, a vez de banir mostra sugestões de ban.
- **Escolher composição:** no Assistente de Funções, ao lado de **Copiar**, um botão novo leva a composição sugerida para o Assistente de Seleção. Para não apagar uma seleção em andamento por engano, é preciso segurar o botão até a barra encher.
- Pelo menu, o Assistente de Seleção abre com a última seleção; a composição também pode ser montada à mão, escolhendo o jogador de cada posição.
- No celular, o menu inferior ganhou o item **Seleção**.

## [2.26.0] - 2026-12-04

### Novidades
- **Status do Dota 2 no rodapé:** acima da lista de serviços, um bloco mostra se o Dota 2 está **Online**, **Lento**, **Com problemas** ou **Fora do ar**. O app consulta o Game Coordinator (o servidor que forma as partidas) pela API oficial da Valve, a cada 5 minutos. Passe o mouse para ver o horário da última verificação.

### Removido
- A Steam saiu da lista de serviços do rodapé. Ela continua sendo usada para nomes e fotos dos perfis e aparece na tela de **Consumo**.
- **STRATZ fora do app:** o STRATZ recusa todas as consultas do servidor do grupo ("You can only use one Steam Account."), então ele saiu por enquanto. O OpenDota passa a ser a única fonte das estatísticas.
- Em **Configurações**, a opção **Fonte dos dados** saiu.
- Em **Jogadores**, os campos de token do STRATZ e o selo "STRATZ ativo / Só OpenDota" saíram dos cards.
- O STRATZ saiu do status dos serviços no rodapé, da tela de **Uso**, do link de perfil nos cards de jogador e dos textos de ajuda e de **Como funciona**.
- O Worker não tem mais as rotas `/stratz` e `/tokens`. Os tokens já salvos continuam guardados, criptografados, no banco, mas não são mais usados.

## [2.25.8] - 2026-12-04

### Correções
- **Ícones dos heróis no Match Review:** o ícone do herói abaixo de cada jogador aparecia cortado pela borda do card. Agora ele aparece inteiro, no computador e no celular.

## [2.25.7] - 2026-12-04

### Mudanças
- **Rodapé mais limpo:** o texto "Estatísticas: OpenDota. Nomes e IDs: Steam." saiu do rodapé, no computador, no celular e no menu Mais. A versão do app continua aparecendo.

## [2.25.6] - 2026-12-04

### Correções
- **STRATZ voltando a responder:** o aviso "STRATZ respondeu 403 sem JSON" não era a proteção anti-bot. O STRATZ passou a recusar qualquer consulta quando o mesmo servidor usa tokens de contas Steam diferentes ("You can only use one Steam Account."), e o Worker usava um token por jogador. Agora todas as consultas usam um único token do grupo (o secret `STRATZ_TOKEN` ou, sem ele, o token salvo há mais tempo).
- Quando o STRATZ recusa o servidor por esse motivo, a mensagem diz isso com clareza e o app vai direto ao OpenDota para os outros jogadores.

### Mudanças
- **Aviso mais discreto:** se o STRATZ falhar mas o OpenDota trouxer os dados de todos, a mensagem aparece em cinza ("Dados atualizados pelo OpenDota. O STRATZ não respondeu: …"), sem a cor de erro. A cor de erro fica para quando algum jogador ficar sem dados.

## [2.25.5] - 2026-12-04

### Mudanças
- **Gerenciar jogadores sem aviso repetido:** ao vetar ou liberar uma posição, trocar ou remover uma conta, o texto amarelo "Clique em Salvar para confirmar" não aparece mais. O selo **Não salvo** e o botão **Salvar** já indicam que há alterações pendentes.
- Ao salvar, o texto verde "Salvo para todos" também saiu. O card continua piscando para confirmar que foi salvo.
- O aviso de que a conta também está cadastrada em outro jogador continua aparecendo, agora sem o "Clique em Salvar".

## [2.25.4] - 2026-12-04

### Mudanças
- **Selos das classes com acabamento novo:** S agora é um diamante, com facetas em branco, azul-gelo e lilás e um brilho que passa de tempos em tempos. A tem o mesmo estilo sólido, em ouro metálico. B (dourado) e C (prata) ganharam bordas metálicas. D passou a ter o mesmo desenho de C, em cobre. F continua tracejado.
- Com a opção do sistema de reduzir movimento, o brilho dos selos S e A fica parado.

## [2.25.3] - 2026-12-04

### Mudanças
- **Classes S–F fáceis de distinguir:** cada classe ganhou um selo com estilo próprio, além da cor. S é amarelo sólido com brilho, A é branco sólido, B tem contorno amarelo, C tem contorno prata, D é cinza chapado e F é tracejado. Nenhuma delas usa as cores das posições.
- **Pontuação por jogador e posição mais limpa:** as células agora têm fundo neutro, que clareia conforme a nota. Só as posições escolhidas aparecem coloridas, na cor da posição.
- **Estrela na maior nota de cada posição:** uma estrela marca quem tem a maior nota em cada posição. Quem vetou a posição fica de fora: se o maior rating está vetado, a estrela vai para o segundo, e assim por diante. A colocação "no grupo" da dica também passou a ignorar quem vetou.

## [2.25.2] - 2026-12-04

### Mudanças
- **Botão Copiar mostra "Copiado":** enquanto a animação com o check roda, o texto do botão muda para **Copiado** (em inglês, **Copied**) e depois volta para **Copiar**. O botão não muda de largura na troca.
- **Cores das classes S–F sem confusão com as posições:** as classes passaram a usar uma escala do dourado ao cinza (S dourado brilhante, A dourado, B creme, C prata, D cinza, F cinza escuro). Antes, B, C e D usavam o mesmo verde, azul e roxo das posições 4, 2 e 5. Na pontuação por jogador e posição, agora só as posições escolhidas aparecem coloridas, na cor da posição. A mudança vale para todo o app: cards da composição, painel do time, barras de rating, dados recentes e a escala nas configurações.

## [2.25.1] - 2026-12-04

### Mudanças
- **Botão Copiar com confirmação no próprio botão:** ao clicar em **Copiar**, o botão pulsa, fica verde e desenha um check, no lugar do texto "Copiado". Depois de pouco mais de um segundo ele volta ao normal e pode ser clicado de novo.
- Com a opção do sistema de reduzir movimento, o botão só troca para o check, sem pulso.

## [2.25.0] - 2026-12-04

### Mudanças
- **Alternativas próximas selecionáveis:** clique (ou toque) em uma alternativa para usá-la como composição sugerida. Os cards de posição, o Skill médio do time (com a animação), a sinergia das duplas e a pontuação por jogador e posição são atualizados na hora.
- **A composição anterior vai para a lista:** quem estava na tela passa a aparecer entre as alternativas próximas, e quem muda e a diferença em pontos são recalculados em relação à nova composição. Alternativas melhores que a atual aparecem com sinal de mais, em verde, e a de maior pontuação ganha o selo "melhor pontuação".
- **Botão Copiar:** o antigo **Copiar para o Discord** agora se chama só **Copiar** e copia uma posição por linha, no formato `Carry - Nome`, `Mid - Nome`, `Off - Nome`, `Sup 4 - Nome` e `Sup 5 - Nome`. O texto copiado é sempre o da composição que está na tela, inclusive depois de escolher uma alternativa.
- Ao trocar a composição, o botão **Confirmar composição** volta a valer para a nova escolha.

## [2.24.0] - 2026-12-04

### Mudanças
- **Resultado do Assistente de Funções redesenhado:** tudo o que aparece abaixo da composição sugerida ganhou o mesmo acabamento dos cards de posição e de jogador, com superfícies em gradiente, cantos arredondados e brilho na cor da classe.
- **Painel do time:** o Skill médio do time agora fica num painel próprio, com número grande que conta até o valor, selo da classe e barra com os divisores de patamar. Os botões **Copiar para o Discord** e **Confirmar composição** ganharam ícones e, no celular, ocupam a largura toda.
- **Sinergia das duplas em cards:** safe lane (Pos 1 + 5) e off lane (Pos 3 + 4) aparecem em cards separados, com a taxa de vitórias em destaque, a indicação "boa" ou "fraca" em texto e uma barra com a marca de 50%.
- **Alternativas próximas mais claras:** cada alternativa mostra só quem muda, de qual posição para qual (por exemplo, Henrique 2 → 3), e quanto perde em pontos por jogador.
- **Pontuação por jogador e posição:** as células passaram a ser blocos arredondados tingidos pela cor da classe, a posição escolhida brilha na cor da posição e, no celular, o nome do jogador fica fixo ao rolar a tabela para o lado.
- **Dados recentes:** os cards de cada jogador ganharam avatar, links em formato de botão, resumo em selos (partidas, avaliadas, % de vitórias), tabela de posições com faixa colorida, barrinha de Skill e estrela na melhor posição, e radar com preenchimento em gradiente.
- Com a opção do sistema de reduzir movimento, nada disso é animado.

## [2.23.0] - 2026-12-04

### Mudanças
- **Sequência de derrotas nos cards:** o Assistente de Funções agora mostra também quando a conta selecionada no card perdeu 2 ou mais partidas seguidas. No lugar do foguinho aparece uma nuvem de tempestade com o número de derrotas, no mesmo lugar à direita das preferências de posição.
- **Tempestade que piora com a sequência:** 2 derrotas deixam a nuvem cinza; 3 e 4, azul; 5 e 6, índigo com raio amarelo; 7 a 9, violeta; 10 ou mais, roxo elétrico com brilho forte. O raio pisca mais rápido nas sequências longas.
- **Borda de tempestade:** ao passar o mouse e enquanto o card estiver selecionado, o contorno gira no sentido contrário ao do fogo e solta clarões de relâmpago de tempos em tempos.
- A sequência de derrotas usa a mesma consulta ao OpenDota da sequência de vitórias, sem chamadas extras, e segue o ajuste **só ranqueadas**. Na primeira abertura depois da atualização, as sequências são consultadas de novo uma vez.
- Com a opção do sistema de reduzir movimento, a nuvem e a borda aparecem paradas.

## [2.22.0] - 2026-12-04

### Mudanças
- **Celular com menu embaixo:** em telas de até 700 px, o menu de texto apertado no topo deu lugar a uma barra fixa na parte de baixo, com ícone e nome: **Funções**, **Análise**, **Jogadores**, **Config.** e **Mais**. Fica ao alcance do polegar e mostra claramente em que tela você está.
- **Folha "Mais":** o botão **Mais** abre um painel que sobe da parte de baixo com **Consumo**, **Sobre**, o status dos serviços e a versão do app. Fecha tocando fora, no X ou com Esc.
- **Cabeçalho compacto no celular:** o topo mostra o logo, o nome Dota Tools e o seletor PT-BR | EN na mesma linha, sem a faixa extra acima do título.
- **Configurações no celular:** os interruptores ficam à direita do texto, maiores e fáceis de tocar com o polegar. Fonte dos dados, período e máximo de partidas viraram linhas com o nome à esquerda e a escolha à direita.
- **Barra de ações do Assistente de Funções mais baixa no celular:** contador, **Limpar** e **Atualizar** (só com ícone) e **Calcular posições** cabem numa linha só, deixando mais espaço para os cards dos jogadores.
- **Filtro de contas da Análise de Partidas no celular:** as contas ficam numa linha que rola para o lado, em vez de ocupar várias linhas antes da lista de partidas.
- O computador e telas a partir de 701 px continuam iguais.

## [2.21.0] - 2026-12-04

### Mudanças
- **Telas alinhadas:** ao trocar de tela, o conteúdo não pula mais para o lado. Antes, telas longas como o Assistente de Funções ganhavam barra de rolagem e ficavam alguns pixels deslocadas em relação às telas curtas; agora o espaço da barra fica sempre reservado.
- **Configurações mais enxutas:** as seções **Validação do modelo** e **Como a nota é calculada** saíram. A explicação completa do cálculo continua na tela **Sobre**.
- **Idioma no fim das Configurações:** a seção de idioma agora é a última da tela. O seletor PT-BR | EN no canto superior direito continua no mesmo lugar.

## [2.20.0] - 2026-12-04

### Mudanças
- **Gerar para todos virou um card ao lado dos jogadores:** no relatório da partida, o texto "N jogadores ainda sem relatório…" saiu. No lugar, aparece um card **Gerar para todos** do mesmo tamanho das abas dos jogadores, mostrando quantos ainda estão sem relatório.
- **Segure para confirmar:** para não gastar análises do dota2.ai com um clique sem querer, é preciso segurar o card (mouse, dedo no celular, Enter ou Espaço) até a barra encher (cerca de 1 segundo). Soltar antes cancela e o card avisa para segurar até completar.

## [2.19.1] - 2026-12-04

### Mudanças
- **Botão de gerar relatório mais visível:** quando o jogador ainda não tem relatório, aparece um destaque com o botão **Gerar relatório** em gradiente, com ícone e brilho ao passar o mouse. O botão **Gerar para todos** ganhou o mesmo visual. No celular, o botão ocupa a largura toda.

### Correções
- Nos itens de **O que foi bem** e **O que mudar**, o quadro com o número (por exemplo, 30:44 "BKB first usable") agora tem sempre a mesma largura, então o texto ao lado começa sempre na mesma posição.

## [2.19.0] - 2026-12-04

### Mudanças
- **Relatório da partida mais fácil de navegar:** os jogadores do grupo na partida aparecem lado a lado no topo, cada um com herói e situação do relatório (Pronto, Gerando, Na fila, Sem relatório). Basta tocar em um jogador para ver as estatísticas e o relatório dele, sem rolar a página até o fim.
- Só o jogador escolhido fica aberto, então gerar o relatório para todos não deixa mais a página enorme. As abas mostram o andamento de cada um enquanto os relatórios são gerados.
- O app lembra o último jogador que você abriu e abre nele nas próximas partidas. Sem escolha salva, abre na primeira conta marcada no filtro da Análise de Partidas.
- No computador, as setas do teclado trocam de jogador.

## [2.18.0] - 2026-12-04

### Mudanças
- **Menus e títulos em português:** no PT-BR, as telas agora se chamam **Assistente de Funções**, **Análise de Partidas**, **Configurações**, **Jogadores**, **Consumo** e **Sobre**. No inglês, continuam Roles Assistant, Match Review, Settings, Players, Usage e About. Os textos que citam essas telas acompanham o idioma. O nome do app, Dota Tools, não muda.
- No celular, o menu mostra versões curtas (Funções, Análise, Config., Jogadores, Consumo, Sobre) e continua cabendo na tela de 360 px sem rolar.
- **Seletor de idioma no canto superior direito:** o PT-BR | EN saiu do rodapé do menu e agora fica no topo da página, à direita, em todas as telas. No celular, aparece logo abaixo do menu.
- **Bandeiras em cada idioma:** a do Brasil para PT-BR e a dos Estados Unidos para EN, ao lado da sigla. O idioma escolhido fica destacado.
- A opção em **Configurações → Idioma** continua disponível.
- Duas mensagens do Worker passaram a citar os novos nomes (Análise de Partidas e Jogadores). Com o Worker anterior, as mensagens antigas continuam aparecendo normalmente.

## [2.17.0] - 2026-12-04

### Novo
- **App em português ou inglês:** escolha o idioma em **Ajustes → Idioma** ou no seletor **PT-BR | EN** no rodapé do menu (no celular, no fim da página). O português continua sendo o padrão, e a escolha fica salva neste navegador.
- A troca vale na hora para todas as telas: menu, Roles Assistant, Match Review, Ajustes, Gerenciar jogadores, Usage e Sobre, incluindo avisos, mensagens de erro (também as que vêm do Worker), datas e números.
- Termos técnicos do Dota ficam em inglês nos dois idiomas: Carry, Mid, Offlane, Core, GPM, XPM, MMR, Skill Rating, nomes de rank e de heróis, além dos nomes Dota Tools, Roles Assistant, Match Review e Usage. Os relatórios do dota2.ai continuam em inglês.

### Mudanças
- **O menu Draft agora se chama Roles Assistant.** O nome Draft fica reservado para uma futura seção de ajuda na escolha de heróis. Os textos que falavam em "Draft" passaram a dizer Roles Assistant, e links antigos para `#draft` continuam abrindo a tela.

## [2.16.0] - 2026-12-04

### Mudanças
- **O app agora se chama Dota Tools.** A ideia é reunir várias ferramentas para ajudar o grupo no Dota. O Roles Assistant continua com o mesmo nome, como uma das ferramentas.
- **Logo novo:** um hexágono escuro com contorno vermelho e, dentro, um ponto central ligado a cinco pontos nas cores das posições 1 a 5. Ele representa o app como central que conecta as ferramentas do grupo. O mesmo desenho virou o ícone da aba do navegador.
- O endereço do app e os dados salvos no navegador não mudam.

## [2.15.0] - 2026-12-04

### Mudanças
- **Gerenciar jogadores mais limpo:** cada jogador agora aparece como um card recolhido, no mesmo visual dos cards do Draft, com o resumo do que importa: avatares das contas, quantas contas tem, se o STRATZ está ativo (ou se usa só o OpenDota) e a ordem de preferência de posição, com os vetos riscados. Toque no card para abrir a edição.
- **Edição organizada em seções:** ao abrir um jogador, aparecem Nome, Preferência de posição e Contas da Steam, cada uma com seu título. Salvar fica à direita e Remover jogador à esquerda, no rodapé do card.
- **Menos campos à vista:** o campo de token do STRATZ só aparece ao clicar em **+ Token STRATZ** na conta, e o campo de link só aparece ao clicar em **+ Adicionar conta**. O × para remover uma conta fica no fim da linha dela.
- Jogadores com alterações não salvas ficam abertos, com contorno azul e o selo "Não salvo". Um jogador novo já abre pronto para preencher.
- O texto de instruções foi encurtado; os detalhes estão em **Como funciona**, logo abaixo do título.
- Com "reduzir movimento" ativado, os cards abrem sem animação.

## [2.14.0] - 2026-12-03

### Mudanças
- **Cards de jogador com visual novo:** fundo com um gradiente suave, cantos mais arredondados e avatar com contorno discreto e sombra. O card selecionado ganha um tom avermelhado no topo e um halo no círculo de marcação.
- **Hover sem a faixa quadrada:** passar o mouse sobre o nome não acende mais um retângulo no cabeçalho. Agora o card inteiro recebe um brilho suave a partir do canto, o avatar cresce um pouco e o nome fica mais claro. O contorno de foco do teclado também acompanha os cantos arredondados.
- Rótulo "Conta Steam" mais discreto, seletor de conta mais baixo e chips de posição com leve relevo.
- O foguinho e o contorno pegando fogo continuam iguais. Com "reduzir movimento" ativado, o avatar não cresce.

## [2.13.0] - 2026-12-03

### Mudanças
- **Foguinho fora do avatar:** o selo de vitórias seguidas agora fica à direita da linha de preferência de posições, sem cobrir a foto do jogador.
- **Cards com mouse over:** passar o mouse sobre um card de jogador o eleva levemente, com uma sombra suave.
- **Contorno pegando fogo:** em quem está com vitórias seguidas, passar o mouse faz o contorno do card arder, com chamas girando na cor do nível do foguinho e um brilho que pulsa enquanto o mouse estiver sobre ele. Com o card selecionado, o efeito continua, e a seleção segue indicada pelo círculo marcado. No celular, o efeito aparece nos cards selecionados.
- Com "reduzir movimento" ativado no sistema, o contorno aparece parado e o card não se move.

## [2.12.0] - 2026-12-03

### Novo
- **Foguinho de vitórias seguidas nos cards de jogador:** quem está com 2 ou mais vitórias seguidas ganha um selo com um foguinho e o número de vitórias no canto do avatar. Passe o mouse no selo para ver o detalhe e a data da última partida.
- O foguinho evolui com a sequência: 2 vitórias (âmbar, parado), 3 a 4 (laranja, tremulando), 5 a 6 (vermelho, com brilho), 7 a 9 (rosa, com contorno no avatar) e 10 ou mais (chama azul, com o avatar pulsando). A contagem vai até 20; acima disso aparece "20+".
- Vale só a conta da Steam selecionada no card: trocar a conta troca o foguinho. A contagem usa as partidas mais recentes da conta no OpenDota e segue o ajuste "só ranqueadas".
- O selo fica sobre o avatar e não muda o tamanho do card. Com "reduzir movimento" ativado no sistema, o foguinho aparece sem animação.
- Usa uma chamada leve ao OpenDota por conta, guardada no navegador por 20 minutos.

## [2.11.0] - 2026-12-03

### Mudanças
- **Rating da Composição sugerida com novo efeito:** o bloco piscando atrás do número saiu. Agora o número sobe contando até a nota, a barra se preenche com um gradiente na cor da classe, um brilho suave passa por ela de tempos em tempos e a classe (S a F) aparece com um pequeno salto. Os cards entram um após o outro. Quem prefere menos movimento no sistema vê a nota final direto, sem animação.
- A barra do rating ganhou divisores em 50, 60, 70, 80 e 90, os pontos onde a nota muda de classe (F, D, C, B, A e S).
- A legenda "Skill" ao lado da nota foi removida. Passar o mouse sobre a nota mostra "Skill Rating X de 100".

## [2.10.0] - 2026-12-03

### Novo
- **dota2.ai na tela de Usage:** novo card com os relatórios pedidos hoje, as chamadas feitas ao dota2.ai, quantas vezes o limite do site foi atingido e quantos relatórios estão guardados no banco, mais o gráfico de relatórios pedidos nos últimos 7 dias. O status mostra "Limite atingido" quando o dota2.ai recusou algum pedido no dia.
- O dota2.ai não publica limite diário, então o card não tem barra de limite; a explicação do limite por intervalo fica no rodapé do card.
- Requer o Worker atualizado (publicado automaticamente no merge). Com o Worker anterior, o card avisa que a contagem ainda não começou.
## [2.9.1] - 2026-12-03

### Mudanças
- **Filtro do Match Review por conta da Steam:** o seletor agora lista cada conta (com o nome da Steam), e não cada jogador. Quem tem mais de uma conta aparece uma vez por conta.
- Escolher mais de uma conta mostra só as partidas em que todas elas jogaram juntas. A opção "Qualquer um" foi removida. Os cards do topo continuam acompanhando o filtro.
- Mais espaço entre o avatar e o ícone do herói nos cards das partidas.
- O filtro salvo da versão anterior (por jogador) não é aproveitado; escolha as contas de novo uma vez.

## [2.9.0] - 2026-12-03

### Novo
- **Filtro de jogadores no Match Review:** acima do resumo aparece um seletor com todos os jogadores do grupo e o número de partidas de cada um nos últimos 14 dias. Clique em um ou mais jogadores para ver só as partidas deles; **Todos** limpa o filtro.
- Com dois ou mais jogadores escolhidos, dá para alternar entre **Qualquer um** (partidas com pelo menos um deles, o padrão) e **Todos juntos** (só as partidas em que todos jogaram juntos).
- Os cards do topo (partidas, vitórias, derrotas e aproveitamento) passam a contar só as partidas filtradas, e o resultado de cada partida considera só os jogadores escolhidos. Assim, uma partida com jogadores do grupo em times opostos conta como vitória ou derrota de quem você filtrou.
- O filtro escolhido fica salvo neste navegador.
- **Herói de cada jogador na lista:** em cada partida, abaixo do avatar de cada jogador do grupo, aparece o ícone do herói que ele usou (o nome do herói aparece ao passar o mouse). Os nomes e a contagem de jogadores saíram do card para dar espaço aos ícones. Com o filtro ativo, os jogadores que não foram escolhidos ficam esmaecidos.
- Partidas que já estavam salvas ganham o herói na próxima vez que alguém clicar em **Atualizar**; até lá, o lugar do ícone mostra "?". Requer o Worker atualizado (publicado automaticamente no merge); com o Worker anterior, os heróis aparecem só neste navegador.

## [2.8.0] - 2026-12-03

### Mudanças
- **Match Review com visual novo:** a lista de partidas virou uma sequência de cards agrupados por dia (Hoje, Ontem, dia da semana). Cada card tem uma faixa colorida com o resultado, os avatares dos jogadores do grupo, o horário de Brasília com "há quanto tempo", o nível médio e o botão **Relatório**. O Match Id continua no card e abre a partida no OpenDota.
- No topo da lista aparece um resumo dos últimos 14 dias: partidas, vitórias, derrotas (e partidas divididas, com jogadores do grupo em times opostos) e aproveitamento.
- No celular, os cards se reorganizam sem rolagem lateral; no computador, a lista não corta mais o botão **Relatório** em telas menores.
- **Relatório da partida:** novo cabeçalho com o resultado, data, duração, nível médio e o link para o OpenDota. Cada jogador mostra o ícone do herói junto ao avatar, o lado (Radiant ou Dire) e a situação do relatório por escrito (Relatório pronto, Gerando, Na fila, Sem relatório ou Com erro).

## [2.7.1] - 2026-12-03

### Mudanças
- **Seleção mais rápida no Draft:** clicar num card só marca o jogador, sem abrir nada, então dá para escolher os 5 em sequência. Para fixar a posição, clique de novo no card já marcado; outro clique fecha. O card marcado mostra a dica **Fixar ⌄** (ou a posição fixada, como **Pos 3**). Para desmarcar, clique no círculo ✓.

## [2.7.0] - 2026-12-03

### Mudanças
- **Relatório do Match Review sob demanda:** abrir uma partida não gera mais relatórios para todos os jogadores. Relatórios já prontos (ou em geração) aparecem na hora; para os demais, cada jogador tem o botão **Gerar relatório**, e o botão **Gerar para todos** aparece quando dois ou mais ainda não têm. Assim o limite de análises do dota2.ai é usado só com quem você escolher.

## [2.6.0] - 2026-12-03

### Novo
- **Relatório por jogador no Match Review:** cada partida da lista ganhou o botão **Relatório**. Ele abre uma tela com cada jogador do grupo naquela partida (herói, K/D/A, GPM, XPM e patrimônio) e a análise do [dota2.ai](https://dota2.ai/), feita a partir do replay: resumo, o que foi bem, o que mudar e como corrigir, foco para a próxima partida e análise por fase do jogo. Os textos do dota2.ai vêm em inglês.
- O primeiro relatório de uma partida leva alguns minutos (cerca de 1 minuto para analisar o replay e 3 minutos por jogador). Dá para sair da tela enquanto isso. Relatórios prontos ficam salvos para o grupo e abrem na hora nas próximas vezes.
- O dota2.ai permite cerca de 5 análises a cada 10 minutos. Quando o limite é atingido, o jogador aparece "Na fila" com o horário da nova tentativa, feita automaticamente.
- Jogador com dados privados no Dota não aparece no placar, então o relatório dele não pode ser gerado; a tela avisa.

### Mudanças
- O Match Review passa a mostrar e guardar só as partidas dos últimos **14 dias** (antes 30), porque a Valve guarda os replays por cerca de 2 semanas e, sem replay, não há relatório completo.
- Requer o Worker atualizado (publicado automaticamente no merge). Com o Worker anterior, a lista continua funcionando e a tela do relatório avisa que ele ainda não está disponível.

## [2.5.0] - 2026-12-03

### Novo
- **Match Review:** novo menu com as partidas ranqueadas dos últimos 30 dias de todos os jogadores do grupo. Uma partida em que vários jogadores do grupo estavam aparece uma vez só.
- Colunas: Match Id (abre a partida no OpenDota), Jogadores (ícone e nome do perfil da Steam), Resultado (Vitória ou Derrota; "Vitória e derrota" quando jogadores do grupo estavam em times opostos), Data e hora no horário de Brasília e Nível médio da partida (média de rank dos dois times).
- O botão **Atualizar** busca as partidas mais recentes no OpenDota (1 chamada por conta, mais até 10 chamadas para calcular o nível médio quando o OpenDota não o traz pronto) e salva no histórico do grupo.
- O histórico fica no banco do Worker por no máximo 30 dias e guarda só o necessário: Match Id, início, time vencedor, nível médio e, por jogador do grupo, o ID da conta e o lado. Partidas mais antigas são apagadas a cada atualização.
- Requer o Worker atualizado (publicado automaticamente no merge). Com o Worker anterior, a tela funciona só com as partidas buscadas neste navegador e avisa que a lista ainda não é compartilhada.

## [2.4.0] - 2026-12-03

### Novo
- **Status dos serviços no rodapé:** OpenDota, STRATZ, Steam e Worker aparecem com um ponto colorido e o estado por escrito ("Funcionando", "Lento", "Limite atingido", "Com erro", "Fora do ar" ou "Não usado"). Passando o mouse, aparece o motivo e o horário da última resposta. No computador fica na barra lateral; no celular, no rodapé da página.
- O status vem das chamadas que o app já faz. Ao abrir a página, o Worker é testado pela sincronização de jogadores e o OpenDota por uma chamada leve (1 por visita). STRATZ e Steam só mostram status depois do primeiro uso.

## [2.3.3] - 2026-12-03

### Correções
- STRATZ: quando a proteção anti-bot do STRATZ bloqueia o acesso, o Worker tenta de novo uma vez antes de desistir. Se o bloqueio continuar, o aviso passa a dizer "O STRATZ bloqueou temporariamente o acesso do servidor (proteção anti-bot)" em vez de "STRATZ respondeu 403 sem JSON".
- Depois do primeiro bloqueio num cálculo, o app passa direto para o OpenDota nos jogadores seguintes, sem gastar novas chamadas no STRATZ.
- Requer publicar o `worker/steam-proxy.js` atualizado no Cloudflare. Com o Worker anterior, o app já pula o STRATZ após o primeiro bloqueio, mas o aviso continua com o texto antigo.

## [2.3.2] - 2026-12-02

### Interface
- O termo "núcleo" passa a ser "Core" em todo o app.

## [2.3.1] - 2026-12-02

### Interface
- Radar do perfil: o valor de cada atributo aparece em fonte maior, centralizado sobre o nome, com o rótulo afastado do gráfico para não encostar em nenhuma linha.

## [2.3.0] - 2026-12-02

### Interface
- **Padrão de carregamento:** enquanto um dado ainda não chegou, a tela mostra um bloco piscando (skeleton) no lugar dele, em vez de campos vazios ou textos provisórios. Aplicado a: foto e conta Steam nos cards do Draft, lista de Gerenciar jogadores até a primeira sincronização, contas e campos de token, histórico do rodízio em Ajustes e cards da tela Usage.

## [2.2.1] - 2026-12-02

### Correções
- Salvar ou remover token do STRATZ agora confere a resposta do Worker: se o Worker publicado estiver desatualizado, aparece um erro explicando, em vez de um falso "salvo" com o campo vazio.
- Gerenciar jogadores mostra um aviso quando a lista de tokens não pode ser lida.
- Links de conta são comparados com a mesma normalização do Worker (maiúsculas, "www.", barra final).

## [2.2.0] - 2026-12-02

### Novo
- **Token do STRATZ por conta:** em Gerenciar jogadores, cada conta Steam tem um campo para o token do STRATZ do próprio dono (o token padrão do STRATZ só consulta a conta de quem o gerou). O token é salvo na hora, criptografado com AES-256-GCM no banco do Worker (chave no secret `TOKEN_KEY`), e nunca é devolvido ao app: depois de salvo, aparece só como máscara com os 4 últimos caracteres, com opções Trocar e Remover.
- Consultas ao STRATZ usam o token da conta consultada; sem token, o app usa o OpenDota.

## [2.1.2] - 2026-12-02

### Interface
- Cards da composição sugerida redesenhados com estrutura fixa e igual entre eles: posição, nome em uma linha, Skill com classe e barra, e Confiança, Preferência e Jogos alinhados em tabela. Etiquetas (fixado, rodízio) ficam numa área reservada, sem alterar a altura dos cards.

## [2.1.1] - 2026-12-02

### Melhorias
- Referências de desempenho dos heróis passam a ser baixadas em segundo plano ao abrir o app (cerca de 45 por minuto, pausando durante os cálculos) e compartilhadas com o grupo pelo Worker. O aviso de referências pendentes deixa de aparecer depois da primeira carga.
- Validade das referências aumentada de 7 para 30 dias; referências vencidas continuam valendo enquanto a nova é baixada.

## [2.1.0] - 2026-12-02

### Novo
- Seção **Sobre**, com a explicação do cálculo do draft e ilustrações próprias: fluxo do cálculo, posição de cada partida, comparação por percentil, pesos por posição, classes S a F, curva de confiança, bônus de preferência e um exemplo de distribuição. Os gráficos são gerados a partir das constantes do modelo, então acompanham mudanças de peso.

## [2.0.0] - 2026-12-02

### Novo modelo de rating
- **Skill Rating** por posição (0–100, classes S a F): percentis de farm, experiência, luta e push contra quem jogou o mesmo herói, com peso por posição, média robusta, encolhimento para o nível geral do jogador e exclusão de partidas com menos de 15 minutos.
- **Confiança** e **Contribuição para vitórias** como indicadores separados.
- **Radar** com Fighting, Farming, Supporting (só cura), Pushing e Versatility; dimensões sem dados aparecem como "sem dados".
- Referências de heróis passam a incluir abates, dano em heróis, cura e dano em torres. Partidas trazem dano em heróis, dano em torres e cura (OpenDota e STRATZ).

### Distribuição
- Pontuação = Skill + preferência (+ rodízio e sinergia, se ativados), com pesos fixos. Os ajustes manuais de peso foram removidos.
- Tabela de pontuação mostra Skill, classe, posição no grupo e confiança.

### Validação
- Nova seção em Ajustes: estabilidade entre metades do histórico, correlação com MMR, previsão de vitória em partidas separadas para teste e dependência entre desempenho e resultado.

## [1.2.1] - 2026-12-02

### Correções
- Referências de desempenho por herói não carregavam: o OpenDota recusa as chamadas feitas pelo Worker. Agora o navegador baixa as referências (até 40 por cálculo, 3 de cada vez) e envia ao Worker, que guarda e compartilha com o grupo por 7 dias.
- O aviso de referências pendentes deixou de aparecer como erro e mostra quantas já foram carregadas.

## [1.2.0] - 2026-12-02

### Jogadores
- **Veto de posição:** em Gerenciar jogadores, um toque (ou Enter) num card de posição veta aquela posição; outro toque desfaz. Arrastar continua reordenando. Até 2 vetos por jogador.
- O cálculo nunca sugere uma posição vetada, e o Draft não deixa fixar um jogador numa posição que ele vetou. Se vetos e fixações tornarem impossível montar o time, o app avisa.
- Cards do Draft e a tabela de pontuação mostram as posições vetadas.

## [1.1.0] - 2026-12-02

### Cálculo
- **Desempenho individual:** deixa de usar a taxa de vitória e passa a comparar GPM, XPM e, para núcleos, last hits por minuto com quem joga o mesmo herói (referências do OpenDota, guardadas pelo Worker por 7 dias para o grupo todo). Sem referências, volta à taxa de vitória.
- **Rank absoluto:** a diferença de MMR estimado em relação à mediana do grupo passa a valer (cada 1.000 move meio ponto da escala), em vez de comparar só a ordem dentro do grupo.
- **Preferência em curva:** 100 / 85 / 60 / 25 / 0, em vez de 100 / 75 / 50 / 25 / 0.
- **Pesos padrão:** Preferência 35, Desempenho 25, Experiência 20, Rank 10.

### Novas opções em Ajustes
- **Só partidas ranqueadas** (ativa por padrão), para OpenDota e STRATZ.
- **Calcular com rodízio:** prioriza quem jogou longe das posições preferidas nos últimos 14 dias, usando as composições confirmadas no Draft (botão "Confirmar composição"). Peso padrão 10.
- **Calcular com sinergia:** bônus para duplas de lane (Carry + Suporte 5, Offlane + Suporte 4) que vencem mais juntas, segundo o OpenDota. Peso padrão 10.

### Interface
- Dados recentes ganham a coluna "Desemp." por posição.
- Composição sugerida mostra a sinergia das duplas e quem teve prioridade de rodízio.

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
