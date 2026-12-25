import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { WebSocket, WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { DASH_MODES, DEFAULT_DASH_MODE, normalizeMovement } from './public/movement.js';
import { normalizeWorldSettings } from './public/world-settings.js';
import { loadGameMap } from './map-loader.js';
import { createRound, emptyInput, HUNTER_COUNT, practiceGhostInput, roundView, sanitizeInput, tickRound } from './game.js';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const ROOM_TIMEOUT = 30 * 60_000;
const MAX_ROOMS = 512;
const INPUT_TIMEOUT = 700;
const SPEAKER_HEARTBEAT = 1200;
const STATE_BACKLOG_LIMIT = 4096;

const webApps = new Map([
  ['/', 'Nachtwache'],
  ['/geist', 'Nachtwache Geist'],
  ['/box', 'Nachtwache Ton'],
]);

const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/geist', ['index.html', 'text/html; charset=utf-8']],
  ['/box', ['speaker.html', 'text/html; charset=utf-8']],
  ['/speaker.js', ['speaker.js', 'text/javascript; charset=utf-8']],
  ['/warning-audio.js', ['warning-audio.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/client.js', ['client.js', 'text/javascript; charset=utf-8']],
  ['/controls.js', ['controls.js', 'text/javascript; charset=utf-8']],
  ['/board.js', ['board.js', 'text/javascript; charset=utf-8']],
  ['/snapshot-playback.js', ['snapshot-playback.js', 'text/javascript; charset=utf-8']],
  ['/arena-shape.js', ['arena-shape.js', 'text/javascript; charset=utf-8']],
  ['/movement.js', ['movement.js', 'text/javascript; charset=utf-8']],
  ['/world-settings.js', ['world-settings.js', 'text/javascript; charset=utf-8']],
  ['/settings-panel.js', ['settings-panel.js', 'text/javascript; charset=utf-8']],
  ['/speaker-pairing.js', ['speaker-pairing.js', 'text/javascript; charset=utf-8']],
  ['/diagnostics.js', ['diagnostics.js', 'text/javascript; charset=utf-8']],
  ['/assets/config.js', ['assets/config.js', 'text/javascript; charset=utf-8']],
]);

function makeCode(length) {
  return Array.from({ length }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
}

function clientSlot() {
  return {
    token: randomBytes(22).toString('base64url'),
    socket: null,
    inputs: [],
    dashRequested: false,
    lastInput: 0,
  };
}

function sendAudio(req, res, type, body) {
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' };
  const range = req.method === 'GET' && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (!range || (!range[1] && !range[2])) {
    res.writeHead(200, { ...headers, 'Content-Length': body.length })
      .end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  const first = range[1] ? Number(range[1]) : Math.max(0, body.length - Number(range[2]));
  const last = range[1] && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
  if (first > last || first >= body.length) {
    res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + body.length }).end();
    return;
  }
  res.writeHead(206, {
    ...headers, 'Content-Length': last - first + 1,
    'Content-Range': `bytes ${first}-${last}/${body.length}`,
  }).end(body.subarray(first, last + 1));
}

