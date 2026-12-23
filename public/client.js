import { assets } from './assets/config.js';
import { createBoard } from './board.js';
import { createControls } from './controls.js';
import { createDiagnostics } from './diagnostics.js';
import { DASH_MODES, DEFAULT_DASH_MODE, MOVEMENT_SETTINGS, normalizeMovement } from './movement.js';

const $ = id => document.getElementById(id);
const role = location.pathname === '/geist' ? 'ghost' : 'host';
const storageKey = 'nachtwache:' + role;
const requestedCode = new URLSearchParams(location.search).get('code')?.trim().toUpperCase() ?? '';
const stored = sessionStorage.getItem(storageKey);
let session = stored ? JSON.parse(stored) : null;
if (role === 'ghost' && requestedCode && session?.code !== requestedCode) session = null;
let autoJoin = role === 'ghost' && requestedCode && !session;
let socket;
let retry;
let reconnectDelay = 350;
let room;
let map;
let localId;
let joined = false;
let board;
let controls;
let inputs = [];
let lastInput = '';
let nextWarning = 0;
let noticeTimer;
let audioContext;
let soundOn = false;
const sound = assets.warningSound ? new Audio(assets.warningSound) : null;
const movementKey = 'nachtwache:movement';
let savedMovement;
let dashMode = DEFAULT_DASH_MODE;
try {
  savedMovement = JSON.parse(localStorage.getItem(movementKey));
  const savedDashMode = localStorage.getItem('nachtwache:dash-mode');
  if (DASH_MODES.includes(savedDashMode)) dashMode = savedDashMode;
} catch {
  savedMovement = null;
}
let movement = normalizeMovement(savedMovement);
let lastRoomPhase;
let lastPause;
const diagnosticButton = $('open-diagnostics');
const diagnostics = createDiagnostics(send, () => ({
  role,
  phase: !joined && room ? 'reconnecting' : (room?.paused ? 'paused' : room?.phase ?? 'menu'),
  ghostCount: room?.ghostCount,
  movement: room?.movement,
  dashMode: room?.dashMode,
  field: board?.size(),
}));

const screens = ['landing', 'join', 'host-lobby', 'ghost-lobby', 'game'];
function show(id) {
  for (const screen of screens) $(screen).hidden = screen !== id;
  const playing = id === 'game';
  document.body.classList.toggle('in-game', playing);
  const target = $(playing ? 'game-tools' : 'top-actions');
  if (diagnosticButton.parentElement !== target) target.prepend($('sound'), diagnosticButton);
}

function notice(text) {
  clearTimeout(noticeTimer);
  $('notice').textContent = text;
  $('notice').hidden = !text;
  if (text) noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 5500);
}

function send(message) {
  if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 16_000) socket.send(JSON.stringify(message));
}

function resetGame() {
  controls?.destroy();
  board?.destroy();
  board = undefined;
  controls = undefined;
  inputs = [];
  lastInput = '';
  nextWarning = 0;
}

function clearSession() {
  sessionStorage.removeItem(storageKey);
  session = null;
  joined = false;
  room = undefined;
  diagnostics.setRound(false);
  lastRoomPhase = undefined;
  lastPause = undefined;
  resetGame();
  show(role === 'host' ? 'landing' : 'join');
}

function connectionStatus(text, online) {
  $('connection').textContent = text;
  $('connection').classList.toggle('online', online);
  $('create').disabled = !online || Boolean(session);
  $('join-button').disabled = !online || Boolean(session);
}

function joinAsGuest(code) {
  send({ type: 'join', role: 'ghost', code });
}

function connect() {
  clearTimeout(retry);
  const transport = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const live = new WebSocket(transport + '//' + location.host + '/live');
  socket = live;
  live.addEventListener('open', () => {
    reconnectDelay = 350;
    connectionStatus('Verbunden', true);
    diagnostics.networkStatus(true);
    if (session) send({ type: 'join', role, ...session });
    else if (autoJoin) {
      autoJoin = false;
      joinAsGuest(requestedCode);
    }
  });
  live.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.type === 'pong') {
      diagnostics.pong(message);
    } else if (message.type === 'joined') {
      joined = true;
      room = message.room;
      map = message.map;
      localId = message.index;
      session = { code: room.code, token: message.token };
      sessionStorage.setItem(storageKey, JSON.stringify(session));
      notice('');
      renderRoom();
    } else if (message.type === 'room') {
      room = message.room;
      renderRoom();
    } else if (message.type === 'state' && joined) {
      renderState(message.state);
    } else if (message.type === 'error') {
      if (message.invalidSession) {
        clearSession();
        connectionStatus('Verbunden', true);
      }
      notice(message.text);
    }
  });
  live.addEventListener('close', event => {
    joined = false;
    diagnostics.setRound(false);
    diagnostics.networkStatus(false, { code: event.code, reason: event.reason });
    controls?.reset();
    if (event.code === 4001) {
      clearSession();
      notice('Der Platz ist jetzt in einem anderen Tab geöffnet.');
    }
    connectionStatus('Verbinde erneut …', false);
    if (room && room.phase === 'playing') overlay('Verbindung unterbrochen', 'Das Spiel wird fortgesetzt, sobald du wieder verbunden bist.');
    retry = setTimeout(connect, reconnectDelay);
    reconnectDelay = Math.min(3500, reconnectDelay * 1.65);
  });
}

