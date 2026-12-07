(() => {
  const socket = io();
  const params = new URLSearchParams(window.location.search);

  const connectOverlay = document.getElementById('connectOverlay');
  const connectForm = document.getElementById('connectForm');
  const roomCodeInput = document.getElementById('roomCodeInput');
  const connectError = document.getElementById('connectError');
  const toolbarRoom = document.getElementById('toolbarRoom');
  const btnToggleSfx = document.getElementById('btnToggleSfx');
  const bgSelect = document.getElementById('bgSelect');

  const topBar = document.getElementById('topBar');
  const themeLabel = document.getElementById('themeLabel');
  const itemBanner = document.getElementById('itemBanner');
  const itemBannerText = document.getElementById('itemBannerText');
  const pausedTag = document.getElementById('pausedTag');
  const soldBanner = document.getElementById('soldBanner');
  const soldBannerText = document.getElementById('soldBannerText');
  const playersStage = document.getElementById('playersStage');
  const summaryScreen = document.getElementById('summaryScreen');
  const summaryHeaderPill = document.getElementById('summaryHeaderPill');
  const summaryColumns = document.getElementById('summaryColumns');

  let currentRoomCode = (params.get('room') || '').toUpperCase().trim();
  let sfxEnabled = params.get('sfx') !== '0';
  let prevState = null;
  let soldTimer = null;
  let audioCtx = null;

  // Apply background mode
  function setBgMode(mode) {
    const valid = ['transparent', 'studio', 'chroma-blue', 'chroma-magenta'];
    const chosen = valid.includes(mode) ? mode : 'transparent';
    document.body.className = `bg-${chosen}`;
    bgSelect.value = chosen;
  }

  setBgMode(params.get('bg') || 'transparent');

  bgSelect.addEventListener('change', () => {
    setBgMode(bgSelect.value);
    const url = new URL(window.location.href);
    url.searchParams.set('bg', bgSelect.value);
    window.history.replaceState({}, '', url.toString());
  });

  function updateSfxButton() {
    btnToggleSfx.textContent = sfxEnabled ? '🔊 Som: ON' : '🔇 Som: OFF';
  }
  updateSfxButton();

  btnToggleSfx.addEventListener('click', () => {
    sfxEnabled = !sfxEnabled;
    updateSfxButton();
  });

  // Synthesized lightweight Web Audio SFX
  function playTone(freq, duration, type = 'sine', volume = 0.12, delay = 0) {
    if (!sfxEnabled) return;
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const now = audioCtx.currentTime + delay;

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Audio blocked by autoplay policy until interaction — safe to ignore
    }
  }

  function playBidSound() {
    playTone(520, 0.08, 'triangle', 0.14, 0);
    playTone(760, 0.12, 'triangle', 0.14, 0.05);
  }

  function playSoldSound() {
    playTone(523.25, 0.14, 'triangle', 0.16, 0);
    playTone(659.25, 0.14, 'triangle', 0.16, 0.1);
    playTone(783.99, 0.28, 'triangle', 0.18, 0.2);
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function joinOverlay(code) {
    const clean = code.toUpperCase().trim();
    if (!clean) return;
    connectError.textContent = '';

    socket.emit('overlay:join', { roomCode: clean }, (res) => {
      if (!res || !res.ok) {
        connectOverlay.classList.remove('hidden');
        connectError.textContent = (res && res.error) || 'Sala não encontrada.';
        return;
      }
      currentRoomCode = clean;
      toolbarRoom.textContent = `SALA: ${clean}`;
      connectOverlay.classList.add('hidden');
      const url = new URL(window.location.href);
      url.searchParams.set('room', clean);
      window.history.replaceState({}, '', url.toString());
      renderState(res.state);
    });
  }

  connectForm.addEventListener('submit', (e) => {
    e.preventDefault();
    joinOverlay(roomCodeInput.value);
  });

  function renderState(state) {
    if (!state) return;

    const prevItemId = prevState ? prevState.currentItemId : null;
    const prevPlayersMap = new Map();
    if (prevState && prevState.players) {
      for (const p of prevState.players) {
        prevPlayersMap.set(p.id, p);
      }
    }

    const currency = state.currency || 'R$';

    // SUMMARY PHASE ("QUEM LEVOU O QUÊ")
    if (state.phase === 'summary') {
      topBar.classList.add('hidden');
      playersStage.classList.add('hidden');
      soldBanner.classList.add('hidden');
      summaryScreen.classList.remove('hidden');

      summaryHeaderPill.textContent = `${state.theme || 'LEILÃO'} — QUEM LEVOU O QUÊ`;

      const players = state.players || [];
      summaryColumns.innerHTML = players
        .map((p) => {
          const rowsHtml =
            p.items.length > 0
              ? p.items
                  .map((itm) => {
                    const firstLetter = (itm.title.trim()[0] || '?').toUpperCase();
                    const priceText = itm.price === 0 ? 'GRÁTIS' : `${escapeHtml(currency)}${itm.price}`;
                    return `
                      <div class="summary-item-row">
                        <span class="summary-letter-badge">${escapeHtml(firstLetter)}</span>
                        <span class="summary-item-name">${escapeHtml(itm.title)}</span>
                        <span class="summary-item-price">${priceText}</span>
                      </div>
                    `;
                  })
                  .join('')
              : '<div class="summary-empty">Nenhum item</div>';

          return `
            <div class="summary-card">
              <div class="summary-card-header">${escapeHtml(p.name)}</div>
              <div class="summary-items-list">${rowsHtml}</div>
              <div class="summary-card-footer">
                <div class="summary-stat-spent">
                  <span>GASTOU</span>
                  <span>${escapeHtml(currency)}${p.totalSpent ?? 0}</span>
                </div>
                <div class="summary-stat-left">
                  <span>SOBROU</span>
                  <span>${escapeHtml(currency)}${p.balance}</span>
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      prevState = state;
      return;
    }

    // NORMAL AUCTION OR LEFTOVERS PHASE
    summaryScreen.classList.add('hidden');
    topBar.classList.remove('hidden');
    playersStage.classList.remove('hidden');

    // Header: Theme + Active Item
    themeLabel.textContent = state.theme || 'LEILÃO ONLINE';

    if (state.phase === 'leftovers') {
      itemBanner.classList.remove('idle');
      const count = (state.leftoverItems || []).length;
      itemBannerText.textContent =
        count > 0
          ? `ESCOLHA DAS SOBRAS — ${count} ${count === 1 ? 'ITEM LIVRE' : 'ITENS LIVRES'}`
          : 'ESCOLHA DAS SOBRAS — TODOS OS ITENS PEGOS';
      pausedTag.classList.add('hidden');
    } else if (state.currentItem) {
      itemBanner.classList.remove('idle');
      itemBannerText.textContent = state.currentItem.title;
      pausedTag.classList.toggle('hidden', state.auctionOpen);

      if (prevItemId !== state.currentItemId) {
        itemBanner.classList.remove('pop');
        void itemBanner.offsetWidth;
        itemBanner.classList.add('pop');
      }
    } else {
      itemBanner.classList.add('idle');
      itemBannerText.textContent = 'AGUARDANDO PRÓXIMO ITEM...';
      pausedTag.classList.add('hidden');
    }

    // Players stage
    const players = state.players || [];
    playersStage.classList.toggle('many-players', players.length >= 4);

    if (players.length === 0) {
      playersStage.innerHTML = `<div class="empty-stage-hint">Aguardando participantes entrarem na sala <strong>${escapeHtml(state.code)}</strong>...</div>`;
      prevState = state;
      return;
    }

    playersStage.innerHTML = players
      .map((p) => {
        const prevP = prevPlayersMap.get(p.id);
        const prevItemsCount = prevP ? prevP.items.length : p.items.length;
        const prevBid = prevP ? prevP.currentBid : 0;
        const prevBalance = prevP ? prevP.balance : p.balance;

        const isLeading = state.highestBidderId === p.id && p.currentBid > 0;
        const bidChanged = p.currentBid > 0 && p.currentBid !== prevBid;
        const balanceChanged = p.balance !== prevBalance;

        const cardsHtml = p.items
          .map((itm, idx) => {
            const isNew = idx >= prevItemsCount;
            return `<div class="acquired-card ${isNew ? 'new-card' : ''}">${escapeHtml(itm.title)}</div>`;
          })
          .join('');

        let bidHtml = '';
        if (state.phase === 'auction' && p.passedCurrentItem && !isLeading) {
          bidHtml = `<div class="bid-pill passed">✋ PASSOU</div>`;
        } else if (p.currentBid > 0) {
          const pillClass = isLeading ? 'leading' : 'normal';
          const triangle = isLeading ? '<span class="bid-triangle">▲</span>' : '';
          bidHtml = `
            <div class="bid-pill ${pillClass} ${bidChanged ? 'bump' : ''}">
              ${triangle}<span>LANCE ${escapeHtml(currency)}${p.currentBid}</span>
            </div>
          `;
        }

        const nameHtml = state.showPlayerNames
          ? `<div class="player-name-tag">${escapeHtml(p.name)}</div>`
          : '';

        return `
          <div class="player-col ${p.connected ? '' : 'disconnected'}">
            ${nameHtml}
            <div class="acquired-grid">${cardsHtml}</div>
            <div class="bid-slot">${bidHtml}</div>
            <div class="balance-value ${balanceChanged ? 'changed' : ''}">${escapeHtml(currency)}${p.balance}</div>
          </div>
        `;
      })
      .join('');

    prevState = state;
  }

  socket.on('room:state', (state) => {
    renderState(state);
  });

  socket.on('auction:bid', () => {
    playBidSound();
  });

  socket.on('auction:sold', ({ winnerName, price, currency }) => {
    playSoldSound();
    soldBannerText.textContent =
      price === 0
        ? `ENTREGUE GRÁTIS PARA ${winnerName}!`
        : `VENDIDO PARA ${winnerName} POR ${currency}${price}!`;
    soldBanner.classList.remove('hidden');
    clearTimeout(soldTimer);
    soldTimer = setTimeout(() => {
      soldBanner.classList.add('hidden');
    }, 3500);
  });

  socket.on('connect', () => {
    if (currentRoomCode) {
      joinOverlay(currentRoomCode);
    } else {
      connectOverlay.classList.remove('hidden');
    }
  });
})();
