import { assets } from './assets/config.js';
import { createBoard } from './board.js';
import { createControls } from './controls.js';
import { createHapticPairing } from './haptic-pairing.js';
import { createDiagnostics } from './diagnostics.js';
import { DASH_MODES, DEFAULT_DASH_MODE, normalizeMovement } from './movement.js';
import { createSettingsPanel } from './settings-panel.js';
import { normalizeWorldSettings } from './world-settings.js';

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
let lastWarning = 0;
let noticeTimer;
let audioContext;
let soundOn = false;
const sound = assets.warningSound ? new Audio(assets.warningSound) : null;
const movementKey = 'nachtwache:movement';
let savedMovement;
let savedWorld;
let dashMode = DEFAULT_DASH_MODE;
try {
  savedMovement = JSON.parse(localStorage.getItem(movementKey));
  savedWorld = JSON.parse(localStorage.getItem('nachtwache:world'));
  const savedDashMode = localStorage.getItem('nachtwache:dash-mode');
  if (DASH_MODES.includes(savedDashMode)) dashMode = savedDashMode;
} catch {
  savedMovement = null;
}
let movement = normalizeMovement(savedMovement);
let world = normalizeWorldSettings(savedWorld);
let lastRoomPhase;
let lastPause;
const diagnosticButton = $('open-diagnostics');
const diagnostics = createDiagnostics(send, () => ({
  role,
  phase: !joined && room ? 'reconnecting' : (room?.paused ? 'paused' : room?.phase ?? 'menu'),
  ghostCount: room?.ghostCount,
  movement: room?.movement,
  world: room?.world,
  dashMode: room?.dashMode,
  field: board?.size(),
}));

const screens = ['landing', 'join', 'host-lobby', 'ghost-lobby', 'game'];
function show(id) {
  for (const screen of screens) $(screen).hidden = screen !== id;
  if (id !== 'host-lobby') {
    if (settingsPanel.open) settingsPanel.close();
    hapticPairing.close();
  }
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
  lastWarning = 0;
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
    } else if (message.type === 'haptic-invite' && role === 'host') {
      hapticPairing.invite(message);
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
    hapticPairing.roomChanged(room, false);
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
    hapticPairing.roomChanged(room, joined);
    movement = normalizeMovement(room.movement);
    world = normalizeWorldSettings(room.world);
    dashMode = room.dashMode ?? DEFAULT_DASH_MODE;
    document.querySelectorAll('input[name="ghost-count"]').forEach(input => {
      input.checked = Number(input.value) === room.ghostCount;
    });
    const practice = room.ghostCount === 0;
    $('slots').hidden = practice;
    $('game-rules').hidden = practice;
    $('practice-rules').hidden = !practice;
    $('ghost-invite').hidden = practice;
    $('practice-invite').hidden = !practice;
    $('start-label').textContent = practice ? 'Test starten' : 'Runde starten';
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
    if (practice) return;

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
    const dashEnabled = role === 'ghost' && room.dashMode !== 'off';
    controls = createControls($('controls'), $('control-template'), role, localId, updateInputs, {
      dashEnabled,
      onDash() {
        if (!joined || room.phase !== 'playing' || room.paused) return;
        publishInput(true);
        send({ type: 'dash' });
      },
    });
    board = createBoard($('canvas'), map, role, localId, {
      controlContainer: $('controls'), onFrame: diagnostics.frame, world: normalizeWorldSettings(room.world),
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
    const nearby = state.hunters.reduce((closest, hunter) =>
      hunter.warning > (closest?.warning ?? 0) ? hunter : closest, null);
    if (!nearby) {
      nextWarning = 0;
      lastWarning = 0;
    } else if (nearby.warning > lastWarning || performance.now() > nextWarning) {
      playWarning(nearby.id, nearby.warning);
      lastWarning = nearby.warning;
      nextWarning = performance.now() + (lastWarning === 2 ? 520 : 1200);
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

function playWarning(player, warning) {
  if (!soundOn) return;
  if (sound) {
    sound.currentTime = 0;
    sound.volume = warning === 2 ? 1 : .55;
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
    const pitch = offset ? 420 : 330;
    tone.frequency.setValueAtTime(warning === 2 ? pitch * 1.15 : pitch, time + offset);
    volume.gain.setValueAtTime(0.001, time + offset);
    volume.gain.exponentialRampToValueAtTime(warning === 2 ? .18 : .08, time + offset + .018);
    volume.gain.exponentialRampToValueAtTime(.001, time + offset + .10);
    tone.connect(volume).connect(pan);
    tone.start(time + offset);
    tone.stop(time + offset + .11);
    if (offset) tone.onended = () => pan.disconnect();
  }
}

const hapticPairing = createHapticPairing(send);
const settingsPanel = createSettingsPanel(
  () => ({ movement, world, dashMode }),
  settings => {
    if (!joined || room?.phase !== 'lobby') return false;
    ({ movement, world, dashMode } = settings);
    try {
      localStorage.setItem(movementKey, JSON.stringify(movement));
      localStorage.setItem('nachtwache:world', JSON.stringify(world));
      localStorage.setItem('nachtwache:dash-mode', dashMode);
    } catch {
      // The room still retains its current settings when local storage is unavailable.
    }
    send({ type: 'settings', ...settings });
    return true;
  },
);

$('code').value = requestedCode;
$('sound').hidden = role !== 'host';
$('sound').setAttribute('aria-pressed', 'false');
$('sound').addEventListener('click', () => setAudio(!soundOn));
$('create').addEventListener('click', () => {
  setAudio(true, true);
  send({ type: 'create', movement, world, dashMode });
});
$('join-form').addEventListener('submit', event => {
  event.preventDefault();
  joinAsGuest($('code').value.trim().toUpperCase());
});
$('ghost-count').addEventListener('change', event => send({ type: 'setup', count: Number(event.target.value) }));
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
