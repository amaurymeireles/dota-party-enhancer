// features/players.js — jogadores compartilhados (Worker + D1) e editor.
// Conteúdo extraído de js/app.js (seções jogadores compartilhados e editor).
//
// Duas seções:
//   1. Sincronização + API — fala com o Worker (D1) e mantém a lista em dia.
//   2. Editor — renderização dos cards, formulário, drag-and-drop, salvar/excluir.
//
// Funções e objetos externos (chamados por js/core/model.js e js/core/app.js)
// mantêm o NOME e a ASSINATURA — não renomear: renderEditor, refreshChips,
// applyRows, toShared, fromShared, pull, schedule, setSync, sync, state.

// =================== Seção 1 — sincronização + API ===================

/**
 * Converte um jogador local do estado para a forma compartilhada enviada ao Worker.
 * @param {Object} player - jogador do estado local
 */
const toShared = (player) => ({
  name: player.name,
  prefs: player.prefs,
  vetos: player.vetos || [],
  accounts: player.accounts.map((account) => ({ url: account.url }))
});

/**
 * Converte um jogador recebido do Worker (com campo id) para a forma local.
 * Completa as contas com os dados de perfil que já conhecemos (prev).
 * @param {Object} row - jogador vindo do Worker
 * @param {Object|undefined} previous - versão local prévia (para casar contas)
 */
const fromShared = (row, previous) => ({
  id: row.id,
  name: row.name,
  prefs: row.prefs && row.prefs.length === 5 ? row.prefs : null,
  vetos: vetosOf(row.vetos),
  accounts: (row.accounts || []).map((account) =>
    mkAccount(account, previous?.accounts.find((candidate) => candidate.url === account.url))
  )
});

/** Estado da sincronização com o Worker (o objeto é lido por app.js, manter). */
const sync = { online: null, cursor: 0, timer: null, fails: 0, err: '' };

/**
 * Atualiza o indicador de sincronização e libera/edita a edição conforme o status.
 * @param {boolean|null} status - true on-line, false off-line, null indeterminado
 * @param {string} message - texto a exibir no indicador
 */
function setSync(status, message) {
  sync.online = status;
  sync.txt = message;
  const indicator = $('sync');
  indicator.className = 'sync ' + (status === true ? 'on' : status === false ? 'off' : '');
  indicator.lastElementChild.textContent = t(message);
  $('view-jogadores').classList.toggle('edit-off', status === false);
  const allBtn = $('syncMatchesAll');
  if (allBtn) allBtn.disabled = !(status === true);
}

/**
 * Faz uma chamada à API compartilhada do Worker e devolve o JSON.
 * Marca o serviço no painel (ok/err/down) e lança em caso de erro.
 * @param {string} method - método HTTP (GET, PUT, DELETE…)
 * @param {string} path - caminho (a partir do base compartilhado)
 * @param {Object} [body] - corpo opcional, enviado como JSON
 */
async function sharedRequest(method, path = '', body) {
  const start = performance.now();
  let response;
  try {
    response = await fetch(SHARED + path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
  } catch (error) {
    svcMark('worker', 'down', 0, 'sem resposta');
    throw error;
  }
  const json = await response.json().catch(() => ({}));
  svcMark('worker', response.ok ? 'ok' : 'err', performance.now() - start,
    response.ok ? '' : /D1/.test(json.error || '') ? 'banco D1 não configurado' : json.error || `respondeu ${response.status}`);
  if (!response.ok) {
    throw Object.assign(new Error(tw(json.error) || t('Servidor respondeu {s}', { s: response.status })), { d1: /D1/.test(json.error || '') });
  }
  return json;
}

/**
 * Aplica as linhas recebidas do Worker ao estado local e re-renderiza.
 * Marca como alterados apenas os jogadores que de fato mudaram.
 * @param {Array} rows - linhas (jogadores) vindas do Worker
 * @param {boolean} full - true se é a primeira carga (substitui a lista)
 */
function applyRows(rows, full) {
  const previousById = new Map(state.players.map((player) => [player.id, player]));
  const changedIds = new Set();
  let list = full ? [] : state.players.slice();

  for (const row of rows) {
    list = list.filter((player) => player.id !== row.id);
    if (!row.deleted) {
      const previous = previousById.get(row.id);
      const newPlayer = fromShared(row, previous);
      list.push(newPlayer);
      if (!previous || JSON.stringify(toShared(previous)) !== JSON.stringify(toShared(newPlayer))) {
        changedIds.add(row.id);
      }
    } else if (previousById.has(row.id)) {
      changedIds.add(row.id);
    }
  }

  if (full) {
    for (const id of previousById.keys()) {
      if (!list.find((player) => player.id === id)) changedIds.add(id);
    }
  }

  if (!changedIds.size && !full) return;

  state.players = list.sort(byName);
  for (const id in state.sel) {
    if (!list.find((player) => player.id === id)) delete state.sel[id];
  }
  persist();
  renderRoster();
  renderEditor(changedIds);
  if (state.players.some((player) => player.accounts.some((account) => account.accountId == null || !account.persona))) {
    hydrate(false);
  }
}

/**
 * Busca as mudanças no Worker e sincroniza. Na primeira carga, se o banco está
 * vazio, cria os jogadores padrão a partir da lista do código.
 */
async function pull() {
  try {
    const full = !sync.cursor;
    const json = await sharedRequest('GET', `?since=${sync.cursor}`);
    if (!Array.isArray(json.rows)) {
      throw Object.assign(new Error(t('Worker desatualizado: publique o código novo do Worker')), { old: true });
    }
    if (full && json.total === 0) {
      // banco vazio: cria a partir da lista padrão do código
      for (const player of normPlayers(DEFAULT_PLAYERS)) {
        await sharedRequest('PUT', '/' + encodeURIComponent(player.id), toShared(player));
      }
      return pull();
    }

    const first = sync.online === null;
    sync.online = true;
    applyRows(json.rows, full);
    sync.cursor = Math.max(0, json.now - 5000);
    sync.fails = 0;
    setSync(true, 'Sincronizado');
    if (first) renderEditor();
  } catch (error) {
    sync.fails++;
    sync.err = error.message;
    const first = sync.online === null;
    setSync(false,
      error.d1 ? 'Banco não configurado' : error.old ? 'Worker desatualizado' : 'Sem conexão');
    if (first) renderEditor();
    $('edMsg').innerHTML =
      `<span class="err">${t('Não foi possível falar com o servidor ({e}). Mostrando a última lista conhecida; edição desativada até a conexão voltar.', { e: esc(error.message) })}</span>`;
  }
  if (sync.online) $('edMsg').innerHTML = '';
}

/**
 * Agenda a próxima sincronização (intervalo maior com falhas). Ignora janelas ocultas.
 */
function schedule() {
  clearTimeout(sync.timer);
  if (document.visibilityState !== 'visible') return;
  sync.timer = setTimeout(async () => { await pull(); schedule(); }, sync.fails ? 15000 : 4000);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    pull().then(schedule);
  } else {
    clearTimeout(sync.timer);
  }
});

