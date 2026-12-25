import { createWarningAudio } from './warning-audio.js';
import { HUNTER_COLORS } from './controls.js';

const $ = id => document.getElementById(id);
const form = $('speaker-form');
const names = ['Grün', 'Gelb', 'Blau', 'Rot'];
const params = new URLSearchParams(location.hash.slice(1));
$('speaker-room').value = params.get('code') ?? '';
$('speaker-pin').value = params.get('pin') ?? '';
if (/^[0-3]$/.test(params.get('player') ?? '')) $('speaker-color').value = params.get('player');

let pairing;
let audio;
let socket;
let retry;
let deadline;
let heartbeat;
let wakeLock;
let lastSignal;
let linked = false;

function status(text) {
  $('receiver-status').textContent = text;
}

function stopTimers() {
  clearTimeout(retry);
  clearTimeout(deadline);
  clearInterval(heartbeat);
}

function showForm() {
  form.hidden = false;
  $('activate-speaker').disabled = false;
  $('speaker-actions').hidden = true;
}

function stop(message) {
  pairing = undefined;
  audio?.close();
  audio = undefined;
  stopTimers();
  const old = socket;
  socket = undefined;
  linked = false;
  old?.close();
  wakeLock?.release().catch(() => {});
  wakeLock = undefined;
  showForm();
  status(message);
}

async function keepScreenOn(current) {
  try {
    const lock = await navigator.wakeLock?.request('screen');
    if (socket === current && linked && !document.hidden) wakeLock = lock;
    else await lock?.release();
  } catch {
    // The device can still play while the page stays active.
  }
}

function connect() {
  if (!pairing || socket || document.hidden) return;
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const live = new WebSocket(protocol + '//' + location.host + '/live');
  socket = live;
  deadline = setTimeout(() => live.close(), 6500);
  live.addEventListener('open', () => {
    if (socket === live) live.send(JSON.stringify({ type: 'pair-speaker', ...pairing }));
  });
  live.addEventListener('message', event => {
    if (socket !== live) return;
    const message = JSON.parse(event.data);
    if (message.type === 'error') {
      stop(message.text);
    } else if (message.type === 'speaker-replaced') {
      stop('Diese Spielerfarbe ist auf einem anderen Gerät verbunden.');
    } else if (message.type === 'speaker-joined') {
      clearTimeout(deadline);
      linked = true;
      lastSignal = Date.now();
      form.hidden = true;
      $('speaker-actions').hidden = false;
      $('receiver-status').style.color = HUNTER_COLORS[pairing.player];
      status('Box verbunden · ' + names[pairing.player]);
      void keepScreenOn(live);
      heartbeat = setInterval(() => {
        if (Date.now() - lastSignal > 4000) live.close();
      }, 1000);
    } else if (message.type === 'speaker-state' && linked) {
      lastSignal = Date.now();
      const levels = [];
      levels[pairing.player] = message.phase === 'playing' ? message.level : 0;
      audio.update(levels);
      const label = message.level === 2 ? 'Alarm' : message.level === 1 ? 'Warnung' : 'Box verbunden';
      status(names[pairing.player] + ' · ' + label);
    }
  });
  live.addEventListener('close', event => {
    if (socket !== live) return;
    socket = undefined;
    linked = false;
    audio.update([]);
    stopTimers();
    wakeLock?.release().catch(() => {});
    wakeLock = undefined;
    if (event.code === 4001 || event.code === 4004) {
      stop(event.code === 4001 ? 'Diese Spielerfarbe ist auf einem anderen Gerät verbunden.' : 'Der Spielraum ist abgelaufen.');
      return;
    }
    status(document.hidden ? 'Seite im Vordergrund öffnen.' : 'Verbinde erneut …');
    if (!document.hidden) retry = setTimeout(connect, 1000);
  });
  live.addEventListener('error', () => live.close());
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const code = $('speaker-room').value.trim().toUpperCase();
  const pin = $('speaker-pin').value.trim().toUpperCase();
  const player = Number($('speaker-color').value);
  if (!/^[2-9A-HJ-NP-Z]{5}$/.test(code) || !/^[2-9A-HJ-NP-Z]{6}$/.test(pin)) {
    status('Prüfe Raumcode und Koppelcode am iPad.');
    return;
  }
  $('activate-speaker').disabled = true;
  status('Lade den Warnton …');
  audio = createWarningAudio({
    players: [player],
    onBlocked: () => stop('Der Browser hat den Ton gestoppt. Tippe erneut auf „Ton aktivieren“.'),
  });
  try {
    await audio.enable();
    pairing = { code, pin, player };
    connect();
  } catch {
    stop('Der Ton konnte nicht gestartet werden. Tippe erneut auf „Ton aktivieren“.');
  }
});

$('test-speaker').addEventListener('click', async () => {
  if (!pairing) return;
  try {
    await audio.enable(pairing.player);
  } catch {
    stop('Der Ton konnte nicht gestartet werden. Tippe erneut auf „Ton aktivieren“.');
  }
});
$('close-speaker').addEventListener('click', () => stop('Die Box ist getrennt.'));

document.addEventListener('visibilitychange', () => {
  if (!pairing) return;
  if (document.hidden) {
    audio.update([]);
    socket?.close();
  } else if (!socket) {
    connect();
  }
});
