import { cornerObstacles, lampOrigin } from './public/arena-shape.js';
import { DASH_MODES, DEFAULT_DASH_MODE, normalizeMovement } from './public/movement.js';
import { normalizeWorldSettings } from './public/world-settings.js';

export const HUNTER_COUNT = 4;
const PLAYER_RADIUS = 0.39;
const MAX_LIGHT = 100;

export function loadMap(data) {
  const { width, height, walls = [], cornerCutouts = null, controlCutouts = cornerCutouts, lampOffset, spawns } = data;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 8 || height < 8 ||
      width > 128 || height > 128 || !Array.isArray(walls)) {
    throw new Error('Die Karte braucht eine Breite und Höhe zwischen 8 und 128 sowie eine Liste von Wänden.');
  }
  for (const cutouts of [cornerCutouts, controlCutouts]) {
    if (cutouts != null && (!Number.isFinite(cutouts.width) || !Number.isFinite(cutouts.height) ||
        cutouts.width <= 0 || cutouts.height <= 0 || cutouts.width * 2 >= width - 2 || cutouts.height * 2 >= height - 2)) {
      throw new Error('Die Eckenausschnitte müssen vier Ecken freilassen und durchgehende Arme behalten.');
    }
  }
  if (lampOffset && ![lampOffset.x, lampOffset.y].every(Number.isFinite)) {
    throw new Error('Die Lampenposition braucht einen Abstand in x- und y-Richtung.');
  }
  for (const wall of walls) {
    if (![wall.x, wall.y, wall.w, wall.h].every(Number.isFinite) || wall.x < 0 ||
        wall.y < 0 || wall.w <= 0 || wall.h <= 0 || wall.x + wall.w > width + 1e-8 || wall.y + wall.h > height + 1e-8) {
      throw new Error('Jede Wand muss als Rechteck vollständig innerhalb der Karte liegen.');
    }
  }
  const map = { width, height, walls, cornerCutouts, controlCutouts, lampOffset, spawns };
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
  function spawn(id, u, v, angle, authored) {
    const preferred = authored && [authored.x, authored.y].every(Number.isFinite);
    const target = preferred ? { x: authored.x, y: authored.y } : { x: map.width * u, y: map.height * v };
    const available = point => occupied.every(other => distance(other, point) >= 0.85);
    const position = preferred && available(target) && canStand(map, target.x, target.y) ? target
      : map.walkable.reduce((best, point) => {
        if (!available(point)) return best;
        return !best || distance(point, target) < distance(best, target) ? point : best;
      }, null);
    if (!position) throw new Error('Auf der Karte fehlen freie Startplätze.');
    occupied.push(position);
    return { id, ...position, angle: Number.isFinite(authored?.angle) ? authored.angle : angle };
  }

  return {
    map,
    world,
    flashRemaining: 0,
    nextFlash: nextFlash(world, random),
    remaining: world.roundSeconds,
    movement: normalizeMovement(movement),
    dashMode: DASH_MODES.includes(dashMode) ? dashMode : DEFAULT_DASH_MODE,
    nextBattery: between(7, 11, random),
    nextBatteryId: 1,
    batteries: [],
    winner: null,
    hunters: [
      spawn(0, 0.17, 0.21, 0.6, map.spawns?.hunters?.[0]),
      spawn(1, 0.83, 0.21, 2.5, map.spawns?.hunters?.[1]),
      spawn(2, 0.17, 0.79, -0.6, map.spawns?.hunters?.[2]),
      spawn(3, 0.83, 0.79, -2.5, map.spawns?.hunters?.[3]),
    ].map(hunter => ({
      ...hunter, charge: MAX_LIGHT, lit: false, down: false, rescue: 0, protection: 1, warning: 0, warningInterval: 0,
    })),
    ghosts: [[0.43, 0.50], [0.57, 0.50]].slice(0, ghostCount).map(([x, y], id) => ({
      ...spawn(id, x, y, 0, map.spawns?.ghosts?.[id]), dashAngle: 0, dashCooldown: 0, dashTime: 0, health: ghostCount === 1 ? 100 : 75, exposure: 0, cooldown: 0, revealed: false,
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

function moveGhost(actor, input, speed, turnSpeed, dt, map, dashEnabled, world) {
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
  const origin = lampOrigin(map, hunter);
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const span = Math.hypot(dx, dy);
  return span <= range &&
    (span < 0.2 || (Math.cos(hunter.angle) * dx + Math.sin(hunter.angle) * dy) / span >= Math.cos(world.beamWidth * Math.PI / 360)) &&
    canSee(map, hunter, origin) && canSee(map, origin, target);
}

function grabTarget(map, world, hunters, ghost) {
  return hunters.reduce((closest, hunter) => {
    if (hunter.down || hunter.protection > 0 || distance(ghost, hunter) > world.grabRange ||
        !canSee(map, ghost, hunter)) return closest;
    return !closest || distance(ghost, hunter) < distance(ghost, closest) ? hunter : closest;
  }, null);
}

export function practiceGhostInput(round) {
  const ghost = round.ghosts[0];
  const target = round.hunters[0];
  const dx = target.x - ghost.x;
  const dy = target.y - ghost.y;
  const distanceToGreen = Math.hypot(dx, dy);
  const stopDistance = round.world.alertNear * 0.6;
  if (distanceToGreen <= stopDistance) return emptyInput();

  const speed = 0.64;
  return { ...emptyInput(), x: dx / distanceToGreen * speed, y: dy / distanceToGreen * speed };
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
      move(hunter, input, speed, movement.hunterTurn, dt, map);
    }
    if (hunter.lit) hunter.charge = Math.max(0, hunter.charge - world.beamDrain * dt);
  }

  for (const ghost of round.ghosts) {
    if (ghost.health <= 0) continue;
    const input = ghostInputs[ghost.id];
    const speed = ghost.revealed ? movement.ghostLitSpeed : movement.ghostSpeed;
    moveGhost(ghost, input, speed, movement.ghostTurn, dt, map, round.dashMode !== 'off', world);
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
      ghost.cooldown = world.grabCooldown;
      ghost.exposure = 0.55;
      ghost.revealed = true;
    }
  }

  for (const hunter of round.hunters) {
    if (hunter.down) {
      const helping = round.hunters.some(other => other !== hunter && inBeam(map, world, other, hunter, Math.min(3.6, world.beamRange)));
      hunter.rescue = helping ? hunter.rescue + dt : Math.max(0, hunter.rescue - dt);
      if (hunter.rescue >= world.reviveSeconds) {
        hunter.down = false;
        hunter.protection = 1.4;
        hunter.rescue = 0;
        hunter.charge = Math.max(hunter.charge, 20);
      }
    }
    let nearest = Infinity;
    if (!hunter.down) {
      for (const ghost of round.ghosts) {
        if (ghost.health <= 0) continue;
        nearest = Math.min(nearest, distance(hunter, ghost));
      }
    }
    hunter.warning = nearest <= world.alertNear ? 2 : (nearest <= world.alertFar ? 1 : 0);
    if (hunter.warning) {
      const interval = hunter.warning === 2 ? 350 + 250 * nearest / world.alertNear
        : 600 + 800 * (nearest - world.alertNear) / (world.alertFar - world.alertNear);
      hunter.warningInterval = Math.round(interval / 25) * 25;
    } else {
      hunter.warningInterval = 0;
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
    hunters: round.hunters.map(({ id, x, y, angle, charge, lit, down, rescue, warning, warningInterval }) => ({
      id, x, y, angle, charge, lit, down, rescueProgress: rescue / world.reviveSeconds,
      near: isHost && warning > 0, warning: isHost ? warning : 0,
      warningInterval: isHost ? warningInterval : 0,
    })),
    ghosts: round.ghosts.filter(ghost => !isHost || ghost.health === 0 || flash > 0 || ghost.revealed || ghost.dashTime > 0)
      .map(ghost => {
        const { id, x, y, angle, health, revealed, cooldown, dashTime, dashAngle, dashCooldown } = ghost;
        if (health === 0) return { id, x, y, angle, down: true };
        return {
          id, x, y, angle, revealed, dashing: dashTime > 0, dashAngle,
          ...(!isHost && { health, cooldown, dashCooldown,
            canGrab: !revealed && cooldown === 0 && dashTime === 0 && Boolean(grabTarget(map, world, round.hunters, ghost)),
          }),
        };
      }),
    batteries: round.batteries,
  };
}