// =================== Seção 2 — editor ===================

/** Linha de conta dentro do formulário do jogador. */
const accRow = (url, isPending) =>
  `<div class="accrow" data-url="${esc(url)}">${accChip(url, isPending)}</div>`;

/** Se uma conta ficou pronta (perfil carregado), refaz os chips e os cabeçalhos. */
function refreshChips(url) {
  document.querySelectorAll(`#editor .acc[data-url="${CSS.escape(url)}"]`).forEach((chip) => {
    chip.outerHTML = accChip(url, chip.classList.contains('pend'));
  });
  refreshHeads();
}

/**
 * Desenha o chip de uma conta (avatar + nome + remover), com estado opcional de pendente.
 * @param {string} url - URL do perfil da Steam
 * @param {boolean} isPending - true enquanto aguarda o perfil da conta
 */
function accChip(url, isPending) {
  const account = state.players.flatMap((player) => player.accounts).find((candidate) => candidate.url === url);
  const name = account?.persona || shortAcc(url);
  const pendClass = isPending ? ' pend' : '';
  // Se ainda não baixamos o perfil, desenha o esqueleto do chip.
  if (account && !accLoaded(account)) {
    return `<span class="acc${pendClass}" data-url="${esc(url)}" title="${esc(url)}"><span class="av">${SK('100%', 28, 14, 1)}</span>${SK('110px', 14)}<button type="button" data-rmacc aria-label="${t('Remover conta')}">×</button></span>`;
  }
  const avatar = account?.avatar
    ? `<img src="${esc(account.avatar)}" alt="">`
    : esc(name.replace(/^…/, '').slice(0, 1).toUpperCase());
  return `<span class="acc${pendClass}" data-url="${esc(url)}" title="${esc(url)}"><span class="av">${avatar}</span><a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a><button type="button" data-rmacc aria-label="${t('Remover conta')}" title="${t('Remover esta conta do jogador')}">×</button></span>`;
}

/** Nomes curtos das posições 1–5 usados nos chips de preferência. */
const PSHORT = { 1: 'Carry', 2: 'Mid', 3: 'Off', 4: 'Sup 4', 5: 'Sup 5' };
const LOCK_SVG =
  '<svg class="vx" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/></svg>';

/** Título (tooltip) de um chip de posição, com indicação de veto. */
const pcTitle = (rank, vetoed) =>
  `Pos ${rank} · ${POS[rank]}${vetoed ? ' · ' + t('VETADA') : ''} ${t(vetoed ? '(arraste para ordenar, toque para tirar o veto)' : '(arraste para ordenar, toque para vetar)')}`;

/**
 * Desenha a linha de preferência de posição (chips 1–5, ordenáveis/vetáveis).
 * @param {Array|null} prefs - ordem de preferência, ou null se ainda a definir
 * @param {Array} [vetos] - posições vetadas
 */
function prefHTML(prefs, vetos) {
  const order = prefs || [1, 2, 3, 4, 5];
  const vetoed = vetos || [];
  return (
    `<div class="pref${prefs ? '' : ' unset'}" data-set="${prefs ? 1 : 0}">` +
      `<div class="pcs" role="list" aria-label="${t('Ordem de preferência')}">` +
        order.map((rank, index) => {
          const veto = vetoed.includes(rank);
          return `<div class="pc${veto ? ' veto' : ''}" role="listitem" tabindex="0" aria-pressed="${veto}" data-r="${rank}" style="--c:var(--p${rank})" title="${pcTitle(rank, veto)}"><i>${ord(index + 1, 'm')}</i><b>${rank}</b><span>${PSHORT[rank]}</span>${LOCK_SVG}</div>`;
        }).join('') +
      `</div><small class="st">${prefs ? '' : t('a definir')}</small>` +
    `</div>`
  );
}

/**
 * Alterna o veto de uma posição (máximo de 2). Feedback de erro se exceder.
 * @param {Element} chip - chip de posição (.pc) clicado
 */
function toggleVeto(chip) {
  const row = chip.closest('.edrow');
  const messageEl = row.querySelector('.rmsg');
  const on = !chip.classList.contains('veto');
  if (on && row.querySelectorAll('.pc.veto').length >= 2) {
    messageEl.innerHTML = `<span class="err">${t('Cada jogador pode vetar no máximo 2 posições.')}</span>`;
    chip.classList.add('shake');
    setTimeout(() => chip.classList.remove('shake'), 400);
    return;
  }
  chip.classList.toggle('veto', on);
  chip.setAttribute('aria-pressed', on);
  chip.title = pcTitle(chip.dataset.r, on);
  markDirty(row);
  messageEl.innerHTML = '';
}

// Cada jogador é um card recolhido com um resumo (contas e preferência); clicar abre a edição.
const edOpen = new Set();
const CHEV =
  '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

/**
 * Desenha o cabeçalho (resumo) de um card: avatar(s), nome, nº de contas, preferência.
 * @param {Object} player - jogador
 * @param {boolean} isNew - true se é um card ainda não salvo
 */
function headHTML(player, isNew) {
  const accounts = player.accounts.map(
    (account) => state.players.flatMap((candidate) => candidate.accounts).find((found) => found.url === account.url) || account
  );
  const loading = accounts.some((account) => !accLoaded(account));
  const avatars = loading
    ? SK('40px', 40, 12, 1)
    : accounts.length
      ? `<span class="avs">${accounts.slice(0, 3).map((account) => `<span class="av">${account.avatar ? `<img src="${esc(account.avatar)}" alt="">` : esc((account.persona || shortAcc(account.url)).replace(/^…/, '').slice(0, 1).toUpperCase())}</span>`).join('')}</span>`
      : `<span class="avs"><span class="av none">${esc((player.name || '?').slice(0, 1).toUpperCase())}</span></span>`;
  const count = accounts.length;
  const vetoed = player.vetos || [];
  // [PR 4d] Notas por posição do Worker (rating híbrido). Sem notas ainda (nenhuma conta recalculada),
  // um aviso discreto; se alguma conta tem nota mas esta não, fica em silêncio.
  const chips = ratingChips(player);
  const notes = chips ? chips
    : ratingsByAccount.size === 0
      ? `<span class="nr">${t('Sem notas ainda. Clique em Recalcular Notas.')}</span>`
      : '';
  const mini = player.prefs
    ? `<span class="mini" aria-label="${t('Preferência')}: ${player.prefs.map((rank) => `${rank}${vetoed.includes(rank) ? ' ' + t('vetada') : ''}`).join(', ')}">` +
        player.prefs.map((rank) => `<i class="${vetoed.includes(rank) ? 'veto' : ''}" style="--c:var(--p${rank})" title="Pos ${rank} · ${POS[rank]}${vetoed.includes(rank) ? ' · ' + t('vetada') : ''}">${rank}</i>`).join('') +
      `</span>`
    : `<span class="mini unset">${t('Preferência a definir')}</span>`;
  return (
    avatars +
    `<span class="who"><b>${esc(player.name || t('Novo jogador'))}</b>` +
    `<small>${count ? tn(count, '{n} conta da Steam', '{n} contas da Steam') : t('Nenhuma conta')}</small>${notes}` +
    `<span class="cnts">${matchCountsHTML(player)}</span></span>` +
    (isNew ? '' : mini) +
    `<span class="ns">${t('Não salvo')}</span>${CHEV}`
  );
}

