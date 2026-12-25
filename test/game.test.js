import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGameMap } from '../map-loader.js';
import { canStand, canSee, createRound, emptyInput, loadMap, practiceGhostInput, roundView, tickRound } from '../game.js';

const open = loadMap({ width: 32, height: 20 });
const wall = loadMap({ width: 32, height: 20, walls: [{ x: 10, y: 1, w: 1, h: 12 }] });
const noHunters = () => Array.from({ length: 4 }, emptyInput);
const idle = () => [emptyInput()];
const step = 1 / 60;

test('Walls block movement, sight and flashlight damage', () => {
  const round = createRound(wall, 1);
  Object.assign(round.hunters[0], { x: 9.55, y: 4, angle: 0 });
  Object.assign(round.ghosts[0], { x: 11.6, y: 4 });
  const inputs = noHunters();
  inputs[0] = { x: 1, y: 0, action: true };
  for (let frame = 0; frame < 60; frame++) tickRound(round, wall, inputs, idle(), step);
  assert.ok(round.hunters[0].x < 9.62);
  assert.equal(round.ghosts[0].health, 100);
  assert.equal(canSee(wall, round.hunters[0], round.ghosts[0]), false);
  assert.equal(canStand(wall, 10.1, 4), false);
});

test('Near ghosts trigger warnings but only the flashlight reveals them on the iPad', () => {
  const round = createRound(open, 1);
  Object.assign(round.hunters[0], { x: 7, y: 11, angle: 0 });
  Object.assign(round.ghosts[0], { x: 10, y: 11 });
  const inputs = noHunters();
  tickRound(round, open, inputs, idle(), step);
  assert.equal(roundView(round, 'host').ghosts.length, 0);
  assert.equal(roundView(round, 'host').hunters[0].near, true);
  assert.equal(roundView(round, 'ghost').ghosts.length, 1);
  inputs[0].action = true;
  tickRound(round, open, inputs, idle(), step);
  assert.equal(roundView(round, 'host').ghosts.length, 1);
  assert.ok(round.ghosts[0].health < 100);
  assert.ok(round.hunters[0].charge < 100);
});

test('A ghost can grab a hunter and another hunter can revive them with light', () => {
  const round = createRound(open, 1);
  Object.assign(round.hunters[0], { x: 7, y: 11, protection: 0 });
  Object.assign(round.hunters[1], { x: 4, y: 11, angle: 0 });
  Object.assign(round.ghosts[0], { x: 7.8, y: 11 });
  const inputs = noHunters();
  tickRound(round, open, inputs, [{ ...emptyInput(), action: true }], step);
  assert.equal(round.hunters[0].down, true);
  assert.ok(round.ghosts[0].cooldown > 0);
  inputs[1].action = true;
  for (let frame = 0; frame < 70; frame++) tickRound(round, open, inputs, idle(), step);
  assert.equal(round.hunters[0].down, false);
  assert.ok(round.hunters[0].protection > 0);
});

test('Revival time and the visible progress both use the lobby setting', () => {
  const round = createRound(open, 1, () => .5, undefined, undefined, { reviveSeconds: 2 });
  Object.assign(round.hunters[0], { x: 7, y: 11, down: true });
  Object.assign(round.hunters[1], { x: 4, y: 11, angle: 0 });
  const inputs = noHunters();
  inputs[1].action = true;
  for (let frame = 0; frame < 60; frame++) tickRound(round, open, inputs, idle(), step);
  assert.ok(round.hunters[0].down);
  assert.ok(Math.abs(roundView(round, 'host').hunters[0].rescueProgress - .5) < .001);

  for (let frame = 0; frame < 61; frame++) tickRound(round, open, inputs, idle(), step);
  assert.equal(round.hunters[0].down, false);
  assert.equal(roundView(round, 'host').hunters[0].rescueProgress, 0);
});

