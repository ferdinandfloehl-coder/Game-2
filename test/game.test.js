import test from 'node:test';
import assert from 'node:assert/strict';
import { canStand, canSee, createRound, emptyInput, loadMap, roundView, tickRound } from '../game.js';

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