/** Re-desenha os cabeçalhos dos cards que não estão sujos (para refletir perfil carregado). */
function refreshHeads() {
  for (const row of document.querySelectorAll('#editor .edrow[data-id]:not([aria-hidden])')) {
    const player = state.players.find((candidate) => candidate.id === row.dataset.id);
    const header = row.querySelector('.edhead');
    if (player && header && !row.classList.contains('dirty')) {
      header.innerHTML = headHTML(player);
    }
  }
}

/** Abre/fecha o corpo de um card de edição. */
function setOpen(editedRow, isOpen) {
  editedRow.classList.toggle('open', isOpen);
  editedRow.querySelector('.edhead').setAttribute('aria-expanded', isOpen);
  editedRow.querySelector('.edbody').inert = !isOpen;
  if (isOpen) edOpen.add(editedRow.dataset.id);
  else edOpen.delete(editedRow.dataset.id);
}

/**
 * Desenha o card completo de um jogador (cabeçalho + corpo de edição).
 * @param {Object} player - jogador
 * @param {boolean} isNew - true se é um card ainda não salvo
 */
function rowHTML(player, isNew) {
  const isOpen = isNew || edOpen.has(player.id);
  const bodyId = 'edb-' + esc(player.id);
  return `<div class="edrow${isNew ? ' new dirty' : ''}${isOpen ? ' open' : ''}" data-id="${esc(player.id)}">
    <button type="button" class="edhead" aria-expanded="${isOpen}" aria-controls="${bodyId}">${headHTML(player, isNew)}</button>
    <div class="edbody" id="${bodyId}"${isOpen ? '' : ' inert'}><div class="edin">
      <label class="edsec"><span class="lbl">${t('Nome')}</span><input data-f="name" value="${esc(player.name)}" placeholder="${t('Nome do jogador')}"></label>
      <div class="edsec"><span class="lbl">${t('Preferência de posição')} <small>${t('Arraste para ordenar, da mais para a menos preferida. Toque para vetar (até 2).')}</small></span>${prefHTML(player.prefs, player.vetos)}</div>
      <div class="edsec"><span class="lbl">${t('Contas da Steam')}</span>
        <div class="accs">${player.accounts.map((account) => accRow(account.url)).join('')}</div>
        <button type="button" class="btn sm ghost showadd" data-showadd${isNew && !player.accounts.length ? ' hidden' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>${t('Adicionar conta')}</button>
        <span class="addacc"${isNew && !player.accounts.length ? '' : ' hidden'}><input data-f="newacc" placeholder="${t('Cole o link do perfil da Steam')}" aria-label="${t('Nova conta Steam')}"><button type="button" class="btn sm" data-addacc>${t('Adicionar')}</button></span>
      </div>
      <div class="rmsg"></div>
      <div class="acts"><button class="btn sm ghost" data-del>${isNew ? t('Descartar') : t('Remover jogador')}</button><button class="btn sm ghost" data-syncplayer title="${t('Atualizar as partidas deste jogador')}"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></span><span class="lb">${t('Atualizar')}</span></button><button class="btn sm ghost" data-parseplayer title="${t('Atualizar e pedir análise das partidas deste jogador')}"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14M5 16h14M8 2v6M16 2v6M8 16v6M16 16v6"/></svg></span><span class="lb">${t('Atualizar e analisar')}</span></button><button class="btn sm go" data-save ${isNew ? '' : 'disabled'}>${t('Salvar')}</button></div>
    </div></div></div>`;
}

/** Esqueleto (placeholder) dos cards, desenhado enquanto o status da sincronização é desconhecido. */
const edSkeleton = () =>
  Array.from({ length: 5 }, () =>
    `<div class="edrow" aria-hidden="true"><div class="edhead">${SK('40px', 40, 12, 1)}<span class="who">${SK('120px', 18)}${SK('150px', 13)}</span>${SK('152px', 26, 8)}<span></span></div></div>`
  ).join('');

/**
 * Renderiza a lista de cards no editor, preservando linhas sujas/focadas e
 * destacando jogadores alterados por outra pessoa (flash/aviso).
 * @param {Set} [changed] - ids alterados neste pull
 */
function renderEditor(changed) {
  const editorBox = $('editor');
  const keptRows = new Map();

  if (sync.online === null) {
    editorBox.innerHTML = edSkeleton();
    $('addPl').disabled = true;
    return;
  }
  $('addPl').disabled = false;
  if (editorBox.querySelector('.edrow[aria-hidden]')) editorBox.innerHTML = '';

  for (const row of editorBox.querySelectorAll('.edrow')) {
    if (row.classList.contains('dirty') || row.contains(document.activeElement)) {
      keptRows.set(row.dataset.id, row);
    }
  }

  const fragment = document.createElement('div');
  for (const player of state.players) {
    const kept = keptRows.get(player.id);
    if (kept) {
      keptRows.delete(player.id);
      if (changed?.has(player.id) && kept.classList.contains('dirty')) {
        kept.querySelector('.rmsg').innerHTML = `<span class="warn">${t('Outra pessoa alterou este jogador. Salvar vai sobrescrever com a sua versão.')}</span>`;
      }
      fragment.appendChild(kept);
      continue;
    }
    fragment.insertAdjacentHTML('beforeend', rowHTML(player, false));
    if (changed?.has(player.id)) fragment.lastElementChild.classList.add('flash');
  }

  // linhas novas ainda não salvas, ou removidas por outra pessoa durante a edição
  for (const [id, row] of keptRows) {
    if (!row.classList.contains('new')) {
      row.querySelector('.rmsg').innerHTML = `<span class="warn">${t('Outra pessoa removeu este jogador. Salvar vai recriá-lo.')}</span>`;
    }
    fragment.appendChild(row);
  }
  editorBox.replaceChildren(...fragment.children);
  // Contagens do card (atualizar-analyisar): carrega uma vez (a leitura já é true no início); re-carga só no botão do card.
  if (countsState === 'idle' && sync.online !== null) loadMatchCounts();
}

