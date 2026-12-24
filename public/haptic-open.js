const params = new URLSearchParams(location.hash.slice(1));
const code = params.get('code');
const player = params.get('player');
const pin = params.get('pin');
const ticket = params.get('ticket');

if (/^[2-9A-HJ-NP-Z]{5}$/.test(code ?? '') && /^[0-3]$/.test(player ?? '') &&
    /^[2-9A-HJ-NP-Z]{6}$/.test(pin ?? '') && /^[A-Za-z0-9_-]{20}$/.test(ticket ?? '')) {
  const name = ['Grün', 'Orange', 'Blau', 'Rosa'][Number(player)];
  document.getElementById('pairing-help').textContent = 'Dieses iPhone vibriert für ' + name + '.';
  document.getElementById('pairing-player').textContent = name;
  document.getElementById('pairing-code').textContent = code;
  document.getElementById('pairing-pin').textContent = pin;
  const launch = new URLSearchParams({ platform: 'ios', code, player, ticket });
  const scheme = location.protocol === 'https:' ? 'exps:' : 'exp:';
  document.getElementById('open-companion').href = scheme + '//' + location.host + '/haptik-app?' + launch;
  document.getElementById('pairing-details').hidden = false;
}
