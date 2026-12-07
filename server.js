const express = require('express');
const http = require('http');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Clean routes
app.get('/host', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'host.html'));
});

app.get('/play', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'play.html'));
});

app.get('/overlay', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'overlay.html'));
});

// QR Code API endpoint
app.get('/api/qr', async (req, res) => {
  const text = req.query.text;
  if (!text) return res.status(400).json({ error: 'Missing text parameter' });
  try {
    const dataUrl = await QRCode.toDataURL(text, {
      width: 280,
      margin: 2,
      color: { dark: '#111111', light: '#FFFFFF' }
    });
    res.json({ dataUrl });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// Local LAN IP helper for easy Wi-Fi testing
app.get('/api/network-info', (req, res) => {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push(iface.address);
      }
    }
  }
  res.json({ addresses, port: PORT });
});

// ==========================================
// IN-MEMORY ROOM STORE
// ==========================================
const rooms = new Map();

const PRESET_YOUTUBE = {
  theme: 'MONTE SEU CANAL DO YOUTUBE',
  startingBudget: 30,
  items: [
    'JORGE (COM TOTAL LIBERDADE CRIATIVA)',
    'REACT DE FOFOCA E TRETA DA INTERNET',
    'IDOSO DE BOTECO SEM FILTRO',
    'THUMBNAIL AGRESSIVA COM CÍRCULO E SETA VERMELHA',
    'PEGADINHAS "SOCIAIS" RUINS',
    'TÍTULO DE VÍDEO EM CAIXA ALTA CLICKBAIT',
    'CÂMERA RED CINEMA 8K COM LENTES PRIME',
    'CAÇADORES DE FANTASMAS',
    'CASIMIRO',
    'UNBOXING DE PRODUTOS BIZARROS DA DEEP WEB',
    'ENTREVISTA CAÓTICA NA 25 DE MARÇO',
    'EDITOR QUE SÓ USA MEME DE 2014',
    'PATROCÍNIO DE CASA DE APOSTA DUVIDOSA',
    'ESTÚDIO DE PODCAST COM MESA DE MADEIRA'
  ]
};

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function generateId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function createRoom(requestedCode) {
  const code = requestedCode
    ? requestedCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
    : generateRoomCode();

  if (rooms.has(code)) {
    return rooms.get(code);
  }

  const room = {
    code,
    theme: 'MONTE SEU CANAL DO YOUTUBE',
    currency: 'R$',
    startingBudget: 30,
    maxItemsPerPlayer: 6,
    showPlayerNames: true,
    phase: 'auction', // 'auction' | 'leftovers' | 'summary'
    items: [],
    currentItemId: null,
    auctionOpen: false,
    highestBid: 0,
    highestBidderId: null,
    bidHistory: [],
    players: [],
    createdAt: Date.now()
  };

  rooms.set(code, room);
  return room;
}

function getPublicRoomState(room) {
  const sortedPlayers = [...room.players].sort((a, b) => a.order - b.order);
  const currentItem = room.items.find((i) => i.id === room.currentItemId) || null;
  const highestBidder = room.players.find((p) => p.id === room.highestBidderId) || null;

  const leftoverItems = room.items.filter((i) => i.status === 'skipped');

  return {
    code: room.code,
    theme: room.theme,
    currency: room.currency,
    startingBudget: room.startingBudget,
    maxItemsPerPlayer: room.maxItemsPerPlayer,
    showPlayerNames: room.showPlayerNames,
    phase: room.phase,
    items: room.items,
    leftoverItems,
    currentItemId: room.currentItemId,
    currentItem,
    auctionOpen: room.auctionOpen,
    highestBid: room.highestBid,
    highestBidderId: room.highestBidderId,
    highestBidderName: highestBidder ? highestBidder.name : null,
    bidHistoryCount: room.bidHistory.length,
    recentBids: room.bidHistory.slice(-8).reverse(),
    players: sortedPlayers.map((p) => {
      const totalSpent = p.items.reduce((sum, itm) => sum + (Number(itm.price) || 0), 0);
      return {
        id: p.id,
        name: p.name,
        balance: p.balance,
        totalSpent,
        currentBid: p.currentBid,
        passedCurrentItem: Boolean(p.passedCurrentItem),
        items: p.items,
        connected: p.connected,
        isManual: !!p.isManual,
        order: p.order
      };
    })
  };
}