/**
 * Lê os dados do formulário de uma linha e valida.
 * Devolve {errs, data} — erros e dados prontos para salvar.
 * @param {Element} row - linha de edição (.edrow)
 */
function readRow(row) {
  const name = row.querySelector('[data-f=name]').value.trim();
  const errors = [];
  if (!name) errors.push(t('Informe o nome.'));

  const prefBox = row.querySelector('.pref');
  const prefs = prefBox.dataset.set === '1' ? [...prefBox.querySelectorAll('.pc')].map((chip) => Number(chip.dataset.r)) : null;
  if (row.querySelector('[data-f=newacc]').value.trim()) {
    errors.push(t('Há um link no campo de nova conta: clique em "Adicionar conta" ou apague o campo.'));
  }

  const accounts = [...row.querySelectorAll('.acc')].map((chip) => ({ url: chip.dataset.url }));
  const vetoed = [...row.querySelectorAll('.pc.veto')].map((chip) => Number(chip.dataset.r));
  return { errs: errors, data: { name, prefs, vetos: vetoed, accounts } };
}

/** Marca uma linha como alterada e habilita o botão de salvar (limpa estado de remoção). */
function markDirty(row) {
  row.classList.add('dirty');
  row.querySelector('[data-save]').disabled = false;
  const delButton = row.querySelector('[data-del]');
  delButton.classList.remove('danger');
  delButton.textContent = t('Descartar alterações');
}

/**
 * Adiciona uma conta Steam ao jogador da linha: valida a URL, evita duplicatas
 * (na própria linha e em outros jogadores) e exibe avisos.
 * @param {Element} row - linha de edição (.edrow)
 */
function addAcc(row) {
  const input = row.querySelector('[data-f=newacc]');
  const messageEl = row.querySelector('.rmsg');
  const url = steamUrl(input.value);

  if (!url) {
    messageEl.innerHTML = `<span class="err">${t('Cole o link de um perfil da Steam, como https://steamcommunity.com/id/nome/ ou /profiles/7656119…')}</span>`;
    input.focus();
    return;
  }
  if ([...row.querySelectorAll('.acc')].some((chip) => chip.dataset.url.toLowerCase() === url.toLowerCase())) {
    messageEl.innerHTML = `<span class="err">${t('Essa conta já está neste jogador.')}</span>`;
    return;
  }

  const otherPlayer = state.players.find(
    (player) => player.id !== row.dataset.id && player.accounts.some((account) => account.url.toLowerCase() === url.toLowerCase())
  );
  row.querySelector('.accs').insertAdjacentHTML('beforeend', accRow(url, true));
  input.value = '';
  markDirty(row);
  row.querySelector('.addacc').hidden = true;
  row.querySelector('[data-showadd]').hidden = false;
  messageEl.innerHTML = otherPlayer
    ? `<span class="warn">${t('Essa conta também está em {n}.', { n: esc(otherPlayer.name) })}</span>`
    : '';
}

// Ordenação das preferências: arrastar (mouse ou toque) ou setas do teclado.

/** Marca a preferência como "definida" e renumera os chips após uma mudança de ordem. */
function prefChanged(chips) {
  const prefBox = chips.closest('.pref');
  prefBox.dataset.set = '1';
  prefBox.classList.remove('unset');
  prefBox.querySelector('.st').textContent = '';
  [...chips.children].forEach((chip, index) => {
    chip.querySelector('i').textContent = ord(index + 1, 'm');
  });
  markDirty(chips.closest('.edrow'));
}

/** Anima a movimentação dos chips do drag (ignorada com prefers-reduced-motion). */
function flip(chips, mutate) {
  const beforeRect = new Map([...chips.children].map((chip) => [chip, chip.getBoundingClientRect().left]));
  mutate();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const chip of chips.children) {
    if (chip.classList.contains('drag')) continue;
    const deltaX = beforeRect.get(chip) - chip.getBoundingClientRect().left;
    if (!deltaX) continue;
    chip.style.transition = 'none';
    chip.style.transform = `translateX(${deltaX}px)`;
    requestAnimationFrame(() => {
      chip.style.transition = 'transform .18s ease';
      chip.style.transform = '';
    });
  }
}

// Drag and drop das posições — lógica frágil: apenas renomeio variáveis internas,
// não reestruturo.

let drag = null;
$('editor').addEventListener('pointerdown', (event) => {
  const chip = event.target.closest('.pc');
  if (!chip || event.button > 0) return;
  event.preventDefault();
  chip.setPointerCapture(event.pointerId);
  chip.focus({ preventScroll: true });
  const chips = chip.parentElement;
  drag = {
    chip,
    moved: false,
    chips,
    startX: event.clientX,
    start: [...chips.children].map((item) => item.dataset.r).join(''),
    offset: 0
  };
  chip.classList.add('drag');
});

$('editor').addEventListener('pointermove', (event) => {
  if (!drag) return;
  const { chip, chips } = drag;
  if (!drag.moved && Math.abs(event.clientX - drag.startX) < 6) return;
  drag.moved = true;

  const otherChips = [...chips.children].filter((item) => item !== chip);
  let nextChip = null;
  for (const other of otherChips) {
    const rect = other.getBoundingClientRect();
    if (event.clientX < rect.left + rect.width / 2) { nextChip = other; break; }
  }
  if ((nextChip ? nextChip.previousElementSibling : chips.lastElementChild) !== chip && nextChip !== chip) {
    const left = chip.getBoundingClientRect().left;
    flip(chips, () => chips.insertBefore(chip, nextChip));
    drag.offset += chip.getBoundingClientRect().left - left;
  }
  chip.style.transform = `translateX(${event.clientX - drag.startX - drag.offset}px)`;
});

/** Solta o drag: vira veto se não houve movimento, senão confirma a nova ordem. */
function endDrag() {
  if (!drag) return;
  const { chip, chips, start, moved } = drag;
  drag = null;
  chip.classList.remove('drag');
  if (!moved) { toggleVeto(chip); return; }
  chip.style.transition = 'transform .15s ease';
  chip.style.transform = '';
  setTimeout(() => { chip.style.transition = ''; }, 160);
  if ([...chips.children].map((item) => item.dataset.r).join('') !== start) prefChanged(chips);
}
$('editor').addEventListener('pointerup', endDrag);
$('editor').addEventListener('pointercancel', () => { if (drag) drag.moved = true; endDrag(); });

