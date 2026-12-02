# Dota Roles Assistant

Página única que sugere a melhor distribuição de posições (Pos 1 a 5) para o grupo no Dota 2.

**Acesse:** https://henriquemsa.github.io/dota-roles-assistant/

## Como usar

1. Marque quem vai jogar (até 5) e confira a conta Steam de cada um.
2. Se quiser, fixe alguém numa posição ou desligue posições em **Ajustes do cálculo** (útil em grupo de 3).
3. Clique em **Calcular posições**. O app mostra a composição sugerida, alternativas próximas, a nota de cada jogador por posição e os dados recentes.
4. **Copiar para o Discord** gera uma linha pronta para colar.

## Como a nota é calculada

Cada jogador recebe uma nota de 0 a 100 por posição. Os pesos são ajustáveis:

| Fator | Peso padrão | O que mede |
|---|---|---|
| Preferência | 40 | Ordem de preferência do jogador (1ª = 100%, 5ª = 0%) |
| Desempenho | 25 | Win rate recente na posição, ajustado para amostras pequenas |
| Experiência | 20 | Quantidade de partidas recentes na posição |
| Rank | 15 | Coloca os jogadores de rank mais alto do grupo nas posições de maior impacto (1 e 2) |

O app testa todas as combinações possíveis e escolhe a de maior soma.

A posição de cada partida é estimada com os dados do OpenDota:
- **Lane:** safe, mid, off ou jungle, ou se o jogador estava roaming.
- **Núcleo ou suporte:** definido pelo farm (last hits por minuto, com GPM como alternativa).

Partidas sem lane identificada são distribuídas conforme o histórico do próprio jogador.

## Dados

- **OpenDota:** rank e partidas. Funciona sem chave: 60 chamadas/min e 2.000/dia, com cache de 6 h no navegador.
- **Steam:** IDs numéricos de perfis `/id/nome`, nomes e avatares atuais.
- **Dotabuff:** só como link em cada jogador.

## Proxy da Steam

A Steam não aceita consultas direto do navegador, então o app consulta a API oficial por um Cloudflare Worker. O Worker do grupo (`https://steam-proxy.alefhmartins.workers.dev`) já é o padrão; se ele falhar, o app recorre a proxies públicos. Para hospedar outro Worker:

1. Pegue uma chave em https://steamcommunity.com/dev/apikey. O campo "Domain" pode ser `henriquemsa.github.io`.
2. No Cloudflare (dash.cloudflare.com), crie um Worker com o código de [`worker/steam-proxy.js`](worker/steam-proxy.js).
3. Em **Settings → Variables and Secrets** do Worker, adicione o secret `STEAM_KEY` com a chave.
4. No app, em **Gerenciar grupo → Conexões**, cole a URL do Worker em **Proxy Steam próprio**.

Nunca coloque a chave da Steam neste repositório.

## Grupo e configurações

O grupo padrão está em `DEFAULT_PLAYERS`, dentro de `index.html`. Alterações feitas pela interface (novo jogador, preferências, contas) ficam salvas só no navegador de quem fez. Para compartilhar, use **Gerenciar grupo → Copiar JSON**. Para mudar o padrão de todo mundo, edite `DEFAULT_PLAYERS`.
