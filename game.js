import { cornerObstacles } from './public/arena-shape.js';
import { DASH_MODES, DEFAULT_DASH_MODE, normalizeMovement } from './public/movement.js';
import { normalizeWorldSettings } from './public/world-settings.js';

export const HUNTER_COUNT = 4;
export const ROUND_SECONDS = 180;
const PLAYER_RADIUS = 0.39;
const MAX_LIGHT = 100;

export function loadMap(data) {
  const { width, height, walls = [], cornerCutouts = null } = data;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 8 || height < 8 ||
      width > 128 || height > 128 || !Array.isArray(walls)) {
    throw new Error('Die Karte braucht eine Breite und Höhe zwischen 8 und 128 sowie eine Liste von Wänden.');
  }
  if (cornerCutouts != null && (!Number.isFinite(cornerCutouts.width) || !Number.isFinite(cornerCutouts.height) ||
      cornerCutouts.width <= 0 || cornerCutouts.height <= 0 ||
      cornerCutouts.width * 2 >= width - 2 || cornerCutouts.height * 2 >= height - 2)) {
    throw new Error('Die Eckenausschnitte müssen vier Ecken freilassen und durchgehende Arme behalten.');
  }
  for (const wall of walls) {
    if (![wall.x, wall.y, wall.w, wall.h].every(Number.isFinite) || wall.x < 0 ||
        wall.y < 0 || wall.w <= 0 || wall.h <= 0 || wall.x + wall.w > width || wall.y + wall.h > height) {
      throw new Error('Jede Wand muss als Rechteck vollständig innerhalb der Karte liegen.');
    }
  }
  const map = { width, height, walls, cornerCutouts };
  map.collision = [...walls, ...cornerObstacles(map)];
  const walkable = [];
  for (let y = 0.75; y < height; y += 0.75) {
    for (let x = 0.75; x < width; x += 0.75) {
      if (canStand(map, x, y)) walkable.push({ x, y });
    }
  }
  if (walkable.length < 6) throw new Error('Die Karte braucht Platz für vier Jäger und zwei Geister.');
  return { ...map, walkable };
}

export function canStand(map, x, y) {
  if (x < PLAYER_RADIUS || y < PLAYER_RADIUS || x > map.width - PLAYER_RADIUS || y > map.height - PLAYER_RADIUS) {
    return false;
  }
  return !map.collision.some(wall => {
    const nearX = Math.max(wall.x, Math.min(x, wall.x + wall.w));
    const nearY = Math.max(wall.y, Math.min(y, wall.y + wall.h));
    return Math.hypot(x - nearX, y - nearY) < PLAYER_RADIUS;
  });
}

export function canSee(map, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return !map.collision.some(wall => {
    let entry = 0;
    let exit = 1;
    for (const [origin, delta, min, max] of [
      [from.x, dx, wall.x, wall.x + wall.w],
      [from.y, dy, wall.y, wall.y + wall.h],
    ]) {
      if (delta === 0) {
        if (origin < min || origin > max) return false;
        continue;
      }
      const first = (min - origin) / delta;
      const second = (max - origin) / delta;
      entry = Math.max(entry, Math.min(first, second));
      exit = Math.min(exit, Math.max(first, second));
      if (entry > exit) return false;
    }
    return true;
  });
}

export const emptyInput = () => ({ x: 0, y: 0, action: false, dash: false });