function overlay(title, text, canReturn = false) {
  $('result-title').textContent = title;
  $('result-text').textContent = text;
  $('result-button').hidden = !canReturn;
  $('round-overlay').hidden = false;
}

function inviteLink(code) {
  const invite = new URL('/geist', location.href);
  invite.searchParams.set('code', code);
  return invite.href;
}

function renderLobby() {
  resetGame();
  if (role === 'host') {
    show('host-lobby');
    drawMovement(room.movement);
    dashMode = room.dashMode ?? DEFAULT_DASH_MODE;
    $('dash-mode').value = dashMode;
    document.querySelectorAll('input[name="ghost-count"]').forEach(input => {
      input.checked = Number(input.value) === room.ghostCount;
    });
    $('slots').replaceChildren(...room.ghosts.map((online, index) => {
      const row = document.createElement('li');
      const name = document.createElement('strong');
      name.textContent = 'Geist ' + (index + 1);
      const status = document.createElement('span');
      status.textContent = online ? 'Verbunden' : 'Wartet auf Handy';
      row.classList.toggle('ready', online);
      row.append(name, status);
      return row;
    }));
    $('start').disabled = !room.ghosts.every(Boolean) || !joined;
    $('room-code').textContent = room.code;
    const invite = inviteLink(room.code);
    $('invite-link').href = invite;
    const source = '/invite.png?invite=' + encodeURIComponent(invite);
    if ($('qr').getAttribute('src') !== source) $('qr').src = source;
    $('copy').hidden = !navigator.clipboard;
  } else {
    show('ghost-lobby');
    $('ghost-name').textContent = 'Geist ' + (localId + 1);
    $('ghost-room').textContent = 'Raum ' + room.code + ' · Warte auf den Rundenstart auf dem iPad.';
  }
}

function updateInputs(values) {
  const actionChanged = values.some((value, index) => value.action !== (inputs[index]?.action ?? false));
  inputs = values;
  if (actionChanged) publishInput();
}

function publishInput(refresh = false) {
  if (!joined || room?.phase !== 'playing' || room.paused || !controls) return;
  const data = inputs.map(({ x, y, action }) => ({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, action }));
  const serialized = JSON.stringify(data);
  if (!refresh && serialized === lastInput) return;
  lastInput = serialized;
  send({ type: 'input', inputs: data });
}

function renderRoom() {
  if (!joined) return;
  diagnostics.setRound(room.phase === 'playing' && !room.paused);
  if (room.phase !== lastRoomPhase || room.paused !== lastPause) {
    diagnostics.record('room-state', { phase: room.phase, paused: room.paused });
    lastRoomPhase = room.phase;
    lastPause = room.paused;
  }
  if (room.phase === 'lobby') {
    renderLobby();
    return;
  }
  show('game');
  $('game').classList.toggle('ghost-game', role === 'ghost');
  $('game-role').textContent = role === 'host' ? 'Jägerteam' : 'Geist ' + (localId + 1);
  $('inline-code').textContent = room.code;
  $('to-lobby').hidden = role !== 'host';
  if (!board) {
    const dashEnabled = role === 'host' ? room.dashMode === 'all' : room.dashMode !== 'off';
    controls = createControls($('controls'), $('control-template'), role, localId, updateInputs, {
      dashEnabled,
      onDash(index) {
        if (!joined || room.phase !== 'playing' || room.paused) return;
        publishInput(true);
        send({ type: 'dash', index });
      },
    });
    board = createBoard($('canvas'), map, role, localId, {
      controlContainer: $('controls'), onFrame: diagnostics.frame,
    });
  }
  if (room.paused) {
    controls.reset();
    overlay('Runde pausiert', role === 'host' ? 'Warte auf die Geister-Handys.' : 'Warte auf die fehlende Verbindung.');
  } else if (room.phase !== 'finished') {
    $('round-overlay').hidden = true;
  }
}

function renderState(state) {
  if (!board) return;
  diagnostics.snapshot();
  board.push(state);
  controls.update({ ...state, ghostCount: room.ghostCount });
  const seconds = Math.ceil(state.remaining);
  $('clock').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  if (state.winner) {
    const title = state.winner === 'hunters' ? 'Jägerteam gewinnt' : 'Geister gewinnen';
    const reason = state.winner === 'ghosts' ? 'Alle vier Jäger wurden erwischt.'
      : (seconds === 0 ? 'Das Jägerteam hat bis zum Morgen durchgehalten.' : 'Alle Geister wurden vertrieben.');
    overlay(title, reason, role === 'host');
  } else if (role === 'host' && !room.paused) {
    const nearby = state.hunters.filter(hunter => hunter.near);
    if (!nearby.length) nextWarning = 0;
    else if (performance.now() > nextWarning) {
      playWarning(nearby[0].id);
      nextWarning = performance.now() + 1050;
    }
  }
}

