# Dota Roles Assistant

Página única que sugere a melhor distribuição de posições (Pos 1 a 5) para o grupo no Dota 2.

**Acesse:** https://henriquemsa.github.io/dota-roles-assistant/

## Como usar

1. Marque quem vai jogar (até 5) e confira a conta Steam de cada um.
2. Se quiser, fixe alguém numa posição. Com menos de 5 jogadores, as posições que sobrarem ficam para os aleatórios do matchmaking.
3. Clique em **Calcular posições**. O app mostra a composição sugerida, alternativas próximas, a nota de cada jogador por posição e os dados recentes.
4. **Copiar para o Discord** gera uma linha pronta para colar.

## Como a nota é calculada

Cada jogador recebe uma nota de 0 a 100 por posição. Os pesos são ajustáveis em **Ajustes**:

| Fator | Peso padrão | O que mede |
|---|---|---|
| Preferência | 35 | Ordem de preferência do jogador (1ª = 100, 2ª = 85, 3ª = 60, 4ª = 25, 5ª = 0) |
| Desempenho | 25 | GPM, XPM e (para núcleos) last hits por minuto na posição, em percentis contra quem joga o mesmo herói |
| Experiência | 20 | Quantidade de partidas recentes na posição |
| Rank | 10 | MMR estimado em relação à mediana do grupo, multiplicado pelo impacto da posição (1 e 2 maiores) |
| Rodízio (opcional) | 10 | Prioriza quem jogou longe das preferências nos últimos 14 dias (composições confirmadas) |
| Sinergia (opcional) | 10 | Bônus para duplas de lane que vencem mais juntas (OpenDota /peers) |

O app testa todas as combinações possíveis e escolhe a de maior soma. Por padrão, só partidas ranqueadas são analisadas.

A posição de cada partida vem do STRATZ ou é estimada com os dados do OpenDota:
- **Lane:** safe, mid, off ou jungle, ou se o jogador estava roaming.
- **Núcleo ou suporte:** definido pelo farm (last hits por minuto, com GPM como alternativa).

Partidas sem lane identificada são distribuídas, inteiras, conforme o histórico do próprio jogador.

## Fonte dos dados

Em **Ajustes → Dados analisados**, a **Fonte dos dados** pode ser:

- **OpenDota** (padrão): consultado direto do navegador. A posição de cada partida é estimada pela lane e pelo farm.
- **STRATZ**: consultado pelo Worker com o secret `STRATZ_TOKEN`. A posição de cada partida vem pronta do STRATZ. Se o STRATZ falhar (fora do ar, limite ou token ausente), o app usa o OpenDota automaticamente naquele cálculo.

Para diagnosticar a integração com o STRATZ, abra `https://steam-proxy.alefhmartins.workers.dev/stratz/raw/<account_id>`, que devolve a resposta bruta de uma consulta.

## Usage

A tela **Usage** mostra o consumo do dia em relação aos limites gratuitos, com histórico de 7 dias e contagem regressiva até o reset diário (00:00 UTC):

| Serviço | Limite diário | Quem conta |
|---|---|---|
| Steam Web API | 100.000 chamadas por chave | O Worker, a cada chamada que faz à Steam |
| Cloudflare Workers | 100.000 requisições | O Worker, a cada requisição recebida |
| Cloudflare D1 | 100.000 linhas gravadas e 5 milhões lidas | O Worker, somando o `meta` de cada consulta |
| STRATZ | 10.000 chamadas por token (2.000/hora) | O Worker, a cada consulta ao STRATZ |
| OpenDota | 2.000 chamadas por IP (60/min) | Cada navegador, para as próprias chamadas |

Os números do Worker ficam na tabela `usage` do D1 (uma linha por dia UTC). São contagens do próprio app e podem diferir um pouco do painel da Cloudflare.

## Dados

- **OpenDota:** rank e partidas. Funciona sem chave: 60 chamadas/min e 2.000/dia, com cache de 6 h no navegador.
- **Steam:** IDs numéricos de perfis `/id/nome`, nomes e avatares atuais.
- **Dotabuff:** só como link em cada jogador.

## Configuração (só pelo código-fonte)

Tudo fica no começo do `<script>` em `index.html`:

| Constante | Para que serve |
|---|---|
| `STEAM_PROXY` | URL do Cloudflare Worker (Steam e lista de jogadores). Hoje: `https://steam-proxy.alefhmartins.workers.dev`. Se ele falhar, o app recorre a proxies públicos. |
| `OPENDOTA_KEY` | Chave opcional do OpenDota. Vazia por padrão: sem chave, o limite é de 60 chamadas/min e 2.000/dia. Como a página é pública, qualquer chave colocada aqui fica visível. |
| `DEFAULT_PLAYERS` | Lista padrão de segurança dos jogadores. A lista em uso fica no banco D1 (veja abaixo). |
| `APP_VERSION`, `APP_DATE` | Versão e data mostradas no rodapé. Aumente a cada publicação (correção → 1.0.**1**, recurso novo → 1.**1**.0, mudança grande → **2**.0.0) e registre a mudança em [`CHANGELOG.md`](CHANGELOG.md). |
| `DEFAULT_SETTINGS.w` | Pesos padrão (preferência, desempenho, experiência, rank). Cada navegador pode alterá-los em **Ajustes** e voltar ao padrão com **Restaurar padrão**. |

### Worker da Steam

O código está em [`worker/steam-proxy.js`](worker/steam-proxy.js). A chave da Steam fica só no secret `STEAM_KEY` do Worker, no painel da Cloudflare, e nunca neste repositório. Para trocar o Worker, publique o código em outro e atualize `STEAM_PROXY`.

### Jogadores (compartilhados)

A lista de jogadores fica num banco D1 ligado ao Worker. Cada jogador tem nome, ordem de preferência e uma ou mais contas, informadas só pelo link do perfil da Steam (`steamcommunity.com/id/…` ou `/profiles/…`). O nome exibido é sempre o nome atual na Steam. A preferência é definida arrastando os cards das posições (ou com as setas ← → do teclado), da mais para a menos preferida. Qualquer pessoa com o link pode adicionar, editar ou remover jogadores em **Gerenciar jogadores**, e as mudanças aparecem para todos em poucos segundos (o app verifica a cada 4 s enquanto a aba está aberta).

`DEFAULT_PLAYERS` em `index.html` é a lista padrão de segurança. Se o banco estiver vazio, o app recria a lista a partir dela. Para voltar a essa lista um dia, rode no console do D1 (Cloudflare → Storage & Databases → D1 → seu banco → Console):

```sql
DELETE FROM players;
```

Na próxima vez que alguém abrir o app, a lista padrão é recriada.

Pesos e a conta escolhida para cada jogador continuam salvos por navegador.

### Configurar o banco D1 (uma vez)

1. Na Cloudflare, vá em **Storage & Databases → D1 → Create database** e crie um banco (por exemplo, `dota-roles`).
2. No Worker, vá em **Settings → Bindings → Add → D1 database**, com o nome de variável `DB`, e selecione o banco.
3. Publique o código atual de [`worker/steam-proxy.js`](worker/steam-proxy.js) no Worker (**Edit code → Deploy**). A tabela é criada sozinha na primeira chamada.