test('Warning beeps accelerate with the nearest active ghost inside either radius', () => {
  const round = createRound(open, 2, () => .5, undefined, undefined, { alertNear: 3, alertFar: 8 });
  const [hunter] = round.hunters;
  Object.assign(hunter, { x: 10, y: 10 });
  Object.assign(round.ghosts[1], { x: 16, y: 10 });
  const sample = distance => {
    Object.assign(round.ghosts[0], { x: hunter.x + distance, y: hunter.y });
    tickRound(round, open, noHunters(), [emptyInput(), emptyInput()], step);
    return roundView(round, 'host').hunters[0].warningInterval;
  };
  const otherGhostOnly = sample(10);
  const approaching = [5, 4, 3, 2, 1].map(sample);
  assert.ok(approaching.every((interval, i) => interval < (approaching[i - 1] ?? otherGhostOnly)));
  assert.ok(approaching.every(interval => interval >= 350));
  assert.equal(roundView(round, 'ghost').hunters[0].warningInterval, 0);
  round.ghosts[0].health = 0;
  assert.equal(sample(1), otherGhostOnly);
  round.ghosts[1].x = hunter.x + 9;
  assert.equal(sample(1), 0);
});

test('A defeated ghost stays visible and immobile while the other ghost can keep playing', () => {
  const round = createRound(open, 2, () => .5);
  Object.assign(round.hunters[0], { x: 7, y: 11, angle: 0 });
  Object.assign(round.ghosts[0], { x: 10, y: 11, angle: 0, health: .5 });
  Object.assign(round.ghosts[1], { x: 24, y: 11 });
  const inputs = noHunters();
  inputs[0].action = true;
  tickRound(round, open, inputs, [emptyInput(), emptyInput()], step);
  const fallen = { id: 0, x: 10, y: 11, angle: 0, down: true };
  assert.deepEqual(roundView(round, 'host').ghosts, [fallen]);
  assert.deepEqual(roundView(round, 'ghost').ghosts[0], { ...fallen, health: 0, maxHealth: 75 });

  const forward = { ...emptyInput(), x: 1, action: true, dash: true };
  for (let frame = 0; frame < 70; frame++) tickRound(round, open, inputs, [forward, forward], step);
  assert.equal(round.ghosts[0].health, 0);
  assert.deepEqual(roundView(round, 'ghost').ghosts[0], { ...fallen, health: 0, maxHealth: 75 });
  assert.ok(round.ghosts[1].x > 24);
  assert.equal(round.winner, null);
});

test('Batteries spawn on walkable ground and restore charge on pickup', () => {
  const zero = () => 0;
  const round = createRound(wall, 2, zero);
  round.nextBattery = 0;
  const ghosts = [emptyInput(), emptyInput()];
  tickRound(round, wall, noHunters(), ghosts, step, zero);
  assert.equal(round.batteries.length, 1);
  assert.ok(canStand(wall, round.batteries[0].x, round.batteries[0].y));
  const { x, y } = round.batteries[0];
  Object.assign(round.hunters[0], { x, y, charge: 20 });
  tickRound(round, wall, noHunters(), ghosts, step, zero);
  assert.equal(round.hunters[0].charge, 65);
  assert.equal(round.batteries.length, 0);
});

test('Rounds end when the lights survive or every hunter is down', () => {
  const survival = createRound(open, 1);
  survival.remaining = step;
  tickRound(survival, open, noHunters(), idle(), step);
  assert.equal(survival.winner, 'hunters');
  const defeat = createRound(open, 1);
  defeat.hunters.forEach(hunter => { hunter.down = true; });
  tickRound(defeat, open, noHunters(), idle(), step);
  assert.equal(defeat.winner, 'ghosts');
});

test('Everyone spawns within walkable space', () => {
  const round = createRound(wall, 2);
  const actors = [...round.hunters, ...round.ghosts];
  for (let index = 0; index < actors.length; index++) {
    const { x, y } = actors[index];
    assert.ok(canStand(wall, x, y));
    for (const other of actors.slice(index + 1)) assert.ok(Math.hypot(x - other.x, y - other.y) > 0.8);
  }
  assert.throws(() => loadMap({ width: 32, height: 20, walls: [{ x: 0, y: 0, w: 32, h: 20 }] }));
});

