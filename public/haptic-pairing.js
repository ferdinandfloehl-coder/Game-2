export function createHapticPairing(send) {
  const panel = document.getElementById('haptic-pairing');
  const player = document.getElementById('haptic-player');
  const count = document.getElementById('haptic-count');
  const status = document.getElementById('haptic-status');
  const qr = document.getElementById('haptic-qr');
  const codes = document.getElementById('haptic-codes');
  let room;
  let connected = false;
  let currentInvite;

  function showStatus() {
    const index = Number(player.value);
    status.textContent = !connected ? 'Warte auf die Verbindung zum Spielserver.'
      : room?.haptics?.[index] ? 'iPhone verbunden'
      : currentInvite?.player === index ? 'Warte auf das iPhone.' : 'QR-Code wird geladen …';
  }

  function requestInvite() {
    currentInvite = undefined;
    qr.hidden = true;
    codes.hidden = true;
    showStatus();
    if (connected) send({ type: 'haptic-invite', origin: location.origin, player: Number(player.value) });
  }

  document.getElementById('open-haptics').addEventListener('click', () => {
    panel.showModal();
    requestInvite();
  });
  document.getElementById('close-haptics').addEventListener('click', () => panel.close());
  player.addEventListener('change', requestInvite);

  return {
    roomChanged(next, online) {
      const wasOnline = connected;
      const previousCode = room?.code;
      room = next;
      connected = online;
      count.textContent = (room?.haptics?.filter(Boolean).length ?? 0) + '/4';
      if (panel.open && connected && (!wasOnline || previousCode !== room?.code)) requestInvite();
      else if (panel.open) showStatus();
    },
    invite(message) {
      if (!panel.open || message.code !== room?.code || message.player !== Number(player.value)) return;
      currentInvite = message;
      qr.src = message.image;
      document.getElementById('haptic-code').textContent = message.code;
      document.getElementById('haptic-pin').textContent = message.pin;
      qr.hidden = false;
      codes.hidden = false;
      showStatus();
    },
    close() {
      if (panel.open) panel.close();
    },
  };
}
