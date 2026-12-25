const BASE_DELAY = 80;
const MAX_DELAY = 200;
const OFFSET_SAMPLES = 48;
const SNAPSHOTS = 16;

export function createSnapshotPlayback() {
  const queue = [];
  const offsets = [];
  let clockOffset = 0;
  let jitter = 0;
  let lastArrival = null;
  let playhead = null;
  let lastFrame = null;
  let holding = false;
  let holds = 0;

  function delay() {
    return Math.min(MAX_DELAY, BASE_DELAY + jitter);
  }

  function reset() {
    queue.length = 0;
    offsets.length = 0;
    clockOffset = 0;
    jitter = 0;
    lastArrival = null;
    playhead = null;
    lastFrame = null;
    holding = false;
  }

  return {
    reset,
    push(state, arrival) {
      if (lastArrival !== null && arrival - lastArrival > 750) reset();
      const time = Number.isFinite(state.elapsedMs) ? state.elapsedMs : -state.remaining * 1000;
      const newest = queue.at(-1);
      if (newest && time < newest.time) return;
      if (newest && time === newest.time) {
        newest.state = state;
        return;
      }

      const offset = arrival - time;
      offsets.push(offset);
      if (offsets.length > OFFSET_SAMPLES) offsets.shift();
      clockOffset = Math.min(...offsets);
      jitter = Math.max(offset - clockOffset, jitter * .975);
      lastArrival = arrival;
      queue.push({ time, state });
      if (queue.length > SNAPSHOTS) queue.shift();
    },
    frame(now) {
      if (!queue.length) return null;
      const latest = queue.at(-1).time;
      const target = now - clockOffset - delay();
      const delta = lastFrame === null ? 0 : Math.max(0, Math.min(50, now - lastFrame));
      lastFrame = now;
      if (playhead === null) {
        if (queue.length < 2 || target < queue[0].time) {
          return { earlier: queue[0].state, later: queue[0].state, ratio: 1 };
        }
        playhead = Math.min(target, latest);
      } else {
        // Ease the playout clock toward the target so a late burst can't jump actors forward.
        const correction = Math.max(-.18, Math.min(.18, (target - playhead - delta) / 250));
        const next = playhead + delta * (1 + correction);
        const underrun = next > latest + 8;
        if (underrun && !holding) holds++;
        holding = underrun;
        playhead = Math.max(queue[0].time, Math.min(next, latest));
      }

      while (queue.length > 2 && queue[1].time <= playhead) queue.shift();
      const earlier = queue[0];
      const later = queue[1] ?? earlier;
      const ratio = later === earlier ? 1 : Math.max(0, Math.min(1, (playhead - earlier.time) / (later.time - earlier.time)));
      return { earlier: earlier.state, later: later.state, ratio };
    },
    stats: () => ({ delay: Math.round(delay()), holds }),
  };
}