function broadcastRoom(room) {
  io.to(room.code).emit('room:state', getPublicRoomState(room));
}

function resetActiveBids(room) {
  room.highestBid = 0;
  room.highestBidderId = null;
  room.bidHistory = [];
  for (const player of room.players) {
    player.currentBid = 0;
    player.passedCurrentItem = false;
  }
}

function isPlayerFull(room, player) {
  return room.maxItemsPerPlayer > 0 && player.items.length >= room.maxItemsPerPlayer;
}

function advanceToNextPendingOrEnd(room) {
  const nextPending = room.items.find((i) => i.status === 'pending');
  if (nextPending) {
    resetActiveBids(room);
    nextPending.status = 'active';
    room.currentItemId = nextPending.id;
    room.auctionOpen = true;
    room.phase = 'auction';
    io.to(room.code).emit('auction:itemChanged', { item: nextPending });
    return;
  }

  // No pending items left!
  room.currentItemId = null;
  room.auctionOpen = false;
  resetActiveBids(room);

  const hasLeftovers = room.items.some((i) => i.status === 'skipped');
  const someoneHasSlot = room.players.some((p) => !isPlayerFull(room, p));
  if (hasLeftovers && someoneHasSlot) {
    room.phase = 'leftovers';
  } else if (room.items.length > 0) {
    room.phase = 'summary';
  }
}

function sellCurrentItemInternal(room, autoAdvance = false) {
  const item = room.items.find((i) => i.id === room.currentItemId);
  if (!item) return { ok: false, error: 'Nenhum item ativo.' };
  if (!room.highestBidderId || room.highestBid <= 0) {
    return { ok: false, error: 'Ainda não há nenhum lance neste item.' };
  }
  const winner = room.players.find((p) => p.id === room.highestBidderId);
  if (!winner) return { ok: false, error: 'Vencedor não encontrado.' };

  const finalPrice = room.highestBid;
  winner.balance = Math.max(0, winner.balance - finalPrice);
  winner.items.push({
    id: item.id,
    title: item.title,
    price: finalPrice,
    locked: true
  });

  item.status = 'sold';
  item.soldTo = winner.id;
  item.soldPrice = finalPrice;

  room.currentItemId = null;
  room.auctionOpen = false;
  resetActiveBids(room);

  io.to(room.code).emit('auction:sold', {
    itemId: item.id,
    itemTitle: item.title,
    winnerId: winner.id,
    winnerName: winner.name,
    price: finalPrice,
    currency: room.currency
  });

  if (autoAdvance) {
    advanceToNextPendingOrEnd(room);
  }

  return { ok: true };
}

function checkAutoResolveItem(room) {
  if (room.phase !== 'auction' || !room.currentItemId || !room.auctionOpen) return false;
  if (room.players.length === 0) return false;

  // Case 1: There is a highest bidder -> check if ANY other player can still outbid
  if (room.highestBidderId && room.highestBid > 0) {
    const anyChallengerLeft = room.players.some(
      (p) =>
        p.id !== room.highestBidderId &&
        !p.passedCurrentItem &&
        !isPlayerFull(room, p) &&
        p.balance > room.highestBid
    );
    if (!anyChallengerLeft) {
      sellCurrentItemInternal(room, true);
      return true;
    }
    return false;
  }

  // Case 2: No bids yet -> if every eligible player passed, skip item and advance immediately
  const anyPotentialBidderLeft = room.players.some(
    (p) => !p.passedCurrentItem && !isPlayerFull(room, p) && p.balance >= 1
  );
  if (!anyPotentialBidderLeft) {
    const item = room.items.find((i) => i.id === room.currentItemId);
    if (item) item.status = 'skipped';
    room.currentItemId = null;
    room.auctionOpen = false;
    resetActiveBids(room);
    advanceToNextPendingOrEnd(room);
    return true;
  }
  return false;
}

