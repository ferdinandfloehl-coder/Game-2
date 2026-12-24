export const DEFAULT_SERVER = 'https://game-2-nachtwache.onrender.com';
export const PLAYERS = [
  { name: 'Grün', color: '#7ce4bc' },
  { name: 'Orange', color: '#ffbc72' },
  { name: 'Blau', color: '#82b5ff' },
  { name: 'Rosa', color: '#f694d7' },
];

export function pairFromFields({ server = DEFAULT_SERVER, code, pin, player }) {
  const cleanCode = String(code ?? '').trim().toUpperCase();
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  const index = Number(player);
  if (!/^[2-9A-HJ-NP-Z]{5}$/.test(cleanCode) || !/^[2-9A-HJ-NP-Z]{6}$/.test(cleanPin) ||
      player == null || !Number.isInteger(index) || !PLAYERS[index]) {
    throw new Error('Wähle deine Farbe und prüfe Raumcode und Koppelcode.');
  }
  const endpoint = new URL(server);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) {
    throw new Error('Für die Kopplung wird eine HTTPS-Spieladresse benötigt.');
  }
  return { endpoint: 'wss://' + endpoint.host + '/live', code: cleanCode, pin: cleanPin, player: index };
}

export function pairFromQR(text) {
  const url = new URL(text);
  if (url.protocol !== 'nachtwache:' || url.hostname !== 'haptik') {
    throw new Error('Öffne am iPad „Vibration koppeln“ und scanne den QR-Code für deine Farbe.');
  }
  const params = url.searchParams;
  return pairFromFields({
    server: params.get('server'),
    code: params.get('code'),
    pin: params.get('pin'),
    player: params.get('player'),
  });
}

export function pairRequest({ code, pin, player }) {
  return JSON.stringify({ type: 'pair-haptics', code, pin, player });
}

export function readMessage(data) {
  try {
    const message = JSON.parse(data);
    if (message?.type === 'haptic-state' &&
        ['lobby', 'paused', 'playing', 'finished'].includes(message.phase) &&
        [0, 1, 2].includes(message.level)) {
      return message;
    }
    if (message?.type === 'haptic-joined' || message?.type === 'haptic-replaced' || message?.type === 'error') {
      return message;
    }
  } catch {
    // Invalid frames do not change the last valid warning.
  }
  return null;
}