test('Ghosts start each round with the configured health for their game mode', () => {
  const settings = { ghostHealthSolo: 150, ghostHealthDuo: 45 };
  const solo = createRound(open, 1, Math.random, undefined, undefined, settings);
  const duo = createRound(open, 2, Math.random, undefined, undefined, settings);
  const readHealth = round => roundView(round, 'ghost').ghosts.map(({ health, maxHealth }) => [health, maxHealth]);

  assert.deepEqual(readHealth(solo), [[150, 150]]);
  assert.deepEqual(readHealth(duo), [[45, 45], [45, 45]]);
  assert.deepEqual(readHealth(createRound(open, 2)), [[75, 75], [75, 75]]);
});

test('Room settings apply distinct running and turning speeds to both teams', () => {
  const round = createRound(open, 1, Math.random, {
    hunterSpeed: 3, hunterLightSpeed: 2, ghostSpeed: 6, hunterTurn: 90, ghostTurn: 180,
  });
  const inputs = noHunters();
  inputs[0] = { x: 1, y: 0, action: true };
  inputs[1] = { x: -1, y: 0, action: false };
  const [lit, running] = round.hunters;
  const [ghost] = round.ghosts;
  Object.assign(lit, { x: 5, y: 5, angle: -Math.PI / 2 });
  Object.assign(running, { x: 25, y: 5, angle: -Math.PI + 0.1 });
  Object.assign(ghost, { x: 16, y: 14, angle: 0 });

  tickRound(round, open, inputs, [{ x: 0, y: 1, action: false }], 0.1);
  assert.ok(Math.abs(lit.x - 5.2) < 1e-8);
  assert.ok(Math.abs(lit.angle + Math.PI * .45) < 1e-8);
  assert.ok(Math.abs(running.x - 24.7) < 1e-8);
  assert.ok(Math.abs(Math.abs(running.angle) - Math.PI) < 1e-8);
  assert.ok(Math.abs(ghost.y - 14.6) < 1e-8);
  assert.ok(Math.abs(ghost.angle - Math.PI * .1) < 1e-8);
});

test('Movement defaults are slower and out-of-range values are corrected', () => {
  const standard = createRound(open, 1).movement;
  assert.ok(standard.hunterSpeed < 5);
  assert.ok(standard.ghostSpeed < 5.7);
  const adjusted = createRound(open, 1, Math.random, { hunterSpeed: -1, ghostTurn: 2500, ghostSpeed: '7' });
  assert.equal(adjusted.movement.hunterSpeed, 2);
  assert.equal(adjusted.movement.ghostTurn, 1080);
  assert.equal(adjusted.movement.ghostSpeed, standard.ghostSpeed);
});

test('Cross-shaped arenas have connected arms and closed corners for movement, sight and spawns', () => {
  const cross = loadMap({ width: 36, height: 24, cornerCutouts: { width: 6, height: 4.5 } });
  for (const [x, y] of [[3, 2], [33, 2], [3, 22], [33, 22]]) assert.equal(canStand(cross, x, y), false);
  for (const [x, y] of [[18, 2], [3, 12], [33, 12], [18, 22], [18, 12]]) assert.equal(canStand(cross, x, y), true);
  assert.equal(canSee(cross, { x: 4, y: 5.25 }, { x: 6.75, y: 2.25 }), false);
  assert.equal(canSee(cross, { x: 3, y: 12 }, { x: 33, y: 12 }), true);
  const round = createRound(cross, 2, () => 0);
  round.nextBattery = 0;
  tickRound(round, cross, noHunters(), [emptyInput(), emptyInput()], step, () => 0);
  for (const { x, y } of [...round.hunters, ...round.ghosts, ...round.batteries]) assert.ok(canStand(cross, x, y));
});