export async function makeServer({ map } = {}) {
  map ??= await loadGameMap();
  createRound(map, 2);
  const rooms = new Map();
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    const appName = webApps.get(url.pathname);
    if (appName && url.searchParams.has('manifest')) {
      const body = JSON.stringify({
        id: url.pathname,
        start_url: url.pathname,
        scope: '/',
        name: appName,
        short_name: appName,
        lang: 'de',
        display: 'standalone',
        background_color: '#0e1014',
        theme_color: '#0e1014',
        icons: [192, 512].map(size => ({
          src: '/assets/nachtwache-' + size + '.png', sizes: size + 'x' + size, type: 'image/png',
        })),
      });
      res.writeHead(200, { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' })
        .end(req.method === 'HEAD' ? undefined : body);
      return;
    }

    if (url.pathname === '/invite.png') {
      try {
        const inviteValue = url.searchParams.get('invite') ?? '';
        if (inviteValue.length > 420) throw new Error();
        const invite = new URL(inviteValue);
        const code = invite.searchParams.get('code');
        if (!['http:', 'https:'].includes(invite.protocol) || invite.pathname !== '/geist' || !rooms.has(code)) {
          throw new Error();
        }
        const data = await QRCode.toBuffer(invite.href, { width: 250, margin: 2, errorCorrectionLevel: 'M' });
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=60' }).end(data);
      } catch {
        res.writeHead(400).end();
      }
      return;
    }

    const maybeAsset = /^\/assets\/[a-z\d][a-z\d._-]*\.(png|webp|jpg|mp3|wav|ogg|m4a)$/i.exec(url.pathname);
    const assetTypes = { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', mp3: 'audio/mpeg',
      wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4' };
    const file = files.get(url.pathname) ?? (maybeAsset && [url.pathname.slice(1), assetTypes[maybeAsset[1].toLowerCase()]]);
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    try {
      const [path, type] = file;
      const body = await readFile(new URL('./public/' + path, import.meta.url));
      if (type.startsWith('audio/')) return sendAudio(req, res, type, body);
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
        .end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404).end();
    }
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  function send(socket, data, backlogLimit = 64_000) {
    if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount >= backlogLimit) return false;
    socket.send(JSON.stringify(data));
    return true;
  }

  function roomInfo(room) {
    return {
      code: room.code,
      ghostCount: room.ghostCount,
      movement: room.movement,
      world: room.world,
      dashMode: room.dashMode,
      ghosts: room.ghosts.map(slot => Boolean(slot?.socket)),
      speakers: room.speakers.map(slot => Boolean(slot.socket)),
      host: Boolean(room.host.socket),
      phase: room.round ? (room.round.winner ? 'finished' : 'playing') : 'lobby',
      paused: Boolean(room.round && !ready(room) && !room.round.winner),
    };
  }

  let serverMetrics = { ticks: null, updates: null, maxGap: null, droppedMs: null };
  let metricsStarted = performance.now();
  let tickCount = 0;
  let updateCount = 0;
  let maxGap = 0;
  let droppedMs = 0;

  function ready(room, starting = false) {
    return Boolean(room.host.socket) && room.ghosts.every((slot, index) =>
      slot?.socket || (!starting && room.round?.ghosts[index]?.health === 0));
  }

  function announce(room) {
    const message = { type: 'room', room: roomInfo(room) };
    send(room.host.socket, message);
    for (const slot of room.ghosts) send(slot?.socket, message);
    sendSpeakerStates(room, performance.now());
  }

  function sendSpeakerStates(room, now) {
    if (!room.speakers.some(slot => slot.socket)) return;
    const phase = !room.round ? 'lobby' : room.round.winner ? 'finished' : ready(room) ? 'playing' : 'paused';
    room.speakers.forEach((slot, index) => {
      if (!slot.socket) return;
      const hunter = room.round?.hunters[index];
      const level = phase === 'playing' ? hunter.warning : 0;
      const interval = phase === 'playing' ? hunter.warningInterval : 0;
      const key = phase + ':' + level + ':' + interval;
      if (slot.lastKey === key && now - slot.lastSent < SPEAKER_HEARTBEAT) return;
      if (send(slot.socket, { type: 'speaker-state', phase, level, interval })) {
        slot.lastKey = key;
        slot.lastSent = now;
      }
    });
  }

  function pairSpeaker(socket, message) {
    const code = typeof message.code === 'string' ? message.code.trim().toUpperCase() : '';
    const player = message.player;
    const room = rooms.get(code);
    const slot = Number.isInteger(player) ? room?.speakers[player] : null;
    const validPin = typeof message.pin === 'string' && slot?.pin === message.pin.trim().toUpperCase();
    if (!validPin) {
      socket.failedPairings = (socket.failedPairings ?? 0) + 1;
      reject(socket, 'Raum, Farbe oder Koppelcode stimmt nicht. Prüfe die Angaben auf dem iPad.');
      if (socket.failedPairings >= 3) socket.close(1008, 'Kopplung fehlgeschlagen');
      return;
    }

    const previous = slot.socket;
    slot.socket = socket;
    slot.lastKey = null;
    socket.session = { room, role: 'speaker', slot };
    if (previous) {
      send(previous, { type: 'speaker-replaced' });
      previous.close(4001, 'Verbindung ersetzt');
    }
    send(socket, { type: 'speaker-joined', player, code });
    announce(room);
  }

  async function sendSpeakerInvite(socket, room, message) {
    const player = message.player;
    if (!Number.isInteger(player) || !room.speakers[player]) return;
    try {
      if (typeof message.origin !== 'string' || message.origin.length > 180) throw new Error();
      const origin = new URL(message.origin);
      if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== message.origin) throw new Error();
      const slot = room.speakers[player];
      if (slot.invite?.origin !== origin.origin) {
        const link = new URL('/box', origin);
        link.hash = new URLSearchParams({ code: room.code, player, pin: slot.pin });
        slot.invite = { origin: origin.origin, url: link.href,
          image: QRCode.toDataURL(link.href, { width: 340, margin: 3, errorCorrectionLevel: 'M' }) };
      }
      const image = await slot.invite.image;
      if (room.host.socket === socket) send(socket, { type: 'speaker-invite', player, code: room.code, pin: slot.pin, image, url: slot.invite.url });
    } catch {
      reject(socket, 'Der QR-Code konnte gerade nicht angezeigt werden. Versuch es erneut.');
    }
  }

  function sendState(room) {
    if (!room.round) return;
    const hostMessage = { type: 'state', state: roundView(room.round, 'host') };
    send(room.host.socket, hostMessage, hostMessage.state.winner ? undefined : STATE_BACKLOG_LIMIT);
    let ghostMessage;
    for (const slot of room.ghosts) {
      if (!slot?.socket) continue;
      ghostMessage ??= { type: 'state', state: roundView(room.round, 'ghost') };
      send(slot.socket, ghostMessage, ghostMessage.state.winner ? undefined : STATE_BACKLOG_LIMIT);
    }
  }

  function assign(socket, room, role, index, slot) {
    const previous = slot.socket;
    slot.socket = socket;
    slot.inputs = [];
    slot.dashRequested = false;
    slot.lastInput = 0;
    previous?.close(4001, 'Verbindung ersetzt');
    socket.session = { room, role, slot };
    room.lastActive = Date.now();
    const { width, height, walls, cornerCutouts, controlCutouts, lampOffset, doorways } = map;
    send(socket, { type: 'joined', role, index, token: slot.token, room: roomInfo(room),
      map: { width, height, walls, cornerCutouts, controlCutouts, lampOffset, doorways } });
    sendState(room);
    announce(room);
  }

  function reject(socket, text, invalidSession = false) {
    send(socket, { type: 'error', text, invalidSession });
  }

  function connect(socket, message) {
    if (message.type === 'create') {
      if (rooms.size >= MAX_ROOMS) return reject(socket, 'Der Server ist gerade voll. Versuch es gleich noch mal.');
      let code;
      do {
        code = makeCode(5);
      } while (rooms.has(code));
      const room = {
        code, host: clientSlot(), ghosts: [null], ghostCount: 1, round: null,
        speakers: Array.from({ length: HUNTER_COUNT }, () => ({
          pin: makeCode(6), socket: null, lastKey: null, lastSent: 0,
        })),
        movement: normalizeMovement(message.movement),
        world: normalizeWorldSettings(message.world),
        dashMode: DASH_MODES.includes(message.dashMode) ? message.dashMode : DEFAULT_DASH_MODE,
        lastActive: Date.now(),
      };
      rooms.set(code, room);
      assign(socket, room, 'host', null, room.host);
    } else if (message.type === 'pair-speaker') {
      pairSpeaker(socket, message);
    } else if (message.type === 'join') {
      const code = typeof message.code === 'string' ? message.code.trim().toUpperCase() : '';
      const room = rooms.get(code);
      if (!room) return reject(socket, 'Raum nicht gefunden. Prüfe den Code auf dem iPad.', Boolean(message.token));
      if (message.role === 'host') {
        if (room.host.token !== message.token) return reject(socket, 'Die iPad-Sitzung ist abgelaufen.', true);
        return assign(socket, room, 'host', null, room.host);
      }
      if (room.ghostCount === 0) {
        return reject(socket, 'Auf dem iPad ist der Test ohne Geister-Handy ausgewählt.', Boolean(message.token));
      }
      let index = message.token ? room.ghosts.findIndex(slot => slot?.token === message.token) : -1;
      if (index >= 0) return assign(socket, room, 'ghost', index, room.ghosts[index]);
      if (message.token) return reject(socket, 'Dieser Geisterplatz ist abgelaufen. Tritt erneut bei.', true);
      index = room.ghosts.findIndex(slot => !slot?.socket);
      if (index < 0) return reject(socket, 'Alle Geisterplätze sind belegt.');
      room.ghosts[index] = clientSlot();
      assign(socket, room, 'ghost', index, room.ghosts[index]);
    }
  }

  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/live' || sockets.clients.size >= MAX_ROOMS * 8) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, client => sockets.emit('connection', client));
  });

  sockets.on('connection', socket => {
    socket.alive = true;
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { socket.alive = true; });
    socket.on('message', raw => {
      const now = performance.now();
      if (now - (socket.rateWindow ?? 0) >= 1000) {
        socket.rateWindow = now;
        socket.messages = 0;
      }
      socket.messages = (socket.messages ?? 0) + 1;
      if (socket.messages > 100) return socket.close(1008, 'Zu viele Nachrichten');

      let message;
      try { message = JSON.parse(raw.toString()); } catch { return; }
      if (!message || typeof message !== 'object') return;
      if (message.type === 'ping' && Number.isSafeInteger(message.seq)) {
        return send(socket, { type: 'pong', seq: message.seq, server: serverMetrics });
      }
      if (!socket.session) return connect(socket, message);
      const { room, role, slot } = socket.session;
      if (slot.socket !== socket || role === 'speaker') return;
      if (message.type === 'input' && Array.isArray(message.inputs)) {
        const count = role === 'host' ? HUNTER_COUNT : 1;
        slot.inputs = Array.from({ length: count }, (_, index) => sanitizeInput(message.inputs[index]));
        slot.lastInput = now;
        return;
      }
      if (message.type === 'dash' && room.round && !room.round.winner && ready(room)) {
        if (role === 'ghost') slot.dashRequested = true;
        return;
      }
      if (role !== 'host') return;

      if (message.type === 'speaker-invite') {
        void sendSpeakerInvite(socket, room, message);
      } else if (message.type === 'setup' && (!room.round || room.round.winner) && [0, 1, 2].includes(message.count)) {
        const removed = room.ghosts[1];
        if (message.count === 1 && removed?.socket) {
          announce(room);
          reject(socket, 'Geist 2 muss den Raum verlassen, bevor du auf einen Geist wechselst.');
          return;
        }
        if (message.count === 0) {
          for (const slot of room.ghosts) {
            const guest = slot?.socket;
            if (!guest) continue;
            slot.socket = null;
            reject(guest, 'Das iPad hat auf Test ohne Geister-Handy gewechselt.', true);
            guest.close(4002, 'Testmodus');
          }
        }
        room.ghostCount = message.count;
        room.ghosts = Array.from({ length: message.count }, (_, index) => room.ghosts[index] ?? null);
        announce(room);
      } else if (message.type === 'settings' && !room.round) {
        room.movement = normalizeMovement(message.movement);
        room.world = normalizeWorldSettings(message.world);
        if (DASH_MODES.includes(message.dashMode)) room.dashMode = message.dashMode;
        announce(room);
      } else if (message.type === 'start' && (!room.round || room.round.winner) && ready(room, true)) {
        room.round = createRound(map, Math.max(1, room.ghostCount), Math.random, room.movement, room.dashMode, room.world);
        for (const player of [room.host, ...room.ghosts.filter(Boolean)]) {
          player.inputs = [];
          player.dashRequested = false;
          player.lastInput = 0;
        }
        announce(room);
        sendState(room);
      } else if (message.type === 'lobby') {
        room.round = null;
        announce(room);
      }
    });
    socket.on('close', () => {
      if (!socket.session) return;
      const { room, role, slot } = socket.session;
      if (slot.socket !== socket) return;
      slot.socket = null;
      if (role !== 'speaker') {
        const affected = ready(room) ? [slot] : [room.host, ...room.ghosts.filter(Boolean)];
        for (const player of affected) {
          player.inputs = [];
          player.dashRequested = false;
        }
        room.lastActive = Date.now();
      }
      announce(room);
    });
  });

  function readInput(slot, index, now) {
    return (now - slot.lastInput < INPUT_TIMEOUT && slot.inputs[index]) || emptyInput();
  }

  function readGhostInput(slot, now) {
    const input = readInput(slot, 0, now);
    if (!slot.dashRequested) return input;
    slot.dashRequested = false;
    return { ...input, dash: true };
  }
  const step = 1 / 60;
  let previous = performance.now();
  let elapsed = 0;
  let ticksSinceUpdate = 0;
  const simulation = setInterval(() => {
    const now = performance.now();
    const gap = now - previous;
    elapsed += Math.min(100, gap) / 1000;
    maxGap = Math.max(maxGap, gap);
    droppedMs += Math.max(0, gap - 100);
    previous = now;
    while (elapsed >= step) {
      tickCount++;
      ticksSinceUpdate++;
      for (const room of rooms.values()) {
        if (!room.round || room.round.winner || !ready(room)) continue;
        const ghostInputs = room.ghostCount === 0 ? [practiceGhostInput(room.round)]
          : room.ghosts.map(slot => readGhostInput(slot, now));
        tickRound(room.round, map,
          Array.from({ length: HUNTER_COUNT }, (_, index) => readInput(room.host, index, now)),
          ghostInputs, step);
        if (room.round.winner) {
          announce(room);
          sendState(room);
        }
      }
      elapsed -= step;
      if (ticksSinceUpdate < 3) continue;
      ticksSinceUpdate = 0;
      // When catching up, publish only the last complete update cycle.
      if (elapsed >= step * 3) continue;

      for (const room of rooms.values()) {
        if (room.round && !room.round.winner && ready(room)) sendState(room);
        sendSpeakerStates(room, now);
      }
      updateCount++;
    }
    const metricSpan = now - metricsStarted;
    if (metricSpan >= 1000) {
      serverMetrics = {
        ticks: Math.round(tickCount * 1000 / metricSpan),
        updates: Math.round(updateCount * 1000 / metricSpan),
        maxGap: Math.round(maxGap),
        droppedMs: Math.round(droppedMs),
      };
      metricsStarted = now;
      tickCount = 0;
      updateCount = 0;
      maxGap = 0;
      droppedMs = 0;
    }
  }, 8);

  const upkeep = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.alive) {
        socket.terminate();
        continue;
      }
      socket.alive = false;
      socket.ping();
    }
    for (const [code, room] of rooms) {
      if (room.host.socket || room.ghosts.some(slot => slot?.socket)) room.lastActive = Date.now();
      else if (Date.now() - room.lastActive > ROOM_TIMEOUT) {
        rooms.delete(code);
        for (const slot of room.speakers) slot.socket?.close(4004, 'Raum abgelaufen');
      }
    }
  }, 5000);

  server.on('close', () => {
    clearInterval(simulation);
    clearInterval(upkeep);
    sockets.close();
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await makeServer();
  const port = Number(process.env.PORT ?? 3000);
  server.listen(port, '0.0.0.0', () => console.log('Nachtwache läuft auf Port ' + port));
}
