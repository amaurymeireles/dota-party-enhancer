# Dota Roles Assistant

Página única que sugere a melhor distribuição de posições (Pos 1 a 5) para o grupo no Dota 2.

**Acesse:** https://henriquemsa.github.io/dota-roles-assistant/

## Como usar

1. Marque quem vai jogar (até 5) e confira a conta Steam de cada um.
2. Se quiser, fixe alguém numa posição. Com menos de 5 jogadores, as posições que sobrarem ficam para os aleatórios do matchmaking.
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

## Configuração (só pelo código-fonte)

Tudo fica no começo do `<script>` em `index.html`:

| Constante | Para que serve |
|---|---|
| `STEAM_PROXY` | URL do Cloudflare Worker que consulta a API oficial da Steam. Hoje: `https://steam-proxy.alefhmartins.workers.dev`. Se ele falhar, o app recorre a proxies públicos. |
| `OPENDOTA_KEY` | Chave opcional do OpenDota. Vazia por padrão: sem chave, o limite é de 60 chamadas/min e 2.000/dia. Como a página é pública, qualquer chave colocada aqui fica visível. |
| `DEFAULT_PLAYERS` | Grupo padrão: nome, preferência e contas de cada jogador. |
| `DEFAULT_SETTINGS.w` | Pesos padrão (preferência, desempenho, experiência, rank). Cada navegador pode alterá-los em **Ajustes do cálculo** e voltar ao padrão com **Restaurar padrão**. |

### Worker da Steam

O código está em [`worker/steam-proxy.js`](worker/steam-proxy.js). A chave da Steam fica só no secret `STEAM_KEY` do Worker, no painel da Cloudflare, e nunca neste repositório. Para trocar o Worker, publique o código em outro e atualize `STEAM_PROXY`.

### Grupo

Mudanças feitas pela tela **Gerenciar jogadores** ficam salvas só no navegador de quem fez. Para mudar o grupo de todo mundo, edite `DEFAULT_PLAYERS`. Quem já tinha usado o app vê a versão nova clicando em **Restaurar padrão**.
