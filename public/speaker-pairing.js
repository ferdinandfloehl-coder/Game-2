export function createSpeakerPairing(send) {
  const panel = document.getElementById('speaker-pairing');
  const player = document.getElementById('speaker-player');
  const count = document.getElementById('speaker-count');
  const status = document.getElementById('speaker-status');
  const qr = document.getElementById('speaker-qr');
  const link = document.getElementById('speaker-link');
  const codes = document.getElementById('speaker-codes');
  let room;
  let connected = false;
  let currentInvite;

  function showStatus() {
    const index = Number(player.value);
    status.textContent = !connected ? 'Warte auf die Verbindung zum Spielserver.'
      : room?.speakers?.[index] ? 'Box verbunden'
      : currentInvite?.player === index ? 'Warte auf die Empfangsseite.' : 'QR-Code wird geladen …';
  }

  function requestInvite() {
    currentInvite = undefined;
    qr.hidden = true;
    codes.hidden = true;
    link.hidden = true;
    showStatus();
    if (connected) send({ type: 'speaker-invite', origin: location.origin, player: Number(player.value) });
  }

  document.getElementById('open-speakers').addEventListener('click', () => {
    panel.showModal();
    requestInvite();
  });
  document.getElementById('close-speakers').addEventListener('click', () => panel.close());
  player.addEventListener('change', requestInvite);

  return {
    roomChanged(next, online) {
      const wasOnline = connected;
      const previousCode = room?.code;
      room = next;
      connected = online;
      count.textContent = (room?.speakers?.filter(Boolean).length ?? 0) + '/4';
      if (panel.open && connected && (!wasOnline || previousCode !== room?.code)) requestInvite();
      else if (panel.open) showStatus();
    },
    invite(message) {
      if (!panel.open || message.code !== room?.code || message.player !== Number(player.value)) return;
      currentInvite = message;
      qr.src = message.image;
      document.getElementById('speaker-code').textContent = message.code;
      document.getElementById('speaker-pin').textContent = message.pin;
      qr.hidden = false;
      codes.hidden = false;
      link.href = message.url;
      link.hidden = false;
      showStatus();
    },
    close() {
      if (panel.open) panel.close();
    },
  };
}