test('Ghost sprint accelerates once, respects collisions and cannot fire during recovery', () => {
  const round = createRound(wall, 1, Math.random, { ghostSpeed: 4 }, 'ghosts');
  const [ghost] = round.ghosts;
  Object.assign(ghost, { x: 8.6, y: 4, angle: 0 });
  const input = [{ x: 1, y: 0, action: false, dash: true }];
  tickRound(round, wall, noHunters(), input, step);
  assert.ok(ghost.x > 8.6 + 4 * step * 2);
  assert.ok(ghost.dashTime > 0);
  assert.ok(ghost.dashCooldown > 3);
  input[0].dash = false;
  for (let frame = 0; frame < 20; frame++) tickRound(round, wall, noHunters(), input, step);
  assert.ok(ghost.x <= 9.62);
  assert.equal(ghost.dashTime, 0);
  input[0].dash = true;
  tickRound(round, wall, noHunters(), input, step);
  assert.equal(ghost.dashTime, 0);
  assert.equal(roundView(round, 'host').ghosts.length, 0);
});

test('A ghost slides around an outside wall corner without entering the wall', () => {
  const map = loadMap({ width: 32, height: 20, walls: [{ x: 10, y: 6, w: 1, h: 8 }] });
  const round = createRound(map, 1);
  const [ghost] = round.ghosts;
  Object.assign(ghost, { x: 9.72, y: 5.72 });
  for (let frame = 0; frame < 16; frame++) {
    tickRound(round, map, noHunters(), [{ ...emptyInput(), x: .97, y: .23 }], step);
    assert.ok(canStand(map, ghost.x, ghost.y));
  }
  assert.ok(ghost.x > 10.5 && ghost.y <= 5.61);
});

test('Dash is available only to ghosts and makes them visible while sprinting', () => {
  const inputs = noHunters();
  inputs[0] = { x: 1, y: 0, action: false, dash: true };
  const ghostInputs = [{ ...emptyInput(), dash: true }];

  const round = createRound(open, 1, Math.random, { hunterSpeed: 4 }, 'all');
  const start = round.hunters[0].x;
  assert.equal(round.dashMode, 'ghosts');
  assert.deepEqual(roundView(round, 'host').ghosts, []);
  tickRound(round, open, inputs, ghostInputs, step);
  assert.ok(Math.abs(round.hunters[0].x - (start + 4 * step)) < 1e-8);
  assert.equal(roundView(round, 'host').hunters[0].dashing, undefined);
  assert.ok(roundView(round, 'host').ghosts[0].dashing);
  for (let frame = 0; frame < 20; frame++) tickRound(round, open, noHunters(), idle(), step);
  assert.equal(roundView(round, 'host').ghosts.length, 0);

  const off = createRound(open, 1, Math.random, undefined, 'off');
  tickRound(off, open, inputs, ghostInputs, step);
  assert.equal(off.ghosts[0].dashCooldown, 0);
});

test('Round duration uses a validated lobby value and ends at zero', () => {
  const round = createRound(open, 1, Math.random, undefined, 'ghosts', { roundSeconds: 90 });
  assert.equal(roundView(round, 'host').remaining, 90);
  tickRound(round, open, noHunters(), idle(), step);
  assert.ok(Math.abs(round.remaining - (90 - step)) < 1e-8);
  round.remaining = step;
  tickRound(round, open, noHunters(), idle(), step);
  assert.equal(round.winner, 'hunters');
  assert.equal(createRound(open, 1).remaining, 180);
  assert.equal(createRound(open, 1, Math.random, undefined, 'ghosts', { roundSeconds: -5 }).remaining, 30);
});