$('editor').addEventListener('keydown', (event) => {
  const chip = event.target.closest?.('.pc');
  if (!chip) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    toggleVeto(chip);
    return;
  }

  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const chips = chip.parentElement;
  if (event.key === 'ArrowLeft') {
    const prev = chip.previousElementSibling;
    if (!prev) return;
    flip(chips, () => chips.insertBefore(chip, prev));
    chip.focus();
    prefChanged(chips);
  } else {
    const next = chip.nextElementSibling;
    if (!next) return;
    flip(chips, () => chips.insertBefore(chip, next.nextElementSibling));
    chip.focus();
    prefChanged(chips);
  }
});

// Edição: input marca sujo; Enter no campo de nova conta adiciona.
$('editor').addEventListener('input', (event) => {
  const row = event.target.closest('.edrow');
  if (!row || event.target.dataset.f === 'newacc') return;
  markDirty(row);
  if (event.target.dataset.f === 'name') {
    const nameEl = row.querySelector('.edhead .who b');
    if (nameEl) nameEl.textContent = event.target.value.trim() || t('Novo jogador');
  }
});

$('editor').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target.dataset.f === 'newacc') {
    event.preventDefault();
    addAcc(event.target.closest('.edrow'));
  }
});

// Ações dos botões do card: abrir, remover botões, salvar, remover/descartar.
$('editor').addEventListener('click', async (event) => {
  const row = event.target.closest('.edrow');
  if (!row) return;
  const messageEl = row.querySelector('.rmsg');
  const id = row.dataset.id;

  if (event.target.closest('.edhead')) {
    setOpen(row, !row.classList.contains('open'));
    return;
  }
  if (event.target.closest('[data-showadd]')) {
    event.target.closest('[data-showadd]').hidden = true;
    const addBox = row.querySelector('.addacc');
    addBox.hidden = false;
    addBox.querySelector('input').focus();
    return;
  }
  if (event.target.closest('[data-addacc]')) {
    addAcc(row);
    return;
  }
  if (event.target.closest('[data-rmacc]')) {
    event.target.closest('.accrow').remove();
    markDirty(row);
    messageEl.innerHTML = '';
    return;
  }
  if (event.target.closest('[data-save]')) {
    const { errs, data } = readRow(row);
    if (errs.length) {
      messageEl.innerHTML = `<span class="err">${errs.map(esc).join('<br>')}</span>`;
      return;
    }
    const saveButton = event.target.closest('[data-save]');
    saveButton.disabled = true;
    saveButton.textContent = t('Salvando…');
    try {
      const result = await sharedRequest('PUT', '/' + encodeURIComponent(id), data);
      row.classList.remove('dirty', 'new');
      row.remove();
      applyRows([result], false);
      const newRow = $('editor').querySelector(`.edrow[data-id="${CSS.escape(id)}"]`);
      if (newRow) newRow.classList.add('flash');
    } catch (error) {
      saveButton.disabled = false;
      saveButton.textContent = t('Salvar');
      messageEl.innerHTML = `<span class="err">${esc(error.message)}</span>`;
    }
    return;
  }

  const delButton = event.target.closest('[data-del]');
  if (delButton) {
    if (row.classList.contains('new')) {
      row.remove();
      return;
    }
    if (row.classList.contains('dirty')) {
      // descarta as mudanças e volta à versão salva
      const player = state.players.find((candidate) => candidate.id === id);
      if (!player) { row.remove(); return; }
      row.insertAdjacentHTML('afterend', rowHTML(player, false));
      row.remove();
      return;
    }
    if (!delButton.classList.contains('danger')) {
      delButton.classList.add('danger');
      delButton.textContent = t('Confirmar remoção');
      setTimeout(() => {
        if (delButton.isConnected) {
          delButton.classList.remove('danger');
          delButton.textContent = t('Remover jogador');
        }
      }, 4000);
      return;
    }
    delButton.disabled = true;
    delButton.textContent = t('Removendo…');
    try {
      const result = await sharedRequest('DELETE', '/' + encodeURIComponent(id));
      row.remove();
      edOpen.delete(id);
      applyRows([result], false);
    } catch (error) {
      delButton.disabled = false;
      delButton.textContent = t('Remover jogador');
      messageEl.innerHTML = `<span class="err">${esc(error.message)}</span>`;
    }
  }
});

// Adicionar um novo jogador (card em branco já aberto e em edição).
$('addPl').onclick = () => {
  const id = 'p-' + uid();
  $('editor').insertAdjacentHTML('beforeend', rowHTML({ id, name: '', prefs: null, accounts: [] }, true));
  const newRow = $('editor').lastElementChild;
  edOpen.add(id);
  newRow.querySelector('[data-f=name]').focus();
  newRow.scrollIntoView({
    block: 'nearest',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  });
};

// =================== Atualizar todas as partidas (PR 2) ===================
// Envia as partidas recentes do grupo ao banco do Worker (POST /matches). Usa APENAS
// a lista de partidas de cada conta (/players/{acc}/matches) — nunca o detalhe de cada
// replay — e aplica três defesas contra o limite do OpenDota: list-only, parar em 429
// e travar por orçamento diário. Re-executar não duplica (os upserts do /matches são
// COALESCE/MAX-guardados).

const SYNC_MATCHES_DAYS = 60;        // janela, igual à retenção das partidas
const SYNC_MATCHES_DAILY_FLOOR = 300; // para de antemão se restarem < 300 chamadas no dia
let syncMatchesBusy = false;          // impede execuções simultâneas
// Campos projetados da lista do OpenDota (mesmos de model.js FIELDS, que são válidos).
// O account_id não precisa vir da resposta: já sabemos qual conta consultamos.
const SYNC_MATCHES_PROJECT = ['match_id', 'start_time', 'duration', 'radiant_win', 'lobby_type',
  'average_rank', 'player_slot', 'hero_id', 'kills', 'deaths', 'assists', 'heroes'];

// Contagem total e "updated_at" mais novo das partidas guardadas (um só GET /matches).
// Usado para medir quantas partidas são realmente novas e para a linha "última sincronização".
async function syncMatchesSummary() {
  try {
    const res = await fetch(WORKER + '/matches?days=365', { cache: 'no-store' });
    const json = await res.json().catch(() => null);
    const list = json && Array.isArray(json.matches) ? json.matches : [];
    return {
      count: list.length,
      last: list.length ? Math.max(...list.map(m => m.updated_at)) : null
    };
  } catch (e) {
    return { count: null, last: null };
  }
}

// Reaproveita o .msg/estado do cabeçalho para progresso/erro durante a sincronização.
function syncMatchesStatus(text) {
  const el = $('syncMatchesState');
  if (el) el.textContent = text || '';
}

// Extrai os accounts de um jogador (ou de todos) já resolvidos (accountId 32-bit).
function matchesAccountIds(players) {
  const ids = new Set();
  for (const player of players) {
    if (!player.accounts) continue;
    for (const acc of player.accounts) {
      if (acc.accountId) ids.add(acc.accountId);
    }
  }
  return [...ids];
}

