import { arenaArms, cornerObstacles, firstWallHit, lampOrigin, wallsInArea } from './arena-shape.js';
import { assets } from './assets/config.js';
import { GHOST_COLORS, HUNTER_COLORS } from './controls.js';
import { createSnapshotPlayback } from './snapshot-playback.js';

function images(sources) {
  return sources.map(url => {
    if (!url) return null;
    const image = new Image();
    image.src = url;
    return image;
  });
}

const portraits = { hunter: images(assets.hunters), ghost: images(assets.ghosts) };
const [mapArt, lightCone] = images([assets.mapArt, assets.lightCone]);
const actorImages = [...new Set([...portraits.hunter, ...portraits.ghost, lightCone].filter(Boolean))];

function visibleSector(obstacles, x, y, angle, spread, radius) {
  const shape = new Path2D();
  shape.moveTo(x, y);
  const nearby = wallsInArea(obstacles, x - radius, y - radius, x + radius, y + radius);
  const rays = 72;
  for (let ray = 0; ray <= rays; ray++) {
    const heading = angle - spread / 2 + (ray / rays) * spread;
    const dx = Math.cos(heading);
    const dy = Math.sin(heading);
    const extent = Math.min(radius, firstWallHit(nearby, x, y, dx, dy, radius));
    shape.lineTo(x + dx * extent, y + dy * extent);
  }
  shape.closePath();
  return shape;
}

function drawLight(ctx, origin, angle, color, shape, radius, spread) {
  const { x, y } = origin;
  if (lightCone?.complete && lightCone.naturalWidth) {
    const height = radius * Math.tan(spread / 2) / Math.tan(0.5);
    ctx.save();
    ctx.clip(shape);
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = .72;
    ctx.drawImage(lightCone, 0, -height / 2, radius, height);
    ctx.restore();
    return;
  }
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color + 'b8');
  gradient.addColorStop(.38, color + '59');
  gradient.addColorStop(1, color + '1a');
  ctx.fillStyle = gradient;
  ctx.fill(shape);
  ctx.strokeStyle = color + '43';
  ctx.lineWidth = .045;
  ctx.stroke(shape);
}