async function setAudio(on, silent = false) {
  soundOn = on;
  if (on && !sound) {
    try {
      audioContext ??= new AudioContext();
      await audioContext.resume();
    } catch {
      soundOn = false;
    }
  } else if (on && sound) {
    try {
      sound.muted = silent;
      await sound.play();
      sound.pause();
      sound.currentTime = 0;
    } catch {
      soundOn = false;
    } finally {
      sound.muted = false;
    }
  }
  $('sound').textContent = soundOn ? 'Ton aus' : 'Ton aktivieren';
  $('sound').setAttribute('aria-pressed', String(soundOn));
}

function playWarning(player) {
  if (!soundOn) return;
  if (sound) {
    sound.currentTime = 0;
    sound.play().catch(() => {});
    return;
  }
  if (audioContext?.state !== 'running') return;
  const time = audioContext.currentTime;
  const pan = audioContext.createStereoPanner();
  pan.pan.value = player % 2 === 0 ? -0.65 : 0.65;
  pan.connect(audioContext.destination);
  for (const offset of [0, .12]) {
    const tone = audioContext.createOscillator();
    const volume = audioContext.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(offset ? 420 : 330, time + offset);
    volume.gain.setValueAtTime(0.001, time + offset);
    volume.gain.exponentialRampToValueAtTime(.17, time + offset + .018);
    volume.gain.exponentialRampToValueAtTime(.001, time + offset + .10);
    tone.connect(volume).connect(pan);
    tone.start(time + offset);
    tone.stop(time + offset + .11);
    if (offset) tone.onended = () => pan.disconnect();
  }
}

const movementFields = new Map();
const format = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
for (const [name, rule] of Object.entries(MOVEMENT_SETTINGS)) {
  const field = document.createElement('div');
  field.className = 'movement-field';
  const label = document.createElement('label');
  const input = document.createElement('input');
  const output = document.createElement('output');
  input.id = 'movement-' + name;
  input.type = 'range';
  input.min = rule.min;
  input.max = rule.max;
  input.step = rule.step;
  label.htmlFor = input.id;
  label.textContent = rule.label;
  output.setAttribute('for', input.id);
  input.addEventListener('input', () => drawMovement({ ...movement, [name]: input.valueAsNumber }));
  input.addEventListener('change', saveMovement);
  field.append(label, output, input);
  $('movement-fields').append(field);
  movementFields.set(name, { input, output });
}

function drawMovement(settings) {
  movement = normalizeMovement(settings);
  for (const [name, { input, output }] of movementFields) {
    input.value = movement[name];
    const value = format.format(movement[name]) + ' ' + MOVEMENT_SETTINGS[name].unit;
    output.textContent = value;
    input.setAttribute('aria-valuetext', value);
  }
}

function saveMovement() {
  try {
    localStorage.setItem(movementKey, JSON.stringify(movement));
  } catch {
    // The room still retains its current settings when local storage is unavailable.
  }
  send({ type: 'movement', movement });
}

drawMovement(movement);
$('reset-movement').addEventListener('click', () => {
  drawMovement();
  saveMovement();
});

$('code').value = requestedCode;
$('sound').hidden = role !== 'host';
$('sound').setAttribute('aria-pressed', 'false');
$('sound').addEventListener('click', () => setAudio(!soundOn));
$('create').addEventListener('click', () => {
  setAudio(true, true);
  send({ type: 'create', movement, dashMode });
});
$('join-form').addEventListener('submit', event => {
  event.preventDefault();
  joinAsGuest($('code').value.trim().toUpperCase());
});
$('ghost-count').addEventListener('change', event => send({ type: 'setup', count: Number(event.target.value) }));
$('dash-mode').addEventListener('change', event => {
  dashMode = event.target.value;
  try {
    localStorage.setItem('nachtwache:dash-mode', dashMode);
  } catch {
    // The room still retains its current settings when local storage is unavailable.
  }
  send({ type: 'dash-mode', mode: dashMode });
});
$('start').addEventListener('click', () => {
  if (soundOn && audioContext?.state === 'suspended') audioContext.resume().catch(() => {});
  send({ type: 'start' });
});
for (const button of ['to-lobby', 'result-button']) {
  $(button).addEventListener('click', () => send({ type: 'lobby' }));
}
$('leave').addEventListener('click', () => {
  clearSession();
  history.replaceState(null, '', '/geist');
  socket?.close();
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('invite-link').href);
    notice('Einladungslink kopiert.');
  } catch {
    notice('Öffne den Einladungslink und kopiere die Adresse aus dem Browser.');
  }
});
$('qr').addEventListener('error', () => { $('qr').hidden = true; });
$('qr').addEventListener('load', () => { $('qr').hidden = false; });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) controls?.reset();
});
setInterval(() => publishInput(), 30);
setInterval(() => publishInput(true), 220);

show(role === 'host' ? 'landing' : 'join');
connect();