// Reshape de uma partida da LISTA do OpenDota para o contrato do POST /matches.
// Cada linha da lista traz as estatísticas inline de uma conta do grupo naquela partida;
// montamos um jogador por linha (e o upsert junta as demais contas do grupo depois).
function reshapeMatchListRecord(record, accountId, groupIds) {
  const radiantWin = record.radiant_win === true || record.radiant_win === 1 ? 1 : 0;
  const num = v => Number.isInteger(v) ? v : null;
  const roster = listRoster(record, accountId, groupIds);
  return {
    match_id: record.match_id,
    start_time: record.start_time,
    duration: num(record.duration),
    radiant_win: radiantWin,
    lobby_type: num(record.lobby_type),
    average_rank: num(record.average_rank),
    radiant_score: null,
    dire_score: null,
    has_parsed: 0, // a lista não traz a versão do replay; o MAX no Worker nunca rebaixa 1 → 0
    patch: null,
    // O jogador consultado leva as estatísticas; os outros do grupo e os estranhos (sem conta) levam só o herói.
    players: roster.players.map((p, i) => ({
      account_id: p.account_id,
      player_slot: num(p.player_slot),
      hero_id: num(p.hero_id),
      lane_role: null, is_roaming: null, pos: null,
      kills: i ? null : num(record.kills), deaths: i ? null : num(record.deaths), assists: i ? null : num(record.assists),
      gold_per_min: null, xp_per_min: null, last_hits: null, denies: null,
      hero_damage: null, tower_damage: null, hero_healing: null, net_worth: null,
      obs_placed: null, sen_placed: null, camps_stacked: null, stuns: null, teamfight_participation: null
    })),
    strangers: roster.strangers
  };
}

// Envia um lote ao POST /matches, em pacotes de até MATCHES_MAX_BATCH (Worker).
async function flushMatches(matches) {
  let saved = 0, players = 0;
  for (let i = 0; i < matches.length; i += 100) {
    const chunk = matches.slice(i, i + 100);
    const body = { matches: chunk };
    const res = await fetch(WORKER + '/matches', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw Object.assign(new Error(tw(json.error) || t('Servidor respondeu {s}', { s: res.status })), { d1: /D1/.test(json.error || '') });
    }
    saved += Number(json.saved ?? 0);
    players += Number(json.players ?? 0);
  }
  return { saved, players };
}

// Orquestra a atualização de partidas. accountIds opcional restringe a um jogador.
async function syncMatches(accountIds) {
  if (syncMatchesBusy) return;
  if (accountIds && !accountIds.length) return; // botão por jogador sem contas: nada a fazer
  syncMatchesBusy = true;
  syncMatchesStatus('');
  const allButton = $('syncMatchesAll');
  if (allButton) allButton.disabled = true; // trava enquanto roda (setSync volta a habilitar)
  try {
    // Defesa 3 — orçamento diário: não começa se restarem poucas chamadas hoje.
    const od = load(OD_USE, {});
    if (od && Number.isFinite(od.remDay) && od.remDay < SYNC_MATCHES_DAILY_FLOOR) {
      syncMatchesStatus(t('Limite do dia do OpenDota baixo ({n} restantes); tente de novo amanhã.', { n: od.remDay }));
      return;
    }

    // Contas a consultar. Se foram passados accountIds (botão por jogador), usa só eles;
    // senão usa todas as contas do grupo. IDs curtos (vanity) pendentes são resolvidos.
    const scopedPlayers = accountIds && accountIds.length
      ? state.players.filter(p => p.accounts.some(a => a.accountId && accountIds.includes(a.accountId)))
      : state.players;
    if (scopedPlayers.some(p => p.accounts.some(a => a.accountId == null))) {
      await hydrate(false);
    }
    const ids = accountIds && accountIds.length
      ? accountIds
      : matchesAccountIds(state.players);

    if (!ids.length) {
      syncMatchesStatus(t('Nenhuma conta avaliada. Salve os jogadores e atualize a página.'));
      return;
    }

    // Defesa 1 — list-only: não há /matches/{id} aqui, então o teto é ~1 chamada por conta.
    const before = await syncMatchesSummary();
    const all = [];
    for (let i = 0; i < ids.length; i++) {
      syncMatchesStatus(t('conta {i} de {n}: {acc}', { i: i + 1, n: ids.length, acc: ids[i] }));
      let list;
      try {
        list = await api(`/players/${ids[i]}/matches`, { date: SYNC_MATCHES_DAYS, lobby_type: 7, project: SYNC_MATCHES_PROJECT });
      } catch (error) {
        if (error && error.rate) {
          // Defesa 2 — parar em 429: aborta o restante e informa.
          syncMatchesStatus(t('Limite do OpenDota atingido; tente de novo em um minuto.'));
          return;
        }
        if (error && error.d1) throw error;
        continue; // conta sem resposta (sem perfil etc.) — segue para a próxima
      }
      for (const rec of Array.isArray(list) ? list : []) {
        const shaped = reshapeMatchListRecord(rec, ids[i], new Set(matchesAccountIds(state.players)));
        if (shaped) all.push(shaped);
      }
    }

    if (all.length) await flushMatches(all);
    const after = await syncMatchesSummary();
    const isNew = Number.isFinite(before.count) && Number.isFinite(after.count) ? after.count - before.count : 0;
    const when = after.last ? new Date(after.last * 1000).toLocaleString(LOC()) : null;
    const newPart = Math.max(0, isNew);
    syncMatchesStatus(
      t('{n} partidas novas.', { n: newPart }) + (when ? ' ' + t('Última sincronização: {t}', { t: when }) : '')
    );
  } catch (error) {
    syncMatchesStatus(t('Erro ao atualizar partidas: {e}', { e: error.message }));
  } finally {
    syncMatchesBusy = false;
    if (allButton && sync.online === true) allButton.disabled = false;
  }
}

// Botões: atualizar todas as partidas do grupo.
if ($('syncMatchesAll')) $('syncMatchesAll').onclick = () => syncMatches();

// Atualizar as partidas de um jogador, a partir do botão no card.
$('editor').addEventListener('click', (event) => {
  const syncBtn = event.target.closest('[data-syncplayer]');
  if (!syncBtn) return;
  const row = syncBtn.closest('.edrow');
  const pid = row && row.dataset.id;
  const player = pid && state.players.find(p => p.id === pid);
  if (!player) return;
  syncMatches(matchesAccountIds([player]));
});