function drawWarningRings(ctx, ghost, world) {
  if (!ghost) return;
  ctx.save();
  ctx.strokeStyle = '#d9c7ffbf';
  ctx.lineWidth = .075;
  ctx.setLineDash([.22, .17]);
  ctx.beginPath();
  ctx.arc(ghost.x, ghost.y, world.alertFar, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ffd483';
  ctx.beginPath();
  ctx.arc(ghost.x, ghost.y, world.alertNear, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawDash(ctx, actor, color) {
  if (!actor.dashing) return;
  ctx.save();
  ctx.translate(actor.x, actor.y);
  ctx.rotate(actor.dashAngle);
  const trail = ctx.createLinearGradient(-1.6, 0, 0, 0);
  trail.addColorStop(0, color + '00');
  trail.addColorStop(.8, color + 'aa');
  trail.addColorStop(1, color);
  ctx.strokeStyle = trail;
  ctx.lineWidth = .09;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1.6, -.19);
  ctx.lineTo(-.1, -.19);
  ctx.moveTo(-1.6, .19);
  ctx.lineTo(-.1, .19);
  ctx.stroke();
  ctx.restore();
}

const fallenLegs = new Path2D('M 13 16 L 8 13 L 4 8 M 12 18 L 8 21 L 7 28');
const fallenArms = new Path2D('M 15 13 L 17 7 L 21 5 M 16 19 L 19 24 L 24 24');
const fallenSpirit = new Path2D(
  'M 28 17 C 28 11 22 8 17 10 C 12 11 10 16 4 16 C 5 19 8 20 11 20 C 9 22 7 22 5 22 ' +
  'C 10 25 14 23 17 23 C 24 25 28 22 28 17 Z',
);
const closedEyes = new Path2D('M 19 16 Q 21 18 23 16 M 23 20 Q 25 21 26 19');

function drawFallenActor(ctx, kind, color, size) {
  ctx.scale(size / 32, size / 32);
  ctx.translate(-16, -16);
  ctx.fillStyle = '#10172273';
  ctx.beginPath();
  ctx.ellipse(16, 20, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#283137';
  if (kind === 'ghost') {
    ctx.fillStyle = '#c9d8db';
    ctx.lineWidth = 2;
    ctx.fill(fallenSpirit);
    ctx.stroke(fallenSpirit);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.1;
    ctx.stroke(fallenSpirit);
    ctx.strokeStyle = '#414959';
    ctx.lineWidth = 1.45;
    ctx.stroke(closedEyes);
    return;
  }

  ctx.lineWidth = 5.2;
  ctx.stroke(fallenLegs);
  ctx.stroke(fallenArms);
  ctx.strokeStyle = '#59606b';
  ctx.lineWidth = 2.8;
  ctx.stroke(fallenLegs);
  ctx.strokeStyle = color;
  ctx.stroke(fallenArms);

  ctx.fillStyle = color;
  ctx.strokeStyle = '#333b36';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(14.5, 16, 6, 4.5, -.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(22, 15, 5, 4.8, .12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#25303a';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(25, 27);
  ctx.lineTo(29, 24);
  ctx.stroke();
}

function drawActor(ctx, actor, kind, color, current) {
  const { x, y, angle, down } = actor;
  const image = portraits[kind][actor.id];
  drawDash(ctx, actor, color);
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = down ? .88 : 1;

  if (actor.warning > 0) {
    ctx.strokeStyle = actor.warning === 2 ? color : color + '88';
    ctx.lineWidth = actor.warning === 2 ? .11 : .065;
    ctx.beginPath();
    ctx.arc(0, 0, actor.warning === 2 ? .77 : .62, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (down && actor.rescueProgress > 0) {
    ctx.strokeStyle = '#dbf0ee';
    ctx.lineWidth = .10;
    ctx.beginPath();
    ctx.arc(0, 0, .66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * actor.rescueProgress);
    ctx.stroke();
  }

  if (current && !down) {
    ctx.strokeStyle = '#f2edfc';
    ctx.lineWidth = .07;
    ctx.beginPath();
    ctx.arc(0, 0, .63, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.rotate(angle);
  const spriteSize = assets.spriteSize ?? 1.1;
  if (down) {
    drawFallenActor(ctx, kind, color, spriteSize);
  } else if (image?.complete && image.naturalWidth) {
    ctx.drawImage(image, -spriteSize / 2, -spriteSize / 2, spriteSize, spriteSize);
  } else {
    ctx.fillStyle = color;
    ctx.strokeStyle = '#11131a';
    ctx.lineWidth = .08;
    if (kind === 'ghost') {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.roundRect(-.38, -.38, .76, .76, .11);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, .42, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    if (kind === 'hunter') {
      ctx.fillStyle = '#f7f5ea';
      ctx.fillRect(.31, -.12, .23, .24);
      ctx.strokeRect(.31, -.12, .23, .24);
    }
  }
  ctx.restore();

  ctx.save();
  ctx.font = '800 .34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#14141a';
  if (!down && !image?.naturalWidth) {
    ctx.fillText(actor.id + 1, x, y);
  } else {
    ctx.fillStyle = color;
    ctx.strokeStyle = '#131621';
    ctx.lineWidth = .065;
    ctx.strokeText(down ? '×' : actor.id + 1, x, y + spriteSize * .53);
    ctx.fillText(down ? '×' : actor.id + 1, x, y + spriteSize * .53);
  }
  ctx.restore();
}

function drawBattery(ctx, battery) {
  const { x, y } = battery;
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = '#ffd489';
  ctx.shadowBlur = 7;
  ctx.fillStyle = '#f7ce82';
  ctx.beginPath();
  ctx.roundRect(-.25, -.36, .5, .72, .07);
  ctx.fill();
  ctx.fillRect(-.10, -.45, .2, .11);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#29201c';
  ctx.fillRect(-.14, -.04, .28, .08);
  ctx.fillRect(-.04, -.14, .08, .28);
  ctx.restore();
}

function interpolate(older, newer, t) {
  if (!older || t === 1 || older.down !== newer.down || older.revealed !== newer.revealed ||
      (older.x === newer.x && older.y === newer.y && older.angle === newer.angle)) return newer;
  const angle = newer.angle - older.angle;
  return {
    ...newer,
    x: older.x + (newer.x - older.x) * t,
    y: older.y + (newer.y - older.y) * t,
    angle: older.angle + Math.atan2(Math.sin(angle), Math.cos(angle)) * t,
  };
}

function outlineFor({ width, height, cornerCutouts }) {
  const shape = new Path2D();
  if (!cornerCutouts) {
    shape.rect(0, 0, width, height);
    return shape;
  }
  const { width: x, height: y } = cornerCutouts;
  const points = [
    [x, 0], [width - x, 0], [width - x, y], [width, y],
    [width, height - y], [width - x, height - y], [width - x, height], [x, height],
    [x, height - y], [0, height - y], [0, y], [x, y],
  ];
  shape.moveTo(...points[0]);
  for (const point of points.slice(1)) shape.lineTo(...point);
  shape.closePath();
  return shape;
}

function drawScenery(ctx, map, shape) {
  const { width, height, walls } = map;
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.clip(shape);
  if (mapArt?.complete && mapArt.naturalWidth) {
    ctx.drawImage(mapArt, 0, 0, width, height);
    for (const { source, area } of map.doorways ?? []) {
      ctx.drawImage(mapArt, ...source, ...area);
    }
    ctx.restore();
    return;
  }
  const floor = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2,
    height / 2, Math.hypot(width, height) / 2);
  floor.addColorStop(0, '#222938');
  floor.addColorStop(0.7, '#171e2b');
  floor.addColorStop(1, '#101622');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, width, height);
  ctx.lineWidth = .027;
  ctx.strokeStyle = '#7896ba16';
  ctx.beginPath();
  for (let x = 2; x < width; x += 2) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = 2; y < height; y += 2) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
  ctx.fillStyle = '#4e6382';
  for (let x = .5; x < width; x++) {
    for (let y = .5; y < height; y++) ctx.fillRect(x, y, .065, .065);
  }
  for (const wall of walls) {
    ctx.fillStyle = '#303d52';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.strokeStyle = '#758aa7';
    ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);
  }
  ctx.strokeStyle = '#697f9f';
  ctx.lineWidth = .16;
  ctx.stroke(shape);
  ctx.restore();
}

function fitMap(map, area, cards, margin = 9) {
  const arms = arenaArms({ ...map, cornerCutouts: map.controlCutouts ?? map.cornerCutouts });
  const maximum = Math.min((area.width - 2 * margin) / map.width, (area.height - 2 * margin) / map.height);
  if (maximum <= 0 || !cards.length) return maximum;

  function fits(scale) {
    const left = area.left + (area.width - map.width * scale) / 2;
    const top = area.top + (area.height - map.height * scale) / 2;
    return arms.every(arm => cards.every(card =>
      card.right + margin <= left + arm.x * scale ||
      card.left - margin >= left + (arm.x + arm.w) * scale ||
      card.bottom + margin <= top + arm.y * scale ||
      card.top - margin >= top + (arm.y + arm.h) * scale));
  }

  if (fits(maximum)) return maximum;
  let lower = 0;
  let upper = maximum;
  for (let attempt = 0; attempt < 14; attempt++) {
    const middle = (lower + upper) / 2;
    if (fits(middle)) lower = middle;
    else upper = middle;
  }
  return lower;
}

export function createBoard(canvas, map, role, localId, { controlContainer, onFrame, world }) {
  const board = canvas.parentElement;
  const floorCanvas = board.querySelector('#floor');
  const ctx = canvas.getContext('2d');
  const floorContext = floorCanvas.getContext('2d');
  const shape = outlineFor(map);
  const obstacles = [...map.walls, ...cornerObstacles(map)];
  const beamCache = [];
  const reducedFlash = matchMedia('(prefers-reduced-motion: reduce)');
  const beamAngle = world.beamWidth * Math.PI / 180;
  const playback = createSnapshotPlayback();
  const floorScale = Math.min(1.5, window.devicePixelRatio || 1);
  let actorScale = Math.min(1.25, floorScale);
  let frame = 0;
  let field = null;
  let rendered;
  let lastFrameTime;
  let paintedLastFrame = false;
  let slowFrames = [];
  function refreshActors() { rendered = undefined; }
  for (const image of actorImages) image.addEventListener('load', refreshActors);
  const scenery = document.createElement('canvas');
  const cellScale = Math.min(42, 2200 / Math.max(map.width, map.height));
  scenery.width = Math.round(map.width * cellScale);
  scenery.height = Math.round(map.height * cellScale);
  const background = scenery.getContext('2d');
  background.scale(scenery.width / map.width, scenery.height / map.height);

  function paintFloor() {
    floorContext.clearRect(0, 0, floorCanvas.width, floorCanvas.height);
    floorContext.drawImage(scenery, 0, 0, floorCanvas.width, floorCanvas.height);
  }

  function refreshArt() {
    drawScenery(background, map, shape);
    if (field) paintFloor();
  }
  refreshArt();
  if (mapArt && !mapArt.complete) mapArt.addEventListener('load', refreshArt);

  const arena = board.parentElement;

  function sizeCornerControls(area, controls) {
    const cutouts = map.controlCutouts ?? map.cornerCutouts;
    if (!cutouts || controls.length !== 4) return;
    const scale = fitMap(map, area, []);
    const left = area.left + (area.width - map.width * scale) / 2;
    const top = area.top + (area.height - map.height * scale) / 2;
    const innerLeft = left + cutouts.width * scale;
    const innerTop = top + cutouts.height * scale;
    const innerRight = left + (map.width - cutouts.width) * scale;
    const innerBottom = top + (map.height - cutouts.height) * scale;
    const boxes = controls.map(control => control.getBoundingClientRect());
    const gap = 11;
    const width = Math.floor(Math.min(innerLeft - boxes[0].left, boxes[1].right - innerRight,
      innerLeft - boxes[2].left, boxes[3].right - innerRight) - gap);
    const height = Math.floor(Math.min(innerTop - boxes[0].top, innerTop - boxes[1].top,
      boxes[2].bottom - innerBottom, boxes[3].bottom - innerBottom) - gap);
    const roomy = width >= 112 && height >= 56;
    arena.style.setProperty('--corner-width', roomy ? width + 'px' : '');
    arena.style.setProperty('--corner-height', roomy ? height + 'px' : '');
    arena.classList.toggle('filled-corners', roomy);
  }

  function resizeActorCanvas() {
    field.canvasWidth = canvas.width = Math.round(field.width * actorScale);
    field.canvasHeight = canvas.height = Math.round(field.height * actorScale);
    rendered = undefined;
  }

  function resize() {
    const bounds = board.getBoundingClientRect();
    const area = {
      left: bounds.left + board.clientLeft, top: bounds.top + board.clientTop,
      width: board.clientWidth, height: board.clientHeight,
    };
    const controls = role === 'host' && controlContainer ? Array.from(controlContainer.children) : [];
    sizeCornerControls(area, controls);
    const roomForControls = controls.map(control => control.getBoundingClientRect());
    const cssScale = fitMap(map, area, roomForControls, role === 'ghost' ? 2 : undefined);
    if (cssScale <= 0) return;

    const width = Math.round(map.width * cssScale);
    const height = Math.round(map.height * cssScale);
    if (field?.width === width && field?.height === height) return;
    board.style.setProperty('--field-width', width + 'px');
    board.style.setProperty('--field-height', height + 'px');
    field = { width, height };
    resizeActorCanvas();
    floorCanvas.width = Math.round(width * floorScale);
    floorCanvas.height = Math.round(height * floorScale);
    paintFloor();
  }

  function monitorFrameRate(now) {
    const gap = now - (lastFrameTime ?? now);
    lastFrameTime = now;
    if (!field || actorScale <= 1 || !paintedLastFrame || gap < 27 || gap > 250 || document.hidden) return;
    slowFrames = slowFrames.filter(time => now - time < 1000);
    slowFrames.push(now);
    if (slowFrames.length < 8) return;
    actorScale = 1;
    slowFrames = [];
    resizeActorCanvas();
  }

  function sameActors(previous, next) {
    return previous.length === next.length && previous.every((actor, index) => {
      const current = next[index];
      return actor.id === current.id && actor.x === current.x && actor.y === current.y &&
        actor.angle === current.angle && actor.lit === current.lit &&
        actor.down === current.down && actor.rescueProgress === current.rescueProgress && actor.warning === current.warning &&
        actor.dashing === current.dashing && (!actor.dashing || actor.dashAngle === current.dashAngle);
    });
  }

  function beamFor(hunter) {
    const cached = beamCache[hunter.id];
    if (cached?.x === hunter.x && cached.y === hunter.y && cached.angle === hunter.angle) return cached;

    const origin = lampOrigin(map, hunter);
    const dx = origin.x - hunter.x;
    const dy = origin.y - hunter.y;
    const blocked = (dx || dy) && firstWallHit(obstacles, hunter.x, hunter.y, dx, dy, 1) !== Infinity;
    const shape = blocked ? null : visibleSector(obstacles, origin.x, origin.y, hunter.angle, beamAngle, world.beamRange);
    const beam = { x: hunter.x, y: hunter.y, angle: hunter.angle, origin, shape };
    beamCache[hunter.id] = beam;
    return beam;
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    onFrame?.(now);
    monitorFrameRate(now);
    paintedLastFrame = false;
    const snapshot = field && playback.frame(now);
    if (!snapshot) return;
    const { earlier, later, ratio } = snapshot;
    const hunters = later.hunters.map(hunter => interpolate(earlier.hunters[hunter.id], hunter, ratio));
    const ghosts = later.ghosts.map(ghost => interpolate(earlier.ghosts.find(actor => actor.id === ghost.id), ghost, ratio));
    const batteries = later.batteries;
    const flash = (later.flash ?? 0) * (reducedFlash.matches ? .55 : 1);
    if (rendered && rendered.flash === flash && sameActors(rendered.hunters, hunters) && sameActors(rendered.ghosts, ghosts) &&
        rendered.batteries.length === batteries.length &&
        rendered.batteries.every((battery, index) => battery.id === batteries[index].id)) return;

    paintedLastFrame = true;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(canvas.width / map.width, 0, 0, canvas.height / map.height, 0, 0);
    ctx.save();
    ctx.clip(shape);
    if (role === 'host' && flash < 1) {
      ctx.fillStyle = 'rgba(3, 5, 11, ' + (.18 * (1 - flash)) + ')';
      ctx.fillRect(0, 0, map.width, map.height);
    }
    if (flash > 0) {
      ctx.fillStyle = 'rgba(187, 211, 255, ' + (flash * .18) + ')';
      ctx.fillRect(0, 0, map.width, map.height);
    }
    for (const hunter of hunters) {
      if (!hunter.lit) continue;
      const { origin, shape: beam } = beamFor(hunter);
      if (beam) drawLight(ctx, origin, hunter.angle, HUNTER_COLORS[hunter.id], beam, world.beamRange, beamAngle);
    }
    if (role === 'ghost') drawWarningRings(ctx, ghosts.find(ghost => ghost.id === localId && !ghost.down), world);
    for (const battery of batteries) drawBattery(ctx, battery);
    for (const down of [true, false]) {
      for (const hunter of hunters) {
        if (Boolean(hunter.down) === down) drawActor(ctx, hunter, 'hunter', HUNTER_COLORS[hunter.id], false);
      }
      for (const ghost of ghosts) {
        if (Boolean(ghost.down) === down) drawActor(ctx, ghost, 'ghost', GHOST_COLORS[ghost.id], role === 'ghost' && localId === ghost.id);
      }
    }
    ctx.restore();
    rendered = { hunters, ghosts, batteries, flash };
  }

  const observer = new ResizeObserver(resize);
  observer.observe(board);
  if (role === 'host' && controlContainer) {
    for (const control of controlContainer.children) observer.observe(control);
  }
  resize();
  frame = requestAnimationFrame(draw);

  return {
    size: () => field,
    playbackStats: playback.stats,
    resetPlayback: playback.reset,
    push(state) {
      playback.push(state, performance.now());
    },
    destroy() {
      observer.disconnect();
      for (const image of actorImages) image.removeEventListener('load', refreshActors);
      arena.style.removeProperty('--corner-width');
      arena.style.removeProperty('--corner-height');
      arena.classList.remove('filled-corners');
      mapArt?.removeEventListener('load', refreshArt);
      cancelAnimationFrame(frame);
    },
  };
}