test('Warning levels use distinct configured distances and stay on the iPad', () => {
  const round = createRound(open, 1, Math.random, undefined, 'off', { alertNear: 2, alertFar: 6 });
  const hunter = round.hunters[0];
  const [ghost] = round.ghosts;
  Object.assign(hunter, { x: 7, y: 10, angle: 0 });
  for (const [gap, expected] of [[7, 0], [4, 1], [1.8, 2]]) {
    Object.assign(ghost, { x: hunter.x + gap, y: hunter.y });
    tickRound(round, open, noHunters(), idle(), step);
    assert.equal(roundView(round, 'host').hunters[0].warning, expected);
    assert.equal(roundView(round, 'ghost').hunters[0].warning, 0);
  }
  const normalized = createRound(open, 1, Math.random, undefined, 'off', { alertNear: 8, alertFar: 5 });
  assert.equal(normalized.world.alertFar, 8.5);
});

test('Configured light width, reach and drain apply only while the torch is held', () => {
  const round = createRound(open, 1, Math.random, undefined, 'off', { beamRange: 4, beamWidth: 24, beamDrain: 10 });
  const hunter = round.hunters[0];
  const [ghost] = round.ghosts;
  const inputs = noHunters();
  Object.assign(hunter, { x: 6, y: 10, angle: 0 });
  Object.assign(ghost, { x: 9, y: 10 });
  tickRound(round, open, inputs, idle(), step);
  assert.equal(ghost.health, 100);
  assert.equal(hunter.charge, 100);

  inputs[0].action = true;
  Object.assign(ghost, { x: 11, y: 10 });
  tickRound(round, open, inputs, idle(), step);
  assert.equal(ghost.health, 100);
  Object.assign(ghost, { x: 9, y: 11 });
  tickRound(round, open, inputs, idle(), step);
  assert.equal(ghost.health, 100);

  Object.assign(ghost, { x: 9, y: 10 });
  tickRound(round, open, inputs, idle(), step);
  assert.ok(ghost.health < 100);
  assert.ok(Math.abs(hunter.charge - (100 - 30 * step)) < 1e-8);
});

test('The tablet always sees batteries and a lightning flash briefly reveals ghosts without damage', () => {
  const round = createRound(open, 1, () => .5, undefined, 'all',
    { lightningEvery: 15, lightningDuration: .4 });
  const farBattery = { id: 1, x: 15, y: 9 };
  const closeBattery = { id: 2, x: round.hunters[0].x + .5, y: round.hunters[0].y };
  round.batteries = [farBattery, closeBattery];
  assert.equal(roundView(round, 'host').ghosts.length, 0);
  assert.deepEqual(roundView(round, 'host').batteries, [farBattery, closeBattery]);

  round.nextFlash = 0;
  tickRound(round, open, noHunters(), idle(), step, () => .5);
  assert.equal(roundView(round, 'host').flash, 1);
  assert.equal(roundView(round, 'host').ghosts.length, 1);
  assert.equal(roundView(round, 'host').batteries.length, 2);
  assert.equal(round.ghosts[0].health, 100);
  assert.equal(round.ghosts[0].revealed, false);
  assert.equal(round.nextFlash, 15);
  for (let frame = 0; frame < 25; frame++) tickRound(round, open, noHunters(), idle(), step);
  assert.equal(roundView(round, 'host').flash, 0);
  assert.equal(roundView(round, 'host').ghosts.length, 0);
  assert.deepEqual(roundView(round, 'host').batteries, [farBattery, closeBattery]);
  assert.equal(roundView(round, 'ghost').batteries.length, 2);
});

test('The ghost gets a grab cue only in valid reach and cooldown uses room settings', () => {
  const round = createRound(open, 1, Math.random, undefined, 'all', { grabRange: 1.8, grabCooldown: 4 });
  Object.assign(round.hunters[0], { x: 8, y: 10, protection: 0 });
  Object.assign(round.ghosts[0], { x: 9.5, y: 10 });
  assert.equal(roundView(round, 'ghost').ghosts[0].canGrab, true);
  tickRound(round, open, noHunters(), [{ ...emptyInput(), action: true }], step);
  assert.equal(round.hunters[0].down, true);
  assert.equal(round.ghosts[0].cooldown, 4);
  assert.equal(roundView(round, 'ghost').ghosts[0].canGrab, false);
});