// Botão "Atualizar e analisar" — por jogador: atualiza o D1 e dispara a análise das
// ainda não analisadas daquele jogador (POST /reviews em lotes de 5). Manual; mensagem no .rmsg.
$('editor').addEventListener('click', (event) => {
  const pb = event.target.closest('[data-parseplayer]');
  if (!pb) return;
  const row = pb.closest('.edrow');
  const pid = row && row.dataset.id;
  const player = pid && state.players.find(p => p.id === pid);
  if (!player) return;
  updatePlayerAndParse(player, row.querySelector('.rmsg'), pb);
});

// ---------- Quantidade de partidas por jogador — contagens no card ----------
// Totais vindos de GET /matches (D1) para a janela de retenção; contamos uma partida para o jogador
// quando qualquer uma das contas resolvidas dele aparece no players[] da partida (has_parsed 0|1).
// Não roda parse nenhum aqui — só leitura; a nota de "parsadas" reflete o que já está no D1.
const MATCHES_COUNT_DAYS = SYNC_MATCHES_DAYS; // janela igual à retenção (fica clara no texto do card)
let countsByAccount = new Map(); // account_id -> {total, parsed}
let countsState = 'idle'; // idle | loading | done | err
async function loadMatchCounts() {
  if (countsState === 'loading' || countsState === 'done') return;
  countsState = 'loading'; refreshHeads();
  try {
    const j = await workerGet(`/matches?days=${MATCHES_COUNT_DAYS}`);
    const list = Array.isArray(j.matches) ? j.matches : [];
    const m = new Map();
    for (const ms of list) {
      const parsed = Number(ms.has_parsed) === 1 ? 1 : 0;
      for (const pl of ms.players || []) {
        if (!Number.isInteger(pl.account_id)) continue;
        const e = m.get(pl.account_id) || { total: 0, parsed: 0 };
        e.total += 1; e.parsed += parsed; m.set(pl.account_id, e);
      }
    }
    countsByAccount = m; countsState = 'done'; refreshHeads();
  } catch (e) {
    countsState = 'err'; refreshHeads();
  }
}
// Conta total/parsadas para um jogador somando as contas resolvidas (per-account).
function playerMatchCounts(player) {
  if (!player || !player.accounts) return null;
  let total = 0, parsed = 0, any = false;
  for (const a of player.accounts) {
    if (!Number.isInteger(a.accountId)) continue; any = true;
    const c = countsByAccount.get(a.accountId); if (!c) continue;
    total += c.total; parsed += c.parsed;
  }
  return any ? { total, parsed } : null;
}
// Chile "Partidas: N · analisadas: M" do cabeçalho (PERDA A). Neutro quando sem conta resolvida,
// sem partidas na janela, ou apenas ainda carregando/erro — nunca um 0 que pareça dado.
function matchCountsHTML(player) {
  const c = playerMatchCounts(player);
  if (!c) return `<span class="pcnt">${t('sem partidas')}</span>`; // sem conta resolvida
  if (countsState === 'loading') return `<span class="pcnt">${SK('90px', 12, 5, 1)}</span>`;
  if (countsState === 'err') return `<span class="pcnt">${t('partidas indisponíveis')}</span>`;
  if (c.total <= 0) return `<span class="pcnt">${t('sem partidas')}</span>`; // nenhuma na janela
  return `<span class="pcnt">${t('Partidas: {total} · analisadas: {parsed}', { total: c.total, parsed: c.parsed })}</span>`;
}

// ---------- Atualizar + analisar um jogador (botão no card) ----------
// Para o jogador daquele card: (1) busca as partidas recentes na janela de retenção (mesmo caminho do
// botão Atualizar existente), (2) POST /matches para deixar o D1 em dia, (3) dispara análise das ainda
// não analisadas via POST /reviews em lotes de 5 (mesmo contrato do botão Analisar do rodízio).
// Manual só; sem cron. O parse é assíncrono (OpenDota): posições aparecem em alguns minutos,
// no próximo refresh. Idempotente e seguro: o Worker usa MAX, nunca rebaixa has_parsed=1 → 0.
// Nota: RV_PARSE_POST_COUNT já é declarado em match-review.js — declará-lo aqui de novo quebraria
// o script (const global duplicada: SyntaxError) no carregamento em qualquer ordem.
let updatePlayersBusy = new Set(); // por id, para idempotência
async function updatePlayerAndParse(player, messageEl, btn) {
  if (!player || updatePlayersBusy.has(player.id)) return;
  const ids = player.accounts.filter(a => Number.isInteger(a.accountId)).map(a => a.accountId);
  if (!ids.length) { messageEl.innerHTML = `<span class="err">${t('Sem conta Steam resolvida para atualizar.')}</span>`; return; }
  updatePlayersBusy.add(player.id); btn.disabled = true;
  const ic = btn.querySelector('.ic'), lb = btn.querySelector('.lb');
  if (btn.dataset.ic === undefined && ic) btn.dataset.ic = ic.innerHTML; // guarda o ícone original na 1ª vez
  if (ic) ic.innerHTML = '<span class="spin"></span>'; if (lb) lb.textContent = t('Atualizando…');
  try {
    // 1+2) busca + POST /matches (reusa o caminho/reshape do botão Atualizar; respeita o 429 global).
    await syncMatches(ids);
    // 3) dispara análise das ainda não analisadas DESTE jogador, via POST /reviews em lotes de 5.
    const j = await workerGet(`/matches?days=${MATCHES_COUNT_DAYS}`);
    const list = Array.isArray(j.matches) ? j.matches : [];
    const mine = [], mineAll = [];
    const idset = new Set(ids);
    for (const ms of list) {
      if (!(ms.players || []).some(pl => idset.has(pl.account_id))) continue;
      mineAll.push(ms); // todas as partidas deste jogador na janela (para o "Atualizado: N")
      if (Number(ms.has_parsed) === 1) continue; // nunca rebaixa; já analisada fica fora do parse
      mine.push(ms);
    }
    // mais recentes primeiro; até 10 por clique (mesmo teto do Analisar) — sem loop infinito.
    mine.sort((a, b) => b.start_time - a.start_time);
    const send = mine.slice(0, 10);
    let asked = 0, rateBlocked = false;
    for (let i = 0; i < send.length; i += RV_PARSE_POST_COUNT) {
      const chunk = send.slice(i, i + RV_PARSE_POST_COUNT);
      const tuples = chunk.map(ms => {
        const who = (ms.players || []).map(p => [
          p.account_id, Number.isInteger(p.player_slot) ? (p.player_slot < 128 ? 1 : 0) : 0,
          Number.isInteger(p.hero_id) && p.hero_id > 0 ? p.hero_id : null,
          Number.isInteger(p.pos) && p.pos >= 1 && p.pos <= 5 ? p.pos : null,
          Number.isInteger(p.player_slot) ? p.player_slot : null
        ]);
        return [ms.match_id, ms.start_time, ms.radiant_win, Number.isInteger(ms.average_rank) && ms.average_rank >= 1 ? ms.average_rank : null, who, 0];
      });
      let r;
      try {
        r = await fetch(WORKER + '/reviews', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ matches: tuples }) });
      } catch (e) { continue; }
      if (!r.ok) { if (r.status === 429) { rateBlocked = true; } continue; }
      const answer = await r.json().catch(() => ({}));
      asked += answer.asked ?? tuples.length;
    }
    await loadMatchCountsNow(); // conta fica em dia com o que foi guardado
    const parseTxt = mine.length === 0
      ? t('sem novas para analisar.')
      : asked || rateBlocked
        ? t('análise pedida para {asked}.', { asked })
        : t('nenhum pedido de análise novo agora.');
    messageEl.innerHTML =
      `<span>${t('Atualizado: {total} partidas · {parse}', { total: mineAll.length, parse: parseTxt })}` +
      `${asked ? ` ${t('Posições aparecem em alguns minutos, no próximo refresh.')}` : ''}` +
      `${rateBlocked ? ` ${t('Limite do OpenDota atingido; o restante ficou para depois.')}` : ''}</span>`;
  } catch (e) {
    messageEl.innerHTML = `<span class="err">${t('Erro ao atualizar: {e}', { e: e.message || t('erro desconhecido') })}</span>`;
  } finally {
    updatePlayersBusy.delete(player.id); btn.disabled = false;
    if (ic && btn.dataset.ic !== undefined) ic.innerHTML = btn.dataset.ic; if (lb) lb.textContent = t('Atualizar e analisar');
  }
}
// Recalcula as contagens (lembrando de somar o que acabou de ser guardado) e redesenha cabaçalhos.
async function loadMatchCountsNow() { countsState = 'idle'; await loadMatchCounts(); }

