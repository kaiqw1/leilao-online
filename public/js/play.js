(() => {
  const socket = io();
  const params = new URLSearchParams(window.location.search);

  const STORAGE_KEY = 'leilao_online_player';

  const joinScreen = document.getElementById('joinScreen');
  const gameScreen = document.getElementById('gameScreen');
  const joinForm = document.getElementById('joinForm');
  const inputRoomCode = document.getElementById('inputRoomCode');
  const inputPlayerName = document.getElementById('inputPlayerName');
  const joinError = document.getElementById('joinError');

  const headerPlayerName = document.getElementById('headerPlayerName');
  const headerRoomCode = document.getElementById('headerRoomCode');
  const btnLeave = document.getElementById('btnLeave');

  const itemCard = document.getElementById('itemCard');
  const playTheme = document.getElementById('playTheme');
  const playItemTitle = document.getElementById('playItemTitle');
  const itemStateBadge = document.getElementById('itemStateBadge');

  const myBalance = document.getElementById('myBalance');
  const leaderBox = document.getElementById('leaderBox');
  const highestBid = document.getElementById('highestBid');
  const highestLeader = document.getElementById('highestLeader');

  const bidControls = document.getElementById('bidControls');
  const btnQuick1 = document.getElementById('btnQuick1');
  const btnQuick2 = document.getElementById('btnQuick2');
  const btnQuick5 = document.getElementById('btnQuick5');
  const btnAllIn = document.getElementById('btnAllIn');
  const customBidForm = document.getElementById('customBidForm');
  const customBidInput = document.getElementById('customBidInput');
  const btnCustomBid = document.getElementById('btnCustomBid');
  const btnPassItem = document.getElementById('btnPassItem');
  const bidFeedback = document.getElementById('bidFeedback');

  const leftoversSection = document.getElementById('leftoversSection');
  const leftoversPool = document.getElementById('leftoversPool');
  const leftoversSlotCount = document.getElementById('leftoversSlotCount');
  const leftoversMyList = document.getElementById('leftoversMyList');
  const leftoversFeedback = document.getElementById('leftoversFeedback');

  const playerSummarySection = document.getElementById('playerSummarySection');
  const psHeaderPill = document.getElementById('psHeaderPill');
  const psCards = document.getElementById('psCards');
  const tabsSection = document.getElementById('tabsSection');

  const myItemsCount = document.getElementById('myItemsCount');
  const allPlayersCount = document.getElementById('allPlayersCount');
  const myItemsGrid = document.getElementById('myItemsGrid');
  const scoreboardList = document.getElementById('scoreboardList');
  const soldToast = document.getElementById('soldToast');

  let session = loadSession();
  let state = null;
  let feedbackTimer = null;
  let soldTimer = null;

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(data) {
    session = data;
    try {
      if (data) localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function showFeedback(msg, type = '') {
    bidFeedback.textContent = msg;
    bidFeedback.className = `bid-feedback ${type}`;
    clearTimeout(feedbackTimer);
    if (msg) {
      feedbackTimer = setTimeout(() => {
        bidFeedback.textContent = '';
        bidFeedback.className = 'bid-feedback';
      }, 2500);
    }
  }

  // Prefill room code from URL (?room=XXXX)
  const urlRoom = (params.get('room') || '').toUpperCase().trim();
  if (urlRoom) {
    inputRoomCode.value = urlRoom;
  } else if (session && session.roomCode) {
    inputRoomCode.value = session.roomCode;
  }
  if (session && session.name) {
    inputPlayerName.value = session.name;
  }

  function doJoin({ roomCode, name, playerId }) {
    joinError.textContent = '';
    socket.emit('player:join', { roomCode, name, playerId }, (res) => {
      if (!res || !res.ok) {
        joinError.textContent = (res && res.error) || 'Não foi possível entrar na sala.';
        joinScreen.classList.remove('hidden');
        gameScreen.classList.add('hidden');
        return;
      }

      saveSession({
        roomCode: res.state.code,
        playerId: res.playerId,
        name
      });

      const url = new URL(window.location.href);
      url.searchParams.set('room', res.state.code);
      window.history.replaceState({}, '', url.toString());

      state = res.state;
      joinScreen.classList.add('hidden');
      gameScreen.classList.remove('hidden');
      render();
    });
  }

  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const roomCode = inputRoomCode.value.toUpperCase().trim();
    const name = inputPlayerName.value.trim();
    if (!roomCode || !name) return;

    const existingId =
      session && session.roomCode === roomCode && session.name.toLowerCase() === name.toLowerCase()
        ? session.playerId
        : undefined;

    doJoin({ roomCode, name, playerId: existingId });
  });

  btnLeave.addEventListener('click', () => {
    if (confirm('Deseja sair desta sala?')) {
      saveSession(null);
      window.location.href = '/play';
    }
  });

  // Auto-reconnect if saved session matches URL room (or no URL room)
  socket.on('connect', () => {
    if (session && session.roomCode && session.playerId) {
      if (!urlRoom || urlRoom === session.roomCode) {
        doJoin(session);
      }
    }
  });

  socket.on('room:state', (newState) => {
    if (!session) return;
    const stillInRoom = newState.players.some((p) => p.id === session.playerId);
    if (!stillInRoom) {
      // Kicked by host
      saveSession(null);
      joinError.textContent = 'Você foi removido da sala pelo Host.';
      joinScreen.classList.remove('hidden');
      gameScreen.classList.add('hidden');
      return;
    }
    state = newState;
    render();
  });

  socket.on('auction:sold', ({ itemTitle, winnerId, winnerName, price, currency }) => {
    const isMe = session && winnerId === session.playerId;
    const isFree = price === 0;
    if (isMe) {
      soldToast.textContent = isFree
        ? `🎁 VOCÊ RECEBEU "${itemTitle}" DE GRAÇA!`
        : `🎉 VOCÊ ARREMATOU "${itemTitle}" POR ${currency}${price}!`;
    } else {
      soldToast.textContent = isFree
        ? `🎁 ${winnerName} recebeu "${itemTitle}" de graça`
        : `🔨 ${winnerName} arrematou "${itemTitle}" por ${currency}${price}`;
    }
    soldToast.classList.remove('hidden');
    if (isMe && navigator.vibrate) navigator.vibrate([40, 40, 80]);
    clearTimeout(soldTimer);
    soldTimer = setTimeout(() => soldToast.classList.add('hidden'), 3500);
  });

  function sendBid(amount) {
    socket.emit('player:bid', { amount }, (res) => {
      if (res && res.ok) {
        if (navigator.vibrate) navigator.vibrate(25);
        showFeedback(`Lance de ${state.currency}${amount} enviado!`, 'ok');
        customBidInput.value = '';
      } else {
        showFeedback((res && res.error) || 'Erro ao enviar lance.', 'error');
      }
    });
  }

  [btnQuick1, btnQuick2, btnQuick5].forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state) return;
      const add = Number(btn.dataset.add);
      const target = state.highestBid + add;
      sendBid(target);
    });
  });

  btnAllIn.addEventListener('click', () => {
    if (!state || !session) return;
    const me = state.players.find((p) => p.id === session.playerId);
    if (!me) return;
    if (confirm(`Tem certeza que quer dar ALL-IN de ${state.currency}${me.balance}?`)) {
      sendBid(me.balance);
    }
  });

  customBidForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = Number(customBidInput.value);
    if (!val) return;
    sendBid(val);
  });

  btnPassItem.addEventListener('click', () => {
    socket.emit('player:pass', null, (res) => {
      if (res && res.ok) {
        if (navigator.vibrate) navigator.vibrate(20);
        showFeedback('Você passou neste item.', 'ok');
      } else {
        showFeedback((res && res.error) || 'Não foi possível passar.', 'error');
      }
    });
  });

  leftoversPool.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-claim-leftover]');
    if (!btn) return;
    socket.emit('player:claimLeftover', { itemId: btn.dataset.claimLeftover }, (res) => {
      if (res && res.ok) {
        if (navigator.vibrate) navigator.vibrate(25);
        leftoversFeedback.textContent = 'Item adicionado ao seu inventário!';
        leftoversFeedback.className = 'bid-feedback ok';
      } else {
        leftoversFeedback.textContent = (res && res.error) || 'Erro ao pegar item.';
        leftoversFeedback.className = 'bid-feedback error';
      }
    });
  });

  leftoversMyList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-return-leftover]');
    if (!btn) return;
    socket.emit('player:returnLeftover', { itemId: btn.dataset.returnLeftover }, (res) => {
      if (res && res.ok) {
        leftoversFeedback.textContent = 'Item devolvido para as sobras! Agora escolha outro.';
        leftoversFeedback.className = 'bid-feedback ok';
      } else {
        leftoversFeedback.textContent = (res && res.error) || 'Não foi possível devolver.';
        leftoversFeedback.className = 'bid-feedback error';
      }
    });
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('myItemsTab').classList.add('hidden');
      document.getElementById('scoreboardTab').classList.add('hidden');
      document.getElementById(btn.dataset.tab).classList.remove('hidden');
    });
  });

  function render() {
    if (!state || !session) return;

    const me = state.players.find((p) => p.id === session.playerId);
    if (!me) return;

    const currency = state.currency || 'R$';
    const maxItems = state.maxItemsPerPlayer ?? 6;
    const isFull = maxItems > 0 && me.items.length >= maxItems;

    headerPlayerName.textContent = me.name;
    headerRoomCode.textContent = `SALA ${state.code}`;

    // Toggle phase sections
    const phase = state.phase || 'auction';
    const statsRow = document.querySelector('.stats-row');

    if (phase === 'summary') {
      itemCard.classList.add('hidden');
      statsRow.classList.add('hidden');
      bidControls.classList.add('hidden');
      leftoversSection.classList.add('hidden');
      tabsSection.classList.add('hidden');
      playerSummarySection.classList.remove('hidden');

      psHeaderPill.textContent = `${state.theme || 'LEILÃO'} — QUEM LEVOU O QUÊ`;
      psCards.innerHTML = state.players
        .map((p) => {
          const rows =
            p.items.length > 0
              ? p.items
                  .map((itm) => {
                    const letter = (itm.title.trim()[0] || '?').toUpperCase();
                    const pTxt = itm.price === 0 ? 'GRÁTIS' : `${escapeHtml(currency)}${itm.price}`;
                    return `
                      <div class="ps-item-row">
                        <span class="ps-letter">${escapeHtml(letter)}</span>
                        <span class="ps-item-title">${escapeHtml(itm.title)}</span>
                        <span class="ps-item-price">${pTxt}</span>
                      </div>
                    `;
                  })
                  .join('')
              : '<div class="empty-tab">Nenhum item</div>';

          return `
            <div class="ps-card">
              <div class="ps-card-head">${escapeHtml(p.name)}</div>
              <div class="ps-card-items">${rows}</div>
              <div class="ps-card-foot">
                <div class="ps-foot-spent"><span>GASTOU</span><span>${escapeHtml(currency)}${p.totalSpent ?? 0}</span></div>
                <div class="ps-foot-left"><span>SOBROU</span><span>${escapeHtml(currency)}${p.balance}</span></div>
              </div>
            </div>
          `;
        })
        .join('');
      return;
    }

    playerSummarySection.classList.add('hidden');
    itemCard.classList.remove('hidden');
    statsRow.classList.remove('hidden');
    tabsSection.classList.remove('hidden');

    if (phase === 'leftovers') {
      bidControls.classList.add('hidden');
      leftoversSection.classList.remove('hidden');

      playTheme.textContent = state.theme || 'LEILÃO ONLINE';
      itemCard.classList.remove('idle');
      playItemTitle.textContent = '🎁 ESCOLHA DAS SOBRAS (ITENS LIVRES)';
      itemStateBadge.classList.add('hidden');

      myBalance.textContent = `${currency}${me.balance}`;
      leaderBox.classList.remove('is-me');
      highestBid.textContent = `${(state.leftoverItems || []).length}`;
      highestLeader.textContent = 'Itens livres disponíveis';

      leftoversSlotCount.textContent = maxItems > 0 ? `${me.items.length}/${maxItems}` : `${me.items.length}`;

      const leftovers = state.leftoverItems || [];
      if (leftovers.length === 0) {
        leftoversPool.innerHTML = '<div class="empty-tab">Nenhum item livre restante no momento!</div>';
      } else {
        leftoversPool.innerHTML = leftovers
          .map(
            (itm) => `
            <div class="leftover-item-row">
              <span class="leftover-item-title">${escapeHtml(itm.title)}</span>
              <button class="btn-claim-leftover" data-claim-leftover="${itm.id}" ${isFull ? 'disabled' : ''}>
                + PEGAR GRÁTIS
              </button>
            </div>
          `
          )
          .join('');
      }

      if (me.items.length === 0) {
        leftoversMyList.innerHTML = '<div class="empty-tab">Você ainda não tem itens. Pegue nas sobras acima!</div>';
      } else {
        leftoversMyList.innerHTML = me.items
          .map((itm) => {
            const action = itm.locked
              ? '<span class="locked-badge">🔒 Fixo (Leilão)</span>'
              : `<button class="btn-return-leftover" data-return-leftover="${itm.id}">🔄 Devolver / Trocar</button>`;
            const tag = itm.locked
              ? itm.price === 0
                ? 'Entregue no leilão'
                : `Arrematado por ${escapeHtml(currency)}${itm.price}`
              : 'Pego nas sobras (pode trocar)';
            return `
              <div class="my-inv-row">
                <div class="my-inv-info">
                  <div class="my-inv-title">${escapeHtml(itm.title)}</div>
                  <div class="my-inv-tag">${tag}</div>
                </div>
                ${action}
              </div>
            `;
          })
          .join('');
      }
    } else {
      bidControls.classList.remove('hidden');
      leftoversSection.classList.add('hidden');

      // Item Banner
      playTheme.textContent = state.theme || 'LEILÃO ONLINE';
      if (state.currentItem) {
        itemCard.classList.remove('idle');
        playItemTitle.textContent = state.currentItem.title;
        itemStateBadge.classList.toggle('hidden', state.auctionOpen);
      } else {
        itemCard.classList.add('idle');
        playItemTitle.textContent = 'AGUARDANDO PRÓXIMO ITEM...';
        itemStateBadge.classList.add('hidden');
      }

      // Balance & Leader
      myBalance.textContent = `${currency}${me.balance}`;
      const isLeading = state.highestBidderId === me.id && state.highestBid > 0;
      leaderBox.classList.toggle('is-me', isLeading);

      if (state.highestBid > 0 && state.highestBidderName) {
        highestBid.textContent = `${isLeading ? '▲ ' : ''}${currency}${state.highestBid}`;
        highestLeader.textContent = isLeading ? 'VOCÊ ESTÁ NA FRENTE!' : `Líder: ${state.highestBidderName}`;
      } else {
        highestBid.textContent = '—';
        highestLeader.textContent = state.currentItem ? 'Dê o primeiro lance!' : 'Aguardando Host';
      }

      // Bid buttons availability
      const hasPassed = Boolean(me.passedCurrentItem);
      const canBidBase = Boolean(state.currentItem) && state.auctionOpen && !isLeading && !isFull && !hasPassed;
      const minBid = state.highestBid + 1;

      const v1 = state.highestBid + 1;
      const v2 = state.highestBid + 2;
      const v5 = state.highestBid + 5;

      btnQuick1.querySelector('.q-val').textContent = `${currency}${v1}`;
      btnQuick1.disabled = !canBidBase || v1 > me.balance;

      btnQuick2.querySelector('.q-val').textContent = `${currency}${v2}`;
      btnQuick2.disabled = !canBidBase || v2 > me.balance;

      btnQuick5.querySelector('.q-val').textContent = `${currency}${v5}`;
      btnQuick5.disabled = !canBidBase || v5 > me.balance;

      btnAllIn.querySelector('.q-val').textContent = `${currency}${me.balance}`;
      btnAllIn.disabled = !canBidBase || me.balance <= state.highestBid;

      customBidInput.min = minBid;
      customBidInput.max = me.balance;
      customBidInput.placeholder = isFull
        ? `Limite de ${maxItems} itens atingido`
        : hasPassed
          ? 'Você passou neste item'
          : canBidBase
            ? `Mínimo ${currency}${minBid}...`
            : 'Lances bloqueados';
      customBidInput.disabled = !canBidBase || me.balance < minBid;
      btnCustomBid.disabled = !canBidBase || me.balance < minBid;

      // Pass button: cannot press if leading, full, paused, no item, or already passed
      const canPass = Boolean(state.currentItem) && state.auctionOpen && !isLeading && !isFull && !hasPassed;
      btnPassItem.disabled = !canPass;
      btnPassItem.classList.toggle('passed', hasPassed);
      if (hasPassed) {
        btnPassItem.textContent = '✅ VOCÊ PASSOU NESTE ITEM';
      } else if (isLeading) {
        btnPassItem.textContent = '▲ VOCÊ ESTÁ NA LIDERANÇA (NÃO PODE PASSAR)';
      } else {
        btnPassItem.textContent = '✋ NÃO DAR MAIS LANCES (PASSAR)';
      }

      if (isFull && !bidFeedback.textContent) {
        bidFeedback.textContent = `Você já completou o limite de ${maxItems} itens!`;
        bidFeedback.className = 'bid-feedback';
      }
    }

    // My Items
    myItemsCount.textContent = maxItems > 0 ? `${me.items.length}/${maxItems}` : `${me.items.length}`;
    if (me.items.length === 0) {
      myItemsGrid.innerHTML = '<div class="empty-tab">Você ainda não arrematou nenhum item.</div>';
    } else {
      myItemsGrid.innerHTML = me.items
        .map(
          (itm) => `
          <div class="mini-acquired-card">
            <span>${escapeHtml(itm.title)}</span>
            <span class="mini-acquired-price">${itm.price === 0 ? 'GRÁTIS' : escapeHtml(currency) + itm.price}</span>
          </div>
        `
        )
        .join('');
    }

    // Scoreboard
    allPlayersCount.textContent = state.players.length;
    scoreboardList.innerHTML = state.players
      .map((p) => {
        const pLeading = state.highestBidderId === p.id && p.currentBid > 0;
        const bidBadge =
          p.currentBid > 0
            ? `<span class="score-bid ${pLeading ? 'leading' : ''}">${pLeading ? '▲ ' : ''}${escapeHtml(currency)}${p.currentBid}</span>`
            : '';
        const itemsSummary =
          p.items.length > 0
            ? p.items.map((i) => i.title).join(' • ')
            : 'Nenhum item ainda';

        return `
          <div class="score-row ${pLeading ? 'leading' : ''}">
            <div class="score-top">
              <span class="score-name">${escapeHtml(p.name)}${p.id === me.id ? ' (Você)' : ''}</span>
              <div class="score-right">
                ${bidBadge}
                <span class="score-balance">${escapeHtml(currency)}${p.balance}</span>
              </div>
            </div>
            <div class="score-items">${escapeHtml(itemsSummary)}</div>
          </div>
        `;
      })
      .join('');
  }
})();
