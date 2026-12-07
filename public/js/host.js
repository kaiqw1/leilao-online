(() => {
  const socket = io();
  const params = new URLSearchParams(window.location.search);

  let state = null;
  let toastTimer = null;

  // DOM refs
  const roomCodeDisplay = document.getElementById('roomCodeDisplay');
  const btnCopyCode = document.getElementById('btnCopyCode');
  const chkShowNames = document.getElementById('chkShowNames');
  const btnOpenShareModal = document.getElementById('btnOpenShareModal');
  const btnOpenOverlayModal = document.getElementById('btnOpenOverlayModal');
  const btnResetRoom = document.getElementById('btnResetRoom');

  const playerCount = document.getElementById('playerCount');
  const playersList = document.getElementById('playersList');
  const btnResetBalances = document.getElementById('btnResetBalances');
  const addManualPlayerForm = document.getElementById('addManualPlayerForm');
  const manualPlayerInput = document.getElementById('manualPlayerInput');

  const auctionStatusPill = document.getElementById('auctionStatusPill');
  const btnPhaseAuction = document.getElementById('btnPhaseAuction');
  const btnPhaseLeftovers = document.getElementById('btnPhaseLeftovers');
  const btnPhaseSummary = document.getElementById('btnPhaseSummary');
  const leftoverCount = document.getElementById('leftoverCount');
  const previewTheme = document.getElementById('previewTheme');
  const previewItem = document.getElementById('previewItem');
  const highestBidValue = document.getElementById('highestBidValue');
  const highestBidLeader = document.getElementById('highestBidLeader');
  const btnSellItem = document.getElementById('btnSellItem');
  const btnToggleAuction = document.getElementById('btnToggleAuction');
  const btnUndoBid = document.getElementById('btnUndoBid');
  const btnResetBids = document.getElementById('btnResetBids');
  const btnSkipItem = document.getElementById('btnSkipItem');
  const bidFeed = document.getElementById('bidFeed');

  const settingsForm = document.getElementById('settingsForm');
  const themeInput = document.getElementById('themeInput');
  const currencyInput = document.getElementById('currencyInput');
  const budgetInput = document.getElementById('budgetInput');
  const maxItemsInput = document.getElementById('maxItemsInput');
  const bulkItemsInput = document.getElementById('bulkItemsInput');
  const btnAddItems = document.getElementById('btnAddItems');
  const btnLoadPreset = document.getElementById('btnLoadPreset');
  const btnNextItem = document.getElementById('btnNextItem');
  const queueList = document.getElementById('queueList');

  const shareModal = document.getElementById('shareModal');
  const overlayModal = document.getElementById('overlayModal');
  const qrImage = document.getElementById('qrImage');
  const playerUrlInput = document.getElementById('playerUrlInput');
  const btnCopyPlayerUrl = document.getElementById('btnCopyPlayerUrl');
  const lanHint = document.getElementById('lanHint');
  const overlayOptionsList = document.getElementById('overlayOptionsList');
  const toast = document.getElementById('toast');

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 2600);
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  async function copyText(text, label = 'Copiado!') {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      showToast('Não foi possível copiar automaticamente.');
    }
  }

  // Join or create room as host
  const savedRoom = params.get('room') || sessionStorage.getItem('leilao_host_room') || '';
  socket.on('connect', () => {
    socket.emit('host:join', { roomCode: savedRoom || undefined }, (res) => {
      if (res && res.ok) {
        state = res.state;
        sessionStorage.setItem('leilao_host_room', state.code);
        const url = new URL(window.location.href);
        url.searchParams.set('room', state.code);
        window.history.replaceState({}, '', url.toString());
        syncSettingsInputs();
        render();
      }
    });
  });

  socket.on('room:state', (newState) => {
    const firstLoad = !state;
    state = newState;
    if (firstLoad) syncSettingsInputs();
    render();
  });

  socket.on('auction:sold', ({ winnerName, price, currency, itemTitle }) => {
    const priceLabel = price === 0 ? 'GRÁTIS 🎁' : `${currency}${price}`;
    showToast(`🔨 ${price === 0 ? 'Entregue' : 'Vendido'}! ${itemTitle} → ${winnerName} (${priceLabel})`);
  });

  function syncSettingsInputs() {
    if (!state) return;
    themeInput.value = state.theme;
    currencyInput.value = state.currency;
    budgetInput.value = state.startingBudget;
    maxItemsInput.value = state.maxItemsPerPlayer ?? 6;
    chkShowNames.checked = state.showPlayerNames;
  }

  function render() {
    if (!state) return;

    const currency = state.currency || 'R$';
    roomCodeDisplay.textContent = state.code;
    chkShowNames.checked = state.showPlayerNames;

    // Phase bar
    const phase = state.phase || 'auction';
    leftoverCount.textContent = (state.leftoverItems || []).length;
    btnPhaseAuction.classList.toggle('active', phase === 'auction');
    btnPhaseLeftovers.classList.toggle('active', phase === 'leftovers');
    btnPhaseSummary.classList.toggle('active', phase === 'summary');

    // Preview header
    previewTheme.textContent = state.theme || 'LEILÃO ONLINE';
    if (phase === 'summary') {
      previewItem.textContent = '🏆 RESUMO FINAL — QUEM LEVOU O QUÊ';
      auctionStatusPill.textContent = 'RESUMO FINAL';
      auctionStatusPill.className = 'status-pill open';
    } else if (phase === 'leftovers') {
      previewItem.textContent = `🎁 ESCOLHA DAS SOBRAS (${(state.leftoverItems || []).length} livres)`;
      auctionStatusPill.textContent = 'SOBRAS ABERTAS';
      auctionStatusPill.className = 'status-pill paused';
    } else if (state.currentItem) {
      previewItem.textContent = state.currentItem.title;
      auctionStatusPill.textContent = state.auctionOpen ? 'LANCES ABERTOS' : 'PAUSADO';
      auctionStatusPill.className = `status-pill ${state.auctionOpen ? 'open' : 'paused'}`;
    } else {
      previewItem.textContent = 'Selecione um item na fila →';
      auctionStatusPill.textContent = 'AGUARDANDO';
      auctionStatusPill.className = 'status-pill';
    }

    // Highest bid
    if (state.highestBid > 0 && state.highestBidderName) {
      highestBidValue.textContent = `${currency}${state.highestBid}`;
      highestBidLeader.textContent = `▲ Líder: ${state.highestBidderName}`;
    } else {
      highestBidValue.textContent = '—';
      highestBidLeader.textContent = state.currentItem ? 'Aguardando primeiro lance...' : 'Nenhum item ativo';
    }

    // Buttons state
    const hasItem = Boolean(state.currentItem);
    const hasBid = state.highestBid > 0 && Boolean(state.highestBidderId);
    btnSellItem.disabled = !(hasItem && hasBid);
    btnSellItem.textContent =
      hasItem && hasBid
        ? `🔨 VENDER PARA ${state.highestBidderName.toUpperCase()} (${currency}${state.highestBid})`
        : '🔨 BATER MARTELO (VENDIDO!)';

    btnToggleAuction.disabled = !hasItem;
    btnToggleAuction.textContent = state.auctionOpen ? '⏸ Pausar Lances' : '▶ Abrir Lances';
    btnUndoBid.disabled = state.bidHistoryCount === 0;
    btnResetBids.disabled = !hasBid;
    btnSkipItem.disabled = !hasItem;

    // Bid Feed
    if (state.recentBids && state.recentBids.length > 0) {
      bidFeed.innerHTML = state.recentBids
        .map(
          (b) => `
          <li>
            <span><strong>${escapeHtml(b.playerName)}</strong> deu lance</span>
            <strong style="color: var(--neon-green)">${escapeHtml(currency)}${b.amount}</strong>
          </li>
        `
        )
        .join('');
    } else {
      bidFeed.innerHTML = '<li class="empty-feed">Os lances aparecerão aqui em tempo real.</li>';
    }

    // Players
    playerCount.textContent = state.players.length;
    if (state.players.length === 0) {
      playersList.innerHTML =
        '<div class="empty-msg">Nenhum jogador conectado ainda.<br />Envie o link ou QR Code para seus amigos!</div>';
    } else {
      const nextMinBid = state.highestBid + 1;
      const maxItems = state.maxItemsPerPlayer ?? 6;
      playersList.innerHTML = state.players
        .map((p, idx) => {
          const isLeading = state.highestBidderId === p.id && p.currentBid > 0;
          const isFull = maxItems > 0 && p.items.length >= maxItems;
          const hasPassed = Boolean(p.passedCurrentItem);
          const canHostBid =
            state.currentItem && state.auctionOpen && !isLeading && !isFull && !hasPassed && p.balance >= nextMinBid;
          const canHostPass =
            state.currentItem && state.auctionOpen && !isLeading && !isFull && !hasPassed;
          const canGiveFree = Boolean(state.currentItem) && !isFull;

          const countLabel = maxItems > 0 ? `${p.items.length}/${maxItems}${isFull ? ' CHEIO' : ''}` : `${p.items.length} itens`;
          const passedTag = hasPassed && !isLeading ? '<span class="passed-badge">✋ PASSOU</span>' : '';

          const itemsHtml = p.items
            .map(
              (itm) => `
              <span class="won-chip" title="${escapeHtml(itm.title)} (${itm.price === 0 ? 'GRÁTIS' : escapeHtml(currency) + itm.price})">
                <span>${escapeHtml(itm.title.slice(0, 22))}${itm.title.length > 22 ? '…' : ''}</span>
                <button data-remove-item="${itm.id}" data-player-id="${p.id}" title="Remover e reembolsar">×</button>
              </span>
            `
            )
            .join('');

          return `
            <div class="player-card ${isLeading ? 'leading' : ''}">
              <div class="player-top">
                <div class="player-identity">
                  <span class="status-dot ${p.connected ? '' : 'offline'}" title="${p.connected ? 'Online' : 'Offline'}"></span>
                  <span class="player-name">${escapeHtml(p.name)}${p.isManual ? ' (Manual)' : ''}</span>
                  <span class="item-count-badge ${isFull ? 'full' : ''}">${countLabel}</span>
                  ${passedTag}
                </div>
                <span class="player-balance">${escapeHtml(currency)}${p.balance}</span>
              </div>

              <div class="player-controls">
                <div class="ctrl-group">
                  <button class="mini-btn" data-move="left" data-player-id="${p.id}" ${idx === 0 ? 'disabled' : ''} title="Mover para esquerda no Overlay">←</button>
                  <button class="mini-btn" data-move="right" data-player-id="${p.id}" ${idx === state.players.length - 1 ? 'disabled' : ''} title="Mover para direita no Overlay">→</button>
                  <button class="mini-btn" data-delta="-1" data-player-id="${p.id}">-1</button>
                  <button class="mini-btn" data-delta="1" data-player-id="${p.id}">+1</button>
                  <button class="mini-btn" data-delta="5" data-player-id="${p.id}">+5</button>
                </div>
                <div class="ctrl-group">
                  <button class="mini-btn free-btn" data-give-free="${p.id}" ${canGiveFree ? '' : 'disabled'} title="Entregar item atual de graça">
                    🎁 Grátis
                  </button>
                  <button class="mini-btn" data-host-pass="${p.id}" ${canHostPass ? '' : 'disabled'} title="Marcar que passou neste item">
                    ✋ Passar
                  </button>
                  <button class="mini-btn bid-btn" data-host-bid="${p.id}" ${canHostBid ? '' : 'disabled'} title="Dar lance mínimo pelo Host">
                    Lance ${escapeHtml(currency)}${nextMinBid}
                  </button>
                  <button class="mini-btn kick-btn" data-kick="${p.id}" title="Remover jogador">✕</button>
                </div>
              </div>

              ${itemsHtml ? `<div class="player-won-items">${itemsHtml}</div>` : ''}
            </div>
          `;
        })
        .join('');
    }

    // Queue
    if (state.items.length === 0) {
      queueList.innerHTML =
        '<div class="empty-msg">Fila vazia. Adicione itens acima ou clique em "Preset YouTube".</div>';
    } else {
      queueList.innerHTML = state.items
        .map((itm) => {
          let meta = 'Na fila';
          if (itm.status === 'active') meta = '🔴 AO VIVO AGORA';
          else if (itm.status === 'sold') {
            const winner = state.players.find((p) => p.id === itm.soldTo);
            const priceText = itm.soldPrice === 0 ? 'GRÁTIS 🎁' : `por ${currency}${itm.soldPrice}`;
            meta = `✅ ${itm.soldPrice === 0 ? 'Entregue' : 'Vendido'} para ${winner ? winner.name : 'Jogador'} ${priceText}`;
          } else if (itm.status === 'skipped') {
            meta = '⏭ Pulado';
          }

          const actionBtn =
            itm.status === 'active'
              ? ''
              : `<button class="mini-btn bid-btn" data-select-item="${itm.id}">${itm.status === 'pending' ? 'Leiloar' : 'Releiloar'}</button>`;

          return `
            <div class="queue-item ${itm.status}">
              <div class="queue-item-info">
                <div class="queue-item-title">${escapeHtml(itm.title)}</div>
                <div class="queue-item-meta">${escapeHtml(meta)}</div>
              </div>
              <div class="queue-item-actions">
                ${actionBtn}
                <button class="mini-btn kick-btn" data-delete-item="${itm.id}" title="Excluir item">✕</button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  // Event listeners
  btnCopyCode.addEventListener('click', () => {
    if (state) copyText(state.code, `Código ${state.code} copiado!`);
  });

  chkShowNames.addEventListener('change', () => {
    socket.emit('host:updateSettings', { showPlayerNames: chkShowNames.checked });
  });

  settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    socket.emit('host:updateSettings', {
      theme: themeInput.value,
      currency: currencyInput.value,
      startingBudget: Number(budgetInput.value),
      maxItemsPerPlayer: Number(maxItemsInput.value)
    });
    showToast('Configurações salvas!');
  });

  btnAddItems.addEventListener('click', () => {
    const lines = bulkItemsInput.value
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    socket.emit('host:addItems', { titles: lines });
    bulkItemsInput.value = '';
    showToast(`${lines.length} item(ns) adicionado(s)!`);
  });

  btnLoadPreset.addEventListener('click', () => {
    socket.emit('host:loadPreset');
    showToast('Preset "Monte seu Canal do YouTube" carregado!');
  });

  btnNextItem.addEventListener('click', () => {
    if (!state) return;
    const next = state.items.find((i) => i.status === 'pending');
    if (!next) {
      showToast('Não há mais itens pendentes na fila!');
      return;
    }
    socket.emit('host:selectItem', { itemId: next.id, openImmediately: true });
  });

  btnSellItem.addEventListener('click', () => {
    socket.emit('host:sellItem', null, (res) => {
      if (res && !res.ok) showToast(res.error);
    });
  });

  btnToggleAuction.addEventListener('click', () => socket.emit('host:toggleAuction'));
  btnUndoBid.addEventListener('click', () => socket.emit('host:undoBid'));
  btnResetBids.addEventListener('click', () => socket.emit('host:resetBids'));
  btnSkipItem.addEventListener('click', () => socket.emit('host:skipItem'));

  [btnPhaseAuction, btnPhaseLeftovers, btnPhaseSummary].forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.emit('host:setPhase', { phase: btn.dataset.phase });
    });
  });

  btnResetBalances.addEventListener('click', () => {
    if (confirm('Resetar o saldo de todos os participantes para o saldo inicial?')) {
      socket.emit('host:resetAllBalances');
      showToast('Saldos resetados!');
    }
  });

  btnResetRoom.addEventListener('click', () => {
    if (
      confirm(
        'Iniciar um novo leilão? Isso vai limpar a fila de itens, zerar as escolhas de todos e restaurar os saldos — mantendo todos os jogadores conectados na sala.'
      )
    ) {
      socket.emit('host:resetRoom');
      showToast('🧹 Sala zerada! Jogadores mantidos para o próximo leilão.');
    }
  });

  addManualPlayerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = manualPlayerInput.value.trim();
    if (!name) return;
    socket.emit('host:addManualPlayer', { name });
    manualPlayerInput.value = '';
  });

  // Delegated clicks on Players List
  playersList.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;

    if (btn.dataset.move) {
      socket.emit('host:movePlayer', {
        playerId: btn.dataset.playerId,
        direction: btn.dataset.move
      });
    } else if (btn.dataset.delta) {
      socket.emit('host:adjustBalance', {
        playerId: btn.dataset.playerId,
        delta: Number(btn.dataset.delta)
      });
    } else if (btn.dataset.giveFree) {
      socket.emit('host:giveFreeItem', { playerId: btn.dataset.giveFree }, (res) => {
        if (res && !res.ok) showToast(res.error);
      });
    } else if (btn.dataset.hostPass) {
      socket.emit('host:passForPlayer', { playerId: btn.dataset.hostPass }, (res) => {
        if (res && !res.ok) showToast(res.error);
      });
    } else if (btn.dataset.hostBid) {
      const nextBid = (state ? state.highestBid : 0) + 1;
      socket.emit('host:bidForPlayer', { playerId: btn.dataset.hostBid, amount: nextBid }, (res) => {
        if (res && !res.ok) showToast(res.error);
      });
    } else if (btn.dataset.removeItem) {
      socket.emit('host:removePlayerItem', {
        playerId: btn.dataset.playerId,
        itemId: btn.dataset.removeItem,
        refund: true
      });
      showToast('Item removido e valor reembolsado!');
    } else if (btn.dataset.kick) {
      if (confirm('Remover este participante da sala?')) {
        socket.emit('host:kickPlayer', { playerId: btn.dataset.kick });
      }
    }
  });

  // Delegated clicks on Queue List
  queueList.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.selectItem) {
      socket.emit('host:selectItem', { itemId: btn.dataset.selectItem, openImmediately: true });
    } else if (btn.dataset.deleteItem) {
      socket.emit('host:removeItem', { itemId: btn.dataset.deleteItem });
    }
  });

  // Modals
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });

  [shareModal, overlayModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  });

  btnOpenShareModal.addEventListener('click', async () => {
    if (!state) return;
    const playUrl = `${window.location.origin}/play?room=${state.code}`;
    playerUrlInput.value = playUrl;
    shareModal.classList.remove('hidden');

    try {
      const res = await fetch(`/api/qr?text=${encodeURIComponent(playUrl)}`);
      const data = await res.json();
      if (data.dataUrl) qrImage.src = data.dataUrl;
    } catch {
      // ignore
    }

    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      try {
        const net = await (await fetch('/api/network-info')).json();
        if (net.addresses && net.addresses.length > 0) {
          const lanUrl = `http://${net.addresses[0]}:${net.port}/play?room=${state.code}`;
          lanHint.innerHTML = `<strong>Dica Wi-Fi Local:</strong> Como você abriu via <code>localhost</code>, celulares no mesmo Wi-Fi podem usar:<br /><code>${escapeHtml(lanUrl)}</code><br />Para amigos à distância, use um túnel (ex: Cloudflare Tunnel) ou hospede no Render.`;
          lanHint.classList.remove('hidden');
        }
      } catch {
        // ignore
      }
    } else {
      lanHint.classList.add('hidden');
    }
  });

  btnCopyPlayerUrl.addEventListener('click', () => {
    copyText(playerUrlInput.value, 'Link dos jogadores copiado!');
  });

  btnOpenOverlayModal.addEventListener('click', () => {
    if (!state) return;
    const origin = window.location.origin;
    const options = [
      {
        title: 'OBS Studio — Fundo Transparente (Recomendado)',
        desc: 'Adicione como Browser Source (1920×1080) por cima das câmeras ou da chamada.',
        url: `${origin}/overlay?room=${state.code}&bg=transparent`
      },
      {
        title: 'Discord / Tela Cheia — Fundo Estúdio',
        desc: 'Fundo escuro neon pronto para compartilhar tela diretamente no Discord.',
        url: `${origin}/overlay?room=${state.code}&bg=studio`
      },
      {
        title: 'Chroma Key Azul (#0047FF)',
        desc: 'Ideal para recorte Chroma Key (não recorta o saldo verde neon!).',
        url: `${origin}/overlay?room=${state.code}&bg=chroma-blue`
      },
      {
        title: 'Chroma Key Magenta (#FF00FF)',
        desc: 'Alternativa de Chroma Key segura para o saldo verde e cards vermelhos.',
        url: `${origin}/overlay?room=${state.code}&bg=chroma-magenta`
      }
    ];

    overlayOptionsList.innerHTML = options
      .map(
        (opt, i) => `
        <div class="overlay-option-row">
          <div class="overlay-option-top">
            <div>
              <strong>${opt.title}</strong>
              <div><span>${opt.desc}</span></div>
            </div>
          </div>
          <div class="copy-row">
            <input type="text" value="${opt.url}" readonly id="ovUrl${i}" />
            <button class="btn btn-secondary" data-copy-ov="${opt.url}">Copiar</button>
            <a class="btn btn-accent" href="${opt.url}" target="_blank" style="text-decoration:none;">Abrir</a>
          </div>
        </div>
      `
      )
      .join('');

    overlayModal.classList.remove('hidden');
  });

  overlayOptionsList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-copy-ov]');
    if (!btn) return;
    copyText(btn.dataset.copyOv, 'Link do Overlay copiado!');
  });
})();