function placeBid(room, playerId, rawAmount) {
  const amount = Math.floor(Number(rawAmount));
  if (!room.currentItemId) {
    return { ok: false, error: 'Nenhum item selecionado no momento.' };
  }
  if (!room.auctionOpen) {
    return { ok: false, error: 'Os lances estão pausados pelo Host.' };
  }
  const player = room.players.find((p) => p.id === playerId);
  if (!player) {
    return { ok: false, error: 'Jogador não encontrado na sala.' };
  }
  if (player.passedCurrentItem) {
    return { ok: false, error: 'Você já escolheu não dar mais lances neste item.' };
  }
  if (room.maxItemsPerPlayer > 0 && player.items.length >= room.maxItemsPerPlayer) {
    return {
      ok: false,
      error: `Limite atingido! Cada participante pode ter no máximo ${room.maxItemsPerPlayer} itens.`
    };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Valor de lance inválido.' };
  }
  if (amount <= room.highestBid) {
    return { ok: false, error: `O lance precisa ser maior que ${room.currency}${room.highestBid}.` };
  }
  if (room.highestBidderId === player.id) {
    return { ok: false, error: 'Você já está com o maior lance!' };
  }
  if (amount > player.balance) {
    return { ok: false, error: `Saldo insuficiente! Você tem ${room.currency}${player.balance}.` };
  }

  room.bidHistory.push({
    id: generateId('bid'),
    playerId: player.id,
    playerName: player.name,
    amount,
    previousHighestBid: room.highestBid,
    previousHighestBidderId: room.highestBidderId,
    previousPlayerBid: player.currentBid,
    timestamp: Date.now()
  });

  player.currentBid = amount;
  room.highestBid = amount;
  room.highestBidderId = player.id;

  io.to(room.code).emit('auction:bid', {
    playerId: player.id,
    playerName: player.name,
    amount,
    currency: room.currency
  });
  checkAutoResolveItem(room);
  broadcastRoom(room);

  return { ok: true };
}

function passCurrentItem(room, playerId) {
  if (room.phase !== 'auction' || !room.currentItemId) {
    return { ok: false, error: 'Nenhum item ativo no momento.' };
  }
  if (!room.auctionOpen) {
    return { ok: false, error: 'Os lances estão pausados pelo Host.' };
  }
  const player = room.players.find((p) => p.id === playerId);
  if (!player) {
    return { ok: false, error: 'Jogador não encontrado.' };
  }
  if (room.highestBidderId === player.id) {
    return { ok: false, error: 'Você está com o maior lance ativo e não pode passar!' };
  }
  if (player.passedCurrentItem) {
    return { ok: true };
  }

  player.passedCurrentItem = true;
  checkAutoResolveItem(room);
  broadcastRoom(room);
  return { ok: true };
}