// ---------- Notas por posição (PR 4d / Recálculo) ----------
// O Worker calcula o rating híbrido (65/35 Skill:WinRate) por posição em player_ratings e o expõe em
// GET /ratings. Aqui puxamos esse resultado e mostramos, em cada card de Jogadores, a nota por posição
// (chips "1: 78"…"5: 65"). Opção (estado aqui no código): para um jogador com várias contas, usamos a
// PRIMEIRA conta resolvida que tenha nota (a mais ativa na lista); é determinística e simples. Manual
// (CTO): não roda na carga da página — só ao clicar em Recalcular Notas.
let ratingsByAccount = new Map(); // account_id -> positions[{pos,rating,tier,skill,games,confidence}]

async function fetchRatings() {
  const res = await fetch(WORKER + '/ratings', { cache: 'no-store' });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(tw((j && j.error) || t('Worker respondeu {s}', { s: res.status })));
  ratingsByAccount = new Map((Array.isArray(j.ratings) ? j.ratings : []).map(r => [r.account_id, r.positions || []]));
  return ratingsByAccount.size;
}

// Nota por posição (1..5) de um jogador, pela primeira conta resolvida com nota.
function playerPosRatings(player) {
  if (!player) return null;
  for (const a of player.accounts) if (Number.isInteger(a.accountId) && ratingsByAccount.has(a.accountId))
    return { accountId: a.accountId, positions: ratingsByAccount.get(a.accountId) };
  return null;
}

// Chips compactos "1: 78" das notas por posição para o cabeçalho do card (headHTML).
function ratingChips(player) {
  const r = playerPosRatings(player);
  if (!r) return null;
  const pos = r.positions;
  if (!pos.length) return null;
  let anyPair = false, anyLow = false;
  const chips = pos.map(p => {
    // 1ª letra: do número mostrado (nota). 2ª letra: do skill. Poucas partidas: só "!".
    const low = p.n_eff != null && p.n_eff < LOW_N;
    const g1 = gradeOf(p.rating), g2 = Number.isFinite(p.skill) ? gradeOf(p.skill) : null;
    const c = low ? LOW_C : GRADE_C[g1];
    const what = low ? t('Amostra pequena') : g2 ? t('letra da nota {a}, letra do skill {b}', { a: g1, b: g2 }) : t('letra da nota {a}', { a: g1 });
    const tip = t('Pos {n} · nota {r} · jogos {g}', { n: p.pos, r: Math.round(p.rating), g: p.games || 0 }) + ' · ' + what;
    if (low) anyLow = true; else if (g2) anyPair = true;
    const letters = low
      ? `<b class="rl" data-lowtip="${esc(t('Amostra pequena'))}" aria-label="${esc(t('Amostra pequena'))}">!</b>`
      : `<b class="rl" style="--l:${GRADE_C[g1]}">${g1}</b>${g2 ? `<b class="rl" style="--l:${GRADE_C[g2]}">${g2}</b>` : ''}`;
    return `<i class="rchip" style="--gc:${c};--c:var(--p${p.pos})" title="${low ? '' : esc(tip)}">${p.pos}:${Math.round(p.rating)}<span class="rls">${letters}</span></i>`;
  }).join('');
  const legend = [anyPair ? t('Letras: nota, depois skill') : '', anyLow ? '! = ' + t('Amostra pequena') : ''].filter(Boolean).join(' · ');
  return `<span class="rvrat">${chips}</span>${legend ? `<span class="nr">${legend}</span>` : ''}`;
}

async function recalcRatings() {
  const btn = $('recalcRatings');
  if (!btn || btn.classList.contains('busy')) return;
  const btnIc = btn.querySelector('.ic'), btnLb = btn.querySelector('.lb');
  btn.classList.add('busy'); btn.disabled = true;
  btnIc.innerHTML = '<span class="spin"></span>'; btnLb.textContent = t('Recalculando…');
  const st = $('recalcRatingsState');
  try {
    const t0 = performance.now(); let r, j;
    try {
      r = await fetch(WORKER + '/ratings/recompute', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      j = await r.json().catch(() => ({}));
    } finally { callDone(performance.now() - t0); }
    if (!r.ok) throw new Error(tw(j.error) || t('Worker respondeu {s}', { s: r.status }));
    const accs = await fetchRatings();
    const n = Number.isInteger(j.recomputed) ? j.recomputed : accs;
    if (st) st.textContent = t('Notas recalculadas para {n} jogador(es).', { n });
    refreshHeads();
  } catch (e) {
    if (st) st.textContent = t('Não foi possível recalcular as notas: {e}', { e: e.message || t('erro desconhecido') });
  } finally {
    btn.classList.remove('busy'); btn.disabled = false;
    btnIc.innerHTML = btn.dataset.ic || btnIc.innerHTML; btnLb.textContent = t('Recalcular Notas');
  }
}
const recalcBtn = $('recalcRatings');
if (recalcBtn) { recalcBtn.dataset.ic = recalcBtn.querySelector('.ic').innerHTML; recalcBtn.onclick = () => recalcRatings(); }