export function sanitizeInput(input) {
  const x = Number.isFinite(input?.x) ? input.x : 0;
  const y = Number.isFinite(input?.y) ? input.y : 0;
  const length = Math.max(1, Math.hypot(x, y));
  return { x: x / length, y: y / length, action: input?.action === true };
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const between = (min, max, random) => min + random() * (max - min);

function nextFlash(world, random) {
  return world.lightningEvery ? world.lightningEvery * between(0.65, 1.35, random) : Infinity;
}

export function createRound(map, ghostCount, random = Math.random, movement, dashMode = DEFAULT_DASH_MODE, worldSettings) {
  const world = normalizeWorldSettings(worldSettings);
  const occupied = [];
  function spawn(id, u, v, angle) {
    const target = { x: map.width * u, y: map.height * v };
    const position = map.walkable.reduce((best, point) => {
      if (occupied.some(other => distance(other, point) < 0.85)) return best;
      return !best || distance(point, target) < distance(best, target) ? point : best;
    }, null);
    if (!position) throw new Error('Auf der Karte fehlen freie Startplätze.');
    occupied.push(position);
    return { id, ...position, angle, dashAngle: angle, dashCooldown: 0, dashTime: 0 };
  }

  return {
    map,
    world,
    flashRemaining: 0,
    nextFlash: nextFlash(world, random),
    remaining: ROUND_SECONDS,
    movement: normalizeMovement(movement),
    dashMode: DASH_MODES.includes(dashMode) ? dashMode : DEFAULT_DASH_MODE,
    nextBattery: between(7, 11, random),
    nextBatteryId: 1,
    batteries: [],
    winner: null,
    hunters: [
      spawn(0, 0.17, 0.21, 0.6),
      spawn(1, 0.83, 0.21, 2.5),
      spawn(2, 0.17, 0.79, -0.6),
      spawn(3, 0.83, 0.79, -2.5),
    ].map(hunter => ({
      ...hunter, charge: MAX_LIGHT, lit: false, down: false, rescue: 0, protection: 1, warning: 0,
    })),
    ghosts: [[0.43, 0.50], [0.57, 0.50]].slice(0, ghostCount).map(([x, y], id) => ({
      ...spawn(id, x, y, 0), health: ghostCount === 1 ? 100 : 75, exposure: 0, cooldown: 0, revealed: false,
    })),
  };
}

function move(actor, input, speed, turnSpeed, dt, map) {
  if (Math.hypot(input.x, input.y) < 0.12) return;
  const heading = Math.atan2(input.y, input.x);
  const delta = heading - actor.angle;
  const shortestTurn = Math.atan2(Math.sin(delta), Math.cos(delta));
  const turnLimit = turnSpeed * Math.PI / 180 * dt;
  const angle = actor.angle + Math.max(-turnLimit, Math.min(turnLimit, shortestTurn));
  actor.angle = Math.atan2(Math.sin(angle), Math.cos(angle));
  const x = actor.x + input.x * speed * dt;
  const y = actor.y + input.y * speed * dt;
  if (canStand(map, x, actor.y)) actor.x = x;
  if (canStand(map, actor.x, y)) actor.y = y;
}

function advanceActor(actor, input, speed, turnSpeed, dt, map, dashEnabled, world) {
  actor.dashCooldown = Math.max(0, actor.dashCooldown - dt);
  if (dashEnabled && input.dash && actor.dashCooldown === 0) {
    actor.dashAngle = Math.hypot(input.x, input.y) >= 0.12 ? Math.atan2(input.y, input.x) : actor.angle;
    actor.dashTime = world.sprintDuration;
    actor.dashCooldown = world.sprintCooldown;
  }

  const burst = Math.min(dt, actor.dashTime);
  if (burst) {
    move(actor, { x: Math.cos(actor.dashAngle), y: Math.sin(actor.dashAngle) },
      speed * world.sprintBoost, turnSpeed, burst, map);
    actor.dashTime -= burst;
  }
  if (dt > burst) move(actor, input, speed, turnSpeed, dt - burst, map);
}

function inBeam(map, world, hunter, target, range = world.beamRange) {
  if (!hunter.lit) return false;
  const dx = target.x - hunter.x;
  const dy = target.y - hunter.y;
  const span = Math.hypot(dx, dy);
  return span <= range &&
    (span < 0.2 || (Math.cos(hunter.angle) * dx + Math.sin(hunter.angle) * dy) / span >= Math.cos(world.beamWidth * Math.PI / 360)) &&
    canSee(map, hunter, target);
}

function visibleToHunters(round, target) {
  const { map, world, hunters } = round;
  return hunters.some(hunter => !hunter.down &&
    ((distance(hunter, target) <= world.viewRange && canSee(map, hunter, target)) || inBeam(map, world, hunter, target)));
}

function grabTarget(map, world, hunters, ghost) {
  return hunters.reduce((closest, hunter) => {
    if (hunter.down || hunter.protection > 0 || distance(ghost, hunter) > world.grabRange ||
        !canSee(map, ghost, hunter)) return closest;
    return !closest || distance(ghost, hunter) < distance(ghost, closest) ? hunter : closest;
  }, null);
}

export function tickRound(round, map, hunterInputs, ghostInputs, dt, random = Math.random) {
  if (round.winner) return;
  const { movement, world } = round;
  round.flashRemaining = Math.max(0, round.flashRemaining - dt);
  round.nextFlash -= dt;
  if (round.nextFlash <= 0) {
    round.flashRemaining = world.lightningDuration;
    round.nextFlash = nextFlash(world, random);
  }
  round.remaining = Math.max(0, round.remaining - dt);
  for (const hunter of round.hunters) {
    const input = hunterInputs[hunter.id];
    hunter.protection = Math.max(0, hunter.protection - dt);
    hunter.lit = !hunter.down && input.action && hunter.charge > 0;
    if (!hunter.down) {
      const speed = hunter.lit ? movement.hunterLightSpeed : movement.hunterSpeed;
      advanceActor(hunter, input, speed, movement.hunterTurn, dt, map, round.dashMode === 'all', world);
    } else {
      hunter.dashTime = 0;
      hunter.dashCooldown = Math.max(0, hunter.dashCooldown - dt);
    }
    if (hunter.lit) hunter.charge = Math.max(0, hunter.charge - world.beamDrain * dt);
  }

  for (const ghost of round.ghosts) {
    if (ghost.health <= 0) continue;
    const input = ghostInputs[ghost.id];
    const speed = ghost.revealed ? movement.ghostLitSpeed : movement.ghostSpeed;
    advanceActor(ghost, input, speed, movement.ghostTurn, dt, map, round.dashMode !== 'off', world);
    ghost.cooldown = Math.max(0, ghost.cooldown - dt);
    const beams = round.hunters.filter(hunter => inBeam(map, world, hunter, ghost)).length;
    ghost.exposure = beams ? 0.2 : Math.max(0, ghost.exposure - dt);
    ghost.revealed = ghost.exposure > 0;
    ghost.health = Math.max(0, ghost.health - 33 * beams * dt);
    if (ghost.health <= 0 || ghost.revealed || ghost.dashTime > 0 || !input.action || ghost.cooldown > 0) continue;

    const target = grabTarget(map, world, round.hunters, ghost);
    if (target) {
      target.down = true;
      target.lit = false;
      target.dashTime = 0;
      ghost.cooldown = world.grabCooldown;
      ghost.exposure = 0.55;
      ghost.revealed = true;
    }
  }

  for (const hunter of round.hunters) {
    if (hunter.down) {
      const helping = round.hunters.some(other => other !== hunter && inBeam(map, world, other, hunter, Math.min(3.6, world.beamRange)));
      hunter.rescue = helping ? hunter.rescue + dt : Math.max(0, hunter.rescue - dt);
      if (hunter.rescue >= 1.1) {
        hunter.down = false;
        hunter.protection = 1.4;
        hunter.rescue = 0;
        hunter.charge = Math.max(hunter.charge, 20);
      }
    }
    hunter.warning = 0;
    if (!hunter.down) {
      for (const ghost of round.ghosts) {
        if (ghost.health <= 0) continue;
        const span = distance(hunter, ghost);
        const level = span <= world.alertNear ? 2 : (span <= world.alertFar ? 1 : 0);
        hunter.warning = Math.max(hunter.warning, level);
      }
    }
  }

  round.batteries = round.batteries.filter(battery => {
    const collector = round.hunters.find(hunter => !hunter.down && hunter.charge <= 95 &&
      distance(hunter, battery) < 0.8 && canSee(map, hunter, battery));
    if (collector) collector.charge = Math.min(MAX_LIGHT, collector.charge + 45);
    return !collector;
  });
  round.nextBattery -= dt;
  if (round.nextBattery <= 0 && round.batteries.length < 4) {
    const spots = map.walkable.filter(point => [...round.hunters, ...round.batteries].every(other => distance(point, other) > 2.2));
    if (spots.length) {
      const spot = spots[Math.floor(random() * spots.length)];
      round.batteries.push({ ...spot, id: round.nextBatteryId++ });
    }
    round.nextBattery = between(10, 18, random);
  }

  if (round.ghosts.every(ghost => ghost.health <= 0)) round.winner = 'hunters';
  else if (round.hunters.every(hunter => hunter.down)) round.winner = 'ghosts';
  else if (round.remaining === 0) round.winner = 'hunters';
}

export function roundView(round, role) {
  const { world, map } = round;
  const isHost = role === 'host';
  const flash = round.winner ? 0 : round.flashRemaining / world.lightningDuration;
  return {
    remaining: round.remaining,
    winner: round.winner,
    flash,
    hunters: round.hunters.map(({ id, x, y, angle, charge, lit, down, rescue, warning, dashTime, dashAngle, dashCooldown }) =>
      ({ id, x, y, angle, charge, lit, down, rescue, near: isHost && warning > 0,
        warning: isHost ? warning : 0, dashing: dashTime > 0, dashAngle, ...(isHost && { dashCooldown }) })),
    ghosts: round.ghosts.filter(ghost => ghost.health > 0 &&
      (!isHost || flash > 0 || ghost.revealed || (ghost.dashTime > 0 && visibleToHunters(round, ghost))))
      .map(ghost => {
        const { id, x, y, angle, health, revealed, cooldown, dashTime, dashAngle, dashCooldown } = ghost;
        return {
          id, x, y, angle, revealed, dashing: dashTime > 0, dashAngle,
          ...(!isHost && { health, cooldown, dashCooldown,
            canGrab: !revealed && cooldown === 0 && dashTime === 0 && Boolean(grabTarget(map, world, round.hunters, ghost)),
          }),
        };
      }),
    batteries: isHost && !flash ? round.batteries.filter(battery => visibleToHunters(round, battery)) : round.batteries,
  };
}
