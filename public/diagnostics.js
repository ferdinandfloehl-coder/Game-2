const SAMPLE_WINDOW = 6000;
const HISTORY_LIMIT = 90;

function percentile(values, rank) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * rank) - 1];
}

const rounded = value => value == null ? null : Math.round(value * 10) / 10;
const metric = (value, unit) => value == null ? '—' : value + ' ' + unit;

export function createDiagnostics(send, getContext) {
  const panel = document.getElementById('diagnostics');
  const toggle = document.getElementById('open-diagnostics');
  const summary = document.getElementById('diagnostic-summary');
  const status = document.getElementById('diagnostic-status');
  const labels = document.getElementById('diagnostic-metrics');
  const copy = document.getElementById('copy-diagnostics');
  copy.hidden = !navigator.clipboard;
  const metrics = new Map([
    ['fps', ['Bildrate', 'FPS']],
    ['frameP95', ['Bildabstand (95 %)', 'ms']],
    ['maxFrameGap', ['Größte Bildlücke', 'ms']],
    ['longFrames', ['Lange Bildabstände über 40 ms', 'in 6 s']],
    ['rtt', ['WebSocket-Rundlauf', 'ms']],
    ['snapshots', ['Spielzustände am Gerät', '/s']],
    ['snapshotP95', ['Paketabstand (95 %)', 'ms']],
    ['playbackDelay', ['Puffer für Spielupdates', 'ms']],
    ['serverTicks', ['Server-Simulation', '/s']],
    ['serverUpdates', ['Server-Sendezyklen', '/s']],
    ['serverGap', ['Größte Server-Taktlücke', 'ms']],
  ]);
  const displays = new Map();
  for (const [key, [title]] of metrics) {
    const term = document.createElement('dt');
    const value = document.createElement('dd');
    term.textContent = title;
    value.textContent = '—';
    labels.append(term, value);
    displays.set(key, value);
  }

  let context = {};
  let roundActive = false;
  let frames = [];
  let packets = [];
  let measurements = [];
  let events = [];
  let server = {};
  let lastFrame;
  let seq = 0;
  let pending;
  let rtt = null;
  let connected = false;
  let lastActivity;

  function clearWindow() {
    frames = [];
    packets = [];
    lastFrame = undefined;
    lastActivity = undefined;
  }

  function record(type, details) {
    events.push({ time: new Date().toISOString(), type, ...(details && { details }) });
    if (events.length > HISTORY_LIMIT) events.shift();
  }

  function setRound(active) {
    if (active === roundActive) return;
    roundActive = active;
    clearWindow();
    record(active ? 'round-sampling-started' : 'round-sampling-stopped');
  }

  function sampling() {
    return roundActive && !document.hidden;
  }

  function point(list, now, value) {
    list.push({ now, value });
  }

  function networkStatus(online, details) {
    connected = online;
    pending = undefined;
    rtt = null;
    server = {};
    if (!online) clearWindow();
    record(online ? 'websocket-open' : 'websocket-close', details);
    if (online && !panel.hidden) ping();
  }

  function ping() {
    if (!connected || document.hidden) return;
    if (pending && performance.now() - pending.sent < 4000) return;
    if (pending) {
      record('websocket-timeout');
      rtt = null;
    }
    pending = { seq: ++seq, sent: performance.now() };
    send({ type: 'ping', seq });
  }

  function update() {
    const now = performance.now();
    context = getContext();
    frames = frames.filter(sample => now - sample.now <= SAMPLE_WINDOW);
    packets = packets.filter(sample => now - sample.now <= SAMPLE_WINDOW);
    const intervals = frames.map(sample => sample.value);
    const packetGaps = packets.map(sample => sample.value).filter(value => value != null);
    const packetSpan = packets.length > 1 ? packets.at(-1).now - packets[0].now : 0;
    const frameAverage = intervals.length ? intervals.reduce((sum, value) => sum + value, 0) / intervals.length : 0;
    const data = {
      time: new Date().toISOString(),
      phase: context.phase,
      connected,
      fps: frameAverage ? rounded(1000 / frameAverage) : null,
      frameP95: rounded(percentile(intervals, 0.95)),
      maxFrameGap: intervals.length ? rounded(Math.max(...intervals)) : null,
      longFrames: intervals.length ? intervals.filter(value => value > 40).length : null,
      rtt: rounded(rtt),
      snapshots: packetSpan > 0 ? rounded((packets.length - 1) * 1000 / packetSpan) : null,
      snapshotP95: rounded(percentile(packetGaps, 0.95)),
      playbackDelay: context.playback?.delay ?? null,
      playbackHolds: context.playback?.holds ?? null,
      lastSnapshotAge: sampling() && lastActivity ? Math.round(now - lastActivity) : null,
      serverTicks: server.ticks ?? null,
      serverUpdates: server.updates ?? null,
      serverGap: server.maxGap ?? null,
      serverDroppedMs: server.droppedMs ?? null,
    };
    if (sampling() || !panel.hidden) {
      measurements.push(data);
      if (measurements.length > HISTORY_LIMIT) measurements.shift();
    }

    if (!panel.hidden) {
      for (const [key, [, unit]] of metrics) displays.get(key).textContent = metric(data[key], unit);
      const issues = [];
      if (data.rtt > 160 || data.snapshotP95 > 105 || data.lastSnapshotAge > 300) issues.push('Spielzustände kommen verzögert an.');
      if (data.frameP95 > 36 || data.maxFrameGap > 90 || data.longFrames >= 3) issues.push('Dieses Gerät zeichnet zeitweise langsamer.');
      if (data.serverGap > 55 || (data.serverTicks != null && data.serverTicks < 56)) issues.push('Der Spielserver meldet Taktlücken.');
      summary.textContent = !connected ? 'WebSocket ist gerade getrennt.'
        : issues.length ? issues.join(' ')
        : sampling() ? (data.fps && data.snapshots ? 'Bildrate und Verbindung im üblichen Bereich.' : 'Sammle Messwerte für diese Runde …')
        : 'Starte eine Runde für Messwerte zu Bildrate und Spielzuständen.';
    }
    if (sampling() || !panel.hidden) ping();
  }

  function report() {
    return JSON.stringify({
      created: new Date().toISOString(),
      device: {
        browser: navigator.userAgent,
        screen: { width: screen.width, height: screen.height, pixelRatio: devicePixelRatio },
        viewport: { width: innerWidth, height: innerHeight },
      },
      game: context,
      measurements,
      events,
    }, null, 2);
  }

  function show(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    status.textContent = '';
    if (open) update();
  }

  toggle.addEventListener('click', () => show(panel.hidden));
  document.getElementById('close-diagnostics').addEventListener('click', () => {
    show(false);
    toggle.focus();
  });
  document.addEventListener('keydown', event => {
    if (!panel.hidden && event.key === 'Escape') show(false);
  });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(report());
      status.textContent = 'Bericht kopiert.';
    } catch {
      status.textContent = 'Nutze „JSON laden“, um den Bericht zu speichern.';
    }
  });
  document.getElementById('save-diagnostics').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([report()], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.download = 'nachtwache-diagnose.json';
    anchor.href = url;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.addEventListener('visibilitychange', () => {
    if (roundActive) record(document.hidden ? 'tab-hidden' : 'tab-visible');
    pending = undefined;
    clearWindow();
  });
  setInterval(update, 1000);

  return {
    setRound,
    record,
    networkStatus,
    pong(message) {
      if (pending?.seq !== message.seq) return;
      rtt = performance.now() - pending.sent;
      server = message.server ?? {};
      pending = undefined;
    },
    frame(now) {
      if (!sampling()) return;
      if (lastFrame != null) point(frames, now, now - lastFrame);
      lastFrame = now;
    },
    snapshot() {
      if (!sampling()) return;
      const now = performance.now();
      point(packets, now, lastActivity == null ? null : now - lastActivity);
      lastActivity = now;
    },
  };
}
