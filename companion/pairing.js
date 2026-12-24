export const DEFAULT_SERVER = 'https://game-2-nachtwache.onrender.com';
export const PLAYERS = [
  { name: 'Grün', color: '#7ce4bc' },
  { name: 'Orange', color: '#ffbc72' },
  { name: 'Blau', color: '#82b5ff' },
  { name: 'Rosa', color: '#f694d7' },
];

function connectionConfig({ server = DEFAULT_SERVER, code, player }) {
  const cleanCode = String(code ?? '').trim().toUpperCase();
  const index = Number(player);
  if (!/^[2-9A-HJ-NP-Z]{5}$/.test(cleanCode) || player == null || player === '' ||
      !Number.isInteger(index) || !PLAYERS[index]) {
    throw new Error('Wähle deine Farbe und prüfe den Raumcode.');
  }
  const endpoint = new URL(server);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) {
    throw new Error('Für die Kopplung wird eine HTTPS-Spieladresse benötigt.');
  }
  return { endpoint: 'wss://' + endpoint.host + '/live', code: cleanCode, player: index };
}

export function pairFromFields({ pin, ...values }) {
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  if (!/^[2-9A-HJ-NP-Z]{6}$/.test(cleanPin)) throw new Error('Prüfe den Koppelcode auf dem iPad.');
  return { ...connectionConfig(values), pin: cleanPin };
}

export function pairFromQR(text) {
  const url = new URL(text);
  if (url.protocol === 'https:' && url.pathname === '/haptik-koppeln') {
    const params = new URLSearchParams(url.hash.slice(1));
    return pairFromFields({
      server: url.origin, code: params.get('code'), pin: params.get('pin'), player: params.get('player'),
    });
  }
  if (url.protocol === 'nachtwache:' && url.hostname === 'haptik') {
    const params = url.searchParams;
    return pairFromFields({
      server: params.get('server'), code: params.get('code'), pin: params.get('pin'), player: params.get('player'),
    });
  }
  throw new Error('Öffne am iPad „Vibration koppeln“ und scanne den Koppel-QR für deine Farbe.');
}

export function pairFromLaunch(invite) {
  if (!invite || !/^[A-Za-z0-9_-]{20}$/.test(invite.ticket ?? '')) return null;
  try {
    return { ...connectionConfig(invite), ticket: invite.ticket };
  } catch {
    return null;
  }
}

export function pairRequest({ code, pin, player, ticket }) {
  return JSON.stringify({ type: 'pair-haptics', code, player, ...(ticket ? { ticket } : { pin }) });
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