test('Illumination disables grabbing even if the other ghost takes down the light source that tick', () => {
  const round = createRound(open, 2);
  Object.assign(round.hunters[0], { x: 8, y: 10, angle: 0, protection: 0 });
  Object.assign(round.hunters[1], { x: 9.9, y: 10.2, protection: 0 });
  Object.assign(round.ghosts[0], { x: 7, y: 10 });
  Object.assign(round.ghosts[1], { x: 9, y: 10 });
  const inputs = noHunters();
  inputs[0].action = true;
  tickRound(round, open, inputs, [{ ...emptyInput(), action: true }, { ...emptyInput(), action: true }], step);

  assert.equal(round.hunters[0].down, true);
  assert.equal(round.hunters[1].down, false);
  const ghost = roundView(round, 'ghost').ghosts[1];
  assert.equal(ghost.lit, true);
  assert.equal(ghost.canGrab, false);
  assert.equal(ghost.maxHealth, 75);
  assert.ok(ghost.health < ghost.maxHealth);
  assert.equal(roundView(round, 'host').ghosts[1].health, undefined);
});


test('The test ghost approaches Green through both warning levels and then stays close', () => {
  const cross = loadMap({ width: 36, height: 24, cornerCutouts: { width: 6, height: 4.5 } });
  const round = createRound(cross, 1, Math.random, undefined, 'ghosts', { lightningEvery: 0 });
  const levels = new Set([0]);
  for (let frame = 0; frame < 360; frame++) {
    tickRound(round, cross, noHunters(), [practiceGhostInput(round)], step);
    levels.add(round.hunters[0].warning);
  }
  assert.deepEqual([...levels], [0, 1, 2]);
  assert.equal(round.hunters[0].warning, 2);
  assert.deepEqual(practiceGhostInput(round), emptyInput());
  assert.equal(round.hunters.some(hunter => hunter.down), false);
  assert.equal(round.winner, null);
});


test('Geistervilla wall pixels block actors and light while doorways and spawns stay open', async () => {
  const map = await loadGameMap();
  const at = (x, y) => ({ x: x / 40, y: y / 40 });
  const standsAt = (x, y) => canStand(map, x / 40, y / 40);
  assert.equal(standsAt(110, 130), false);
  assert.equal(standsAt(60, 400), true);
  assert.equal(standsAt(190, 370), false);
  assert.equal(canSee(map, at(520, 100), at(600, 100)), false);
  assert.equal(canSee(map, at(520, 149), at(600, 149)), true);
  for (let x = 520; x <= 600; x++) assert.ok(standsAt(x, 149));
  assert.equal(standsAt(553, 160), true);

  assert.equal(map.doorways.length, 24);
  for (const { area: [x, y, width, height] } of map.doorways) {
    const horizontal = width > height;
    for (const offset of [-.25, 0, .25]) {
      for (let step = -.2; step <= (horizontal ? height : width) + .2; step += .05) {
        const px = horizontal ? x + width / 2 + offset : x + step;
        const py = horizontal ? y + step : y + height / 2 + offset;
        assert.ok(canStand(map, px, py), `Doorway blocked at ${px}, ${py}`);
      }
    }
  }

  const round = createRound(map, 2, () => .5);
  assert.equal(round.hunters[0].x, 935 / 40);
  for (const actor of [...round.hunters, ...round.ghosts]) assert.ok(canStand(map, actor.x, actor.y));

  const hunter = round.hunters[0];
  Object.assign(hunter, at(520, 100), { angle: 0 });
  Object.assign(round.ghosts[0], at(600, 100));
  const inputs = noHunters();
  inputs[0].action = true;
  tickRound(round, map, inputs, [emptyInput(), emptyInput()], step);
  assert.equal(round.ghosts[0].health, 75);

  Object.assign(hunter, at(520, 149));
  Object.assign(round.ghosts[0], at(600, 154));
  tickRound(round, map, inputs, [emptyInput(), emptyInput()], step);
  assert.ok(round.ghosts[0].health < 75);
});