// ==========================================
// SOCKET.IO HANDLERS
// ==========================================
io.on('connection', (socket) => {
  // --- HOST: Create or join room ---
  socket.on('host:join', ({ roomCode } = {}, callback) => {
    const room = createRoom(roomCode);
    socket.join(room.code);
    socket.data.role = 'host';
    socket.data.roomCode = room.code;

    const state = getPublicRoomState(room);
    if (typeof callback === 'function') callback({ ok: true, state });
    socket.emit('room:state', state);
  });

  // --- OVERLAY: Join room read-only ---
  socket.on('overlay:join', ({ roomCode } = {}, callback) => {
    const code = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    socket.join(room.code);
    socket.data.role = 'overlay';
    socket.data.roomCode = room.code;

    const state = getPublicRoomState(room);
    if (typeof callback === 'function') callback({ ok: true, state });
    socket.emit('room:state', state);
  });

  // --- PLAYER: Join or reconnect ---
  socket.on('player:join', ({ roomCode, name, playerId } = {}, callback) => {
    const code = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada. Confira o código!' });
      return;
    }

    const cleanName = (name || '').trim().slice(0, 24);
    let player = null;

    if (playerId) {
      player = room.players.find((p) => p.id === playerId);
    }

    if (!player && cleanName) {
      // Allow rejoining by exact name if disconnected
      player = room.players.find(
        (p) => p.name.toLowerCase() === cleanName.toLowerCase() && !p.connected && !p.isManual
      );
    }

    if (player) {
      player.connected = true;
      player.socketId = socket.id;
      if (cleanName) player.name = cleanName;
    } else {
      if (!cleanName) {
        if (typeof callback === 'function') callback({ ok: false, error: 'Digite seu nome para entrar.' });
        return;
      }
      const maxOrder = room.players.reduce((max, p) => Math.max(max, p.order), -1);
      player = {
        id: generateId('plr'),
        socketId: socket.id,
        name: cleanName,
        balance: room.startingBudget,
        currentBid: 0,
        items: [],
        connected: true,
        isManual: false,
        order: maxOrder + 1
      };
      room.players.push(player);
    }

    socket.join(room.code);
    socket.data.role = 'player';
    socket.data.roomCode = room.code;
    socket.data.playerId = player.id;

    broadcastRoom(room);
    if (typeof callback === 'function') {
      callback({ ok: true, playerId: player.id, state: getPublicRoomState(room) });
    }
  });

  // --- PLAYER: Place bid ---
  socket.on('player:bid', ({ amount } = {}, callback) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !socket.data.playerId) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Você não está conectado a uma sala.' });
      return;
    }
    const result = placeBid(room, socket.data.playerId, amount);
    if (typeof callback === 'function') callback(result);
  });

  // --- PLAYER: Pass (stop bidding on current item) ---
  socket.on('player:pass', (_, callback) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !socket.data.playerId) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Você não está conectado a uma sala.' });
      return;
    }
    const result = passCurrentItem(room, socket.data.playerId);
    if (typeof callback === 'function') callback(result);
  });

  // --- PLAYER: Claim a leftover item (only in leftovers phase) ---
  socket.on('player:claimLeftover', ({ itemId } = {}, callback) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !socket.data.playerId) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Você não está conectado a uma sala.' });
      return;
    }
    if (room.phase !== 'leftovers') {
      if (typeof callback === 'function') callback({ ok: false, error: 'A fase de escolha das sobras não está aberta.' });
      return;
    }
    const player = room.players.find((p) => p.id === socket.data.playerId);
    if (!player) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Jogador não encontrado.' });
      return;
    }
    if (isPlayerFull(room, player)) {
      if (typeof callback === 'function') {
        callback({ ok: false, error: `Você já atingiu o limite de ${room.maxItemsPerPlayer} itens! Devolva uma sobra antes de trocar.` });
      }
      return;
    }
    const item = room.items.find((i) => i.id === itemId && i.status === 'skipped');
    if (!item) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Este item não está mais disponível!' });
      return;
    }

    item.status = 'sold';
    item.soldTo = player.id;
    item.soldPrice = 0;

    player.items.push({
      id: item.id,
      title: item.title,
      price: 0,
      locked: false // Picked from leftovers -> can be swapped/returned during leftovers phase!
    });

    broadcastRoom(room);
    if (typeof callback === 'function') callback({ ok: true });
  });

  // --- PLAYER: Return/swap an unlocked leftover item back to pool ---
  socket.on('player:returnLeftover', ({ itemId } = {}, callback) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !socket.data.playerId) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Você não está conectado a uma sala.' });
      return;
    }
    if (room.phase !== 'leftovers') {
      if (typeof callback === 'function') callback({ ok: false, error: 'Trocas só são permitidas na fase de sobras.' });
      return;
    }
    const player = room.players.find((p) => p.id === socket.data.playerId);
    if (!player) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Jogador não encontrado.' });
      return;
    }
    const idx = player.items.findIndex((i) => i.id === itemId);
    if (idx === -1) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Item não encontrado no seu inventário.' });
      return;
    }
    if (player.items[idx].locked) {
      if (typeof callback === 'function') {
        callback({ ok: false, error: 'Itens arrematados no leilão não podem ser trocados!' });
      }
      return;
    }

    player.items.splice(idx, 1);
    const queueItem = room.items.find((i) => i.id === itemId);
    if (queueItem) {
      queueItem.status = 'skipped';
      queueItem.soldTo = null;
      queueItem.soldPrice = 0;
    }

    broadcastRoom(room);
    if (typeof callback === 'function') callback({ ok: true });
  });

  // --- HOST: Update settings (theme, currency, startingBudget, showPlayerNames) ---
  socket.on('host:updateSettings', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    if (typeof payload.theme === 'string') room.theme = payload.theme.trim().slice(0, 80);
    if (typeof payload.currency === 'string' && payload.currency.trim()) {
      room.currency = payload.currency.trim().slice(0, 6);
    }
    if (payload.startingBudget !== undefined) {
      const budget = Math.max(1, Math.floor(Number(payload.startingBudget) || 30));
      room.startingBudget = budget;
    }
    if (payload.maxItemsPerPlayer !== undefined) {
      const parsed = Math.floor(Number(payload.maxItemsPerPlayer));
      room.maxItemsPerPlayer = Number.isFinite(parsed) && parsed >= 0 ? parsed : 6;
    }
    if (typeof payload.showPlayerNames === 'boolean') {
      room.showPlayerNames = payload.showPlayerNames;
    }

    broadcastRoom(room);
  });

  // --- HOST: Load YouTube Preset ---
  socket.on('host:loadPreset', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    room.theme = PRESET_YOUTUBE.theme;
    room.startingBudget = PRESET_YOUTUBE.startingBudget;
    const newItems = PRESET_YOUTUBE.items.map((title) => ({
      id: generateId('itm'),
      title,
      status: 'pending',
      soldTo: null,
      soldPrice: 0
    }));
    room.items.push(...newItems);
    broadcastRoom(room);
  });

  // --- HOST: Add items (single or bulk array) ---
  socket.on('host:addItems', ({ titles } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;
    if (!Array.isArray(titles)) return;

    for (const raw of titles) {
      const title = String(raw || '').trim().slice(0, 120);
      if (!title) continue;
      room.items.push({
        id: generateId('itm'),
        title,
        status: 'pending',
        soldTo: null,
        soldPrice: 0
      });
    }
    broadcastRoom(room);
  });

  // --- HOST: Remove item from queue ---
  socket.on('host:removeItem', ({ itemId } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    if (room.currentItemId === itemId) {
      room.currentItemId = null;
      room.auctionOpen = false;
      resetActiveBids(room);
    }
    room.items = room.items.filter((i) => i.id !== itemId);
    broadcastRoom(room);
  });

  // --- HOST: Select item for auction ---
  socket.on('host:selectItem', ({ itemId, openImmediately = true } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    const item = room.items.find((i) => i.id === itemId);
    if (!item) return;

    // If another item was active, return it to pending
    if (room.currentItemId && room.currentItemId !== itemId) {
      const prev = room.items.find((i) => i.id === room.currentItemId);
      if (prev && prev.status === 'active') prev.status = 'pending';
    }

    resetActiveBids(room);
    item.status = 'active';
    room.currentItemId = item.id;
    room.auctionOpen = Boolean(openImmediately);
    room.phase = 'auction';

    io.to(room.code).emit('auction:itemChanged', { item });
    broadcastRoom(room);
  });

  // --- HOST: Switch room phase ('auction' | 'leftovers' | 'summary') ---
  socket.on('host:setPhase', ({ phase } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;
    if (!['auction', 'leftovers', 'summary'].includes(phase)) return;

    if (phase !== 'auction' && room.currentItemId) {
      const cur = room.items.find((i) => i.id === room.currentItemId);
      if (cur && cur.status === 'active') cur.status = 'skipped';
      room.currentItemId = null;
      room.auctionOpen = false;
      resetActiveBids(room);
    }

    room.phase = phase;
    broadcastRoom(room);
  });

  // --- HOST: Mark a player as passed on current item ---
  socket.on('host:passForPlayer', ({ playerId } = {}, callback) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;
    const result = passCurrentItem(room, playerId);
    if (typeof callback === 'function') callback(result);
  });

  // --- HOST: Toggle bidding open/paused ---
  socket.on('host:toggleAuction', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;
    if (!room.currentItemId) return;

    room.auctionOpen = !room.auctionOpen;
    broadcastRoom(room);
  });

  // --- HOST: Place bid on behalf of a player ---
  socket.on('host:bidForPlayer', ({ playerId, amount } = {}, callback) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;
    const result = placeBid(room, playerId, amount);
    if (typeof callback === 'function') callback(result);
  });

  // --- HOST: Undo last bid ---
  socket.on('host:undoBid', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;
    if (room.bidHistory.length === 0) return;

    const last = room.bidHistory.pop();
    const player = room.players.find((p) => p.id === last.playerId);
    if (player) {
      player.currentBid = last.previousPlayerBid;
    }
    room.highestBid = last.previousHighestBid;
    room.highestBidderId = last.previousHighestBidderId;

    broadcastRoom(room);
  });

  // --- HOST: Reset bids on current item ---
  socket.on('host:resetBids', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;
    resetActiveBids(room);
    broadcastRoom(room);
  });

  // --- HOST: Sell current item ("Bater o Martelo!") ---
  socket.on('host:sellItem', (_, callback) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    const result = sellCurrentItemInternal(room, true);
    if (result.ok) {
      broadcastRoom(room);
    }
    if (typeof callback === 'function') callback(result);
  });

  // --- HOST: Give current item for free to a player ---
  socket.on('host:giveFreeItem', ({ playerId } = {}, callback) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    const item = room.items.find((i) => i.id === room.currentItemId);
    if (!item) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Nenhum item ativo no momento.' });
      return;
    }

    const winner = room.players.find((p) => p.id === playerId);
    if (!winner) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Jogador não encontrado.' });
      return;
    }

    if (room.maxItemsPerPlayer > 0 && winner.items.length >= room.maxItemsPerPlayer) {
      if (typeof callback === 'function') {
        callback({
          ok: false,
          error: `${winner.name} já atingiu o limite de ${room.maxItemsPerPlayer} itens!`
        });
      }
      return;
    }

    winner.items.push({
      id: item.id,
      title: item.title,
      price: 0,
      locked: true
    });

    item.status = 'sold';
    item.soldTo = winner.id;
    item.soldPrice = 0;

    room.currentItemId = null;
    room.auctionOpen = false;
    resetActiveBids(room);

    io.to(room.code).emit('auction:sold', {
      itemId: item.id,
      itemTitle: item.title,
      winnerId: winner.id,
      winnerName: winner.name,
      price: 0,
      currency: room.currency
    });
    advanceToNextPendingOrEnd(room);
    broadcastRoom(room);

    if (typeof callback === 'function') callback({ ok: true });
  });

  // --- HOST: Skip current item ---
  socket.on('host:skipItem', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    const item = room.items.find((i) => i.id === room.currentItemId);
    if (item) {
      item.status = 'skipped';
    }
    room.currentItemId = null;
    room.auctionOpen = false;
    resetActiveBids(room);
    advanceToNextPendingOrEnd(room);
    broadcastRoom(room);
  });

  // --- HOST: Add manual/offline player ---
  socket.on('host:addManualPlayer', ({ name } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    const cleanName = String(name || '').trim().slice(0, 24);
    if (!cleanName) return;

    const maxOrder = room.players.reduce((max, p) => Math.max(max, p.order), -1);
    room.players.push({
      id: generateId('plr'),
      socketId: null,
      name: cleanName,
      balance: room.startingBudget,
      currentBid: 0,
      items: [],
      connected: true,
      isManual: true,
      order: maxOrder + 1
    });
    broadcastRoom(room);
  });

  // --- HOST: Adjust player balance ---
  socket.on('host:adjustBalance', ({ playerId, delta, exactBalance } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;

    if (exactBalance !== undefined) {
      player.balance = Math.max(0, Math.floor(Number(exactBalance) || 0));
    } else if (delta !== undefined) {
      player.balance = Math.max(0, player.balance + Math.floor(Number(delta) || 0));
    }
    broadcastRoom(room);
  });

  // --- HOST: Reset all players' balances to startingBudget ---
  socket.on('host:resetAllBalances', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    for (const p of room.players) {
      p.balance = room.startingBudget;
    }
    broadcastRoom(room);
  });

  // --- HOST: Reset entire room for a new auction (keeps players!) ---
  socket.on('host:resetRoom', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    room.items = [];
    room.currentItemId = null;
    room.auctionOpen = false;
    room.phase = 'auction';
    resetActiveBids(room);

    for (const p of room.players) {
      p.balance = room.startingBudget;
      p.items = [];
      p.currentBid = 0;
      p.passedCurrentItem = false;
    }

    broadcastRoom(room);
  });

  // --- HOST: Remove won item from player (with optional refund) ---
  socket.on('host:removePlayerItem', ({ playerId, itemId, refund = true } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;

    const idx = player.items.findIndex((i) => i.id === itemId);
    if (idx === -1) return;

    const [removed] = player.items.splice(idx, 1);
    if (refund && removed.price > 0) {
      player.balance += removed.price;
    }

    const queueItem = room.items.find((i) => i.id === itemId);
    if (queueItem) {
      queueItem.status = 'pending';
      queueItem.soldTo = null;
      queueItem.soldPrice = 0;
    }
    broadcastRoom(room);
  });

  // --- HOST: Reorder players (for OBS camera alignment) ---
  socket.on('host:movePlayer', ({ playerId, direction } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    const sorted = [...room.players].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((p) => p.id === playerId);
    if (idx === -1) return;

    const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;

    const tempOrder = sorted[idx].order;
    sorted[idx].order = sorted[targetIdx].order;
    sorted[targetIdx].order = tempOrder;

    broadcastRoom(room);
  });

  // --- HOST: Kick player ---
  socket.on('host:kickPlayer', ({ playerId } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== 'host') return;

    if (room.highestBidderId === playerId) {
      resetActiveBids(room);
    }
    room.players = room.players.filter((p) => p.id !== playerId);
    broadcastRoom(room);
  });

  // --- DISCONNECT ---
  socket.on('disconnect', () => {
    const { role, roomCode, playerId } = socket.data;
    if (role === 'player' && roomCode && playerId) {
      const room = rooms.get(roomCode);
      if (!room) return;
      const player = room.players.find((p) => p.id === playerId);
      if (player && player.socketId === socket.id) {
        player.connected = false;
        broadcastRoom(room);
      }
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🔨 Leilão Online rodando em http://localhost:${PORT}`);
  console.log(`   - Painel do Host: http://localhost:${PORT}/host`);
  console.log(`   - Tela do Jogador: http://localhost:${PORT}/play`);
  console.log(`   - Overlay OBS/Discord: http://localhost:${PORT}/overlay\n`);
});
