import assert from 'node:assert/strict';
import test from 'node:test';
import { createSnapshotPlayback } from '../public/snapshot-playback.js';

function displayedTime({ earlier, later, ratio }) {
  return earlier.elapsedMs + (later.elapsedMs - earlier.elapsedMs) * ratio;
}

test('clustered late snapshots do not cause large movement jumps', () => {
  const playback = createSnapshotPlayback();
  const arrivals = [];
  const early = [0, 24, 5, 32, 1, 39, 4, 0];
  for (let i = 0; i < 180; i++) {
    const elapsedMs = i * 50;
    const burst = [112, 69, 21][i % 32 - 12] ?? 0;
    const arrival = Math.max((arrivals.at(-1)?.arrival ?? 0) + 1, elapsedMs + early[i % early.length] + burst + 22);
    arrivals.push({ elapsedMs, arrival });
  }

  let packet = 0;
  let previous;
  let movingFrames = 0;
  for (let now = 0; now < 8800; now += 1000 / 60) {
    while (packet < arrivals.length && arrivals[packet].arrival <= now) {
      const { elapsedMs, arrival } = arrivals[packet++];
      playback.push({ elapsedMs }, arrival);
    }
    const frame = playback.frame(now);
    if (!frame || now < 1000) continue;
    const current = displayedTime(frame);
    if (previous !== undefined) {
      assert.ok(current >= previous, 'playback must never rewind a moving actor');
      assert.ok(current - previous < 21, 'a burst must not compress several steps into one frame');
      if (current - previous > 1) movingFrames++;
    }
    previous = current;
  }

  assert.ok(movingFrames > 450);
  assert.ok(playback.stats().delay > 80);
  assert.ok(playback.stats().holds < 12);
});

test('playback waits at the newest state and discards the buffer after a long interruption', () => {
  const playback = createSnapshotPlayback();
  playback.push({ elapsedMs: 0 }, 30);
  playback.push({ elapsedMs: 50 }, 80);
  playback.push({ elapsedMs: 100 }, 130);
  for (let now = 130; now < 420; now += 16) playback.frame(now);
  assert.equal(displayedTime(playback.frame(420)), 100);
  assert.equal(playback.stats().holds, 1);

  playback.push({ elapsedMs: 150 }, 1100);
  assert.equal(displayedTime(playback.frame(1106)), 150);
  assert.equal(playback.stats().delay, 80);
  playback.reset();
  assert.equal(playback.frame(1300), null);
});
