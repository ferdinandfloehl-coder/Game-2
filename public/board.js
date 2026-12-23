import { assets } from './assets/config.js';
import { GHOST_COLORS, HUNTER_COLORS } from './controls.js';

function images(sources) {
  return sources.map(url => {
    if (!url) return null;
    const image = new Image();
    image.src = url;
    return image;
  });
}

const portraits = { hunter: images(assets.hunters), ghost: images(assets.ghosts) };
const BEAM_ANGLE = Math.PI / 7;

function drawLight(ctx, hunter, color, map) {
  const { x, y, angle } = hunter;
  const radius = 6;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let ray = 0; ray <= 26; ray++) {
    const heading = angle - BEAM_ANGLE + (ray / 26) * BEAM_ANGLE * 2;
    const dx = Math.cos(heading);
    const dy = Math.sin(heading);
    let extent = radius;
    for (const wall of map.walls) {
      const tx = dx ? [(wall.x - x) / dx, (wall.x + wall.w - x) / dx] : (x >= wall.x && x <= wall.x + wall.w ? [-Infinity, Infinity] : [Infinity, Infinity]);
      const ty = dy ? [(wall.y - y) / dy, (wall.y + wall.h - y) / dy] : (y >= wall.y && y <= wall.y + wall.h ? [-Infinity, Infinity] : [Infinity, Infinity]);
      const start = Math.max(0, Math.min(...tx), Math.min(...ty));
      const end = Math.min(Math.max(...tx), Math.max(...ty));
      if (start <= end) extent = Math.min(extent, start);
    }
    ctx.lineTo(x + dx * extent, y + dy * extent);
  }
  ctx.closePath();
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color + 'b8');
  gradient.addColorStop(.38, color + '59');
  gradient.addColorStop(1, color + '1a');
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = color + '43';
  ctx.lineWidth = .045;
  ctx.stroke();
}

function drawActor(ctx, actor, kind, color, current) {
  const { x, y, angle, down } = actor;
  const image = portraits[kind][actor.id];
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = down ? .62 : 1;

  if (down && actor.rescue > 0) {
    ctx.strokeStyle = '#dbf0ee';
    ctx.lineWidth = .10;
    ctx.beginPath();
    ctx.arc(0, 0, .66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, actor.rescue / 1.1));
    ctx.stroke();
  }

  if (current) {
    ctx.strokeStyle = '#f2edfc';
    ctx.lineWidth = .07;
    ctx.beginPath();
    ctx.arc(0, 0, .63, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (image?.complete && image.naturalWidth) {
    ctx.drawImage(image, -.55, -.55, 1.1, 1.1);
  } else {
    ctx.rotate(angle);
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
    if (kind === 'hunter' && !down) {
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
  if (!image?.naturalWidth) {
    ctx.fillText(down ? '×' : actor.id + 1, x, y);
  } else {
    ctx.fillStyle = color;
    ctx.fillText(actor.id + 1, x, y + .62);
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
  if (!older || older.down !== newer.down || older.revealed !== newer.revealed) return newer;
  const angle = newer.angle - older.angle;
  return {
    ...newer,
    x: older.x + (newer.x - older.x) * t,
    y: older.y + (newer.y - older.y) * t,
    angle: older.angle + Math.atan2(Math.sin(angle), Math.cos(angle)) * t,
  };
}

export function createBoard(canvas, map, role, localId, { controlContainer, onFrame } = {}) {
  const board = canvas.parentElement;
  const floorCanvas = board.querySelector('#floor');
  const ctx = canvas.getContext('2d');
  const floorContext = floorCanvas.getContext('2d', { alpha: false });
  let frame = 0;
  const snapshots = [];
  let field = null;
  let rendered;
  const scenery = document.createElement('canvas');
  const cellScale = Math.min(36, 2000 / Math.max(map.width, map.height));
  scenery.width = Math.ceil(map.width * cellScale);
  scenery.height = Math.ceil(map.height * cellScale);
  const background = scenery.getContext('2d');
  background.scale(cellScale, cellScale);
  const floor = background.createRadialGradient(map.width / 2, map.height / 2, 0, map.width / 2,
    map.height / 2, Math.hypot(map.width, map.height) / 2);
  floor.addColorStop(0, '#222938');
  floor.addColorStop(0.7, '#171e2b');
  floor.addColorStop(1, '#101622');
  background.fillStyle = floor;
  background.fillRect(0, 0, map.width, map.height);
  background.lineWidth = .027;
  background.strokeStyle = '#7896ba16';
  background.beginPath();
  for (let x = 2; x < map.width; x += 2) {
    background.moveTo(x, 0);
    background.lineTo(x, map.height);
  }
  for (let y = 2; y < map.height; y += 2) {
    background.moveTo(0, y);
    background.lineTo(map.width, y);
  }
  background.stroke();
  background.fillStyle = '#4e6382';
  for (let x = .5; x < map.width; x++) {
    for (let y = .5; y < map.height; y++) background.fillRect(x, y, .065, .065);
  }
  background.strokeStyle = '#697f9f';
  background.lineWidth = .08;
  background.strokeRect(.04, .04, map.width - .08, map.height - .08);
  background.strokeStyle = '#52668360';
  background.lineWidth = .04;
  background.strokeRect(.22, .22, map.width - .44, map.height - .44);
  for (const wall of map.walls) {
    background.fillStyle = '#303d52';
    background.fillRect(wall.x, wall.y, wall.w, wall.h);
    background.strokeStyle = '#758aa7';
    background.strokeRect(wall.x, wall.y, wall.w, wall.h);
  }

  function resize() {
    const bounds = board.getBoundingClientRect();
    const left = bounds.left + board.clientLeft;
    const top = bounds.top + board.clientTop;
    const availableWidth = board.clientWidth;
    const availableHeight = board.clientHeight;
    let side = 0;
    let end = 0;
    if (role === 'host' && controlContainer) {
      for (const [index, control] of [...controlContainer.children].entries()) {
        const card = control.getBoundingClientRect();
        // Keep the entire field clear of the corner controls in either layout.
        side = Math.max(side, index % 2 === 0 ? card.right - left : left + availableWidth - card.left);
        end = Math.max(end, index < 2 ? card.bottom - top : top + availableHeight - card.top);
      }
    }
    const fit = (horizontal, vertical) => Math.min(
      (availableWidth - 2 * horizontal) / map.width,
      (availableHeight - 2 * vertical) / map.height,
    );
    const margin = 9;
    const cssScale = Math.max(fit(margin + side, margin), fit(margin, margin + end));
    if (cssScale <= 0) return;

    const width = Math.round(map.width * cssScale);
    const height = Math.round(map.height * cssScale);
    const ratio = Math.min(1.5, window.devicePixelRatio || 1);
    const canvasWidth = Math.round(width * ratio);
    const canvasHeight = Math.round(height * ratio);
    board.style.setProperty('--field-width', width + 'px');
    board.style.setProperty('--field-height', height + 'px');
    if (field?.canvasWidth === canvasWidth && field?.canvasHeight === canvasHeight) return;
    field = { width, height, canvasWidth, canvasHeight };
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    floorCanvas.width = canvasWidth;
    floorCanvas.height = canvasHeight;
    floorContext.drawImage(scenery, 0, 0, canvasWidth, canvasHeight);
    rendered = undefined;
  }

  function sameActors(previous, next) {
    return previous.length === next.length && previous.every((actor, index) => {
      const current = next[index];
      return actor.id === current.id && actor.x === current.x && actor.y === current.y &&
        actor.angle === current.angle && actor.lit === current.lit &&
        actor.down === current.down && actor.rescue === current.rescue;
    });
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    onFrame?.(now);
    if (!field || !snapshots.length) return;
    const time = now - 80;
    while (snapshots.length > 2 && snapshots[1].time < time) snapshots.shift();
    const earlier = snapshots[0];
    const later = snapshots[1] ?? earlier;
    const ratio = later === earlier ? 1 : Math.max(0, Math.min(1, (time - earlier.time) / (later.time - earlier.time)));
    const hunters = later.state.hunters.map(hunter => interpolate(earlier.state.hunters[hunter.id], hunter, ratio));
    const ghosts = later.state.ghosts.map(ghost => interpolate(earlier.state.ghosts.find(actor => actor.id === ghost.id), ghost, ratio));
    const batteries = later.state.batteries;
    if (rendered && sameActors(rendered.hunters, hunters) && sameActors(rendered.ghosts, ghosts) &&
        rendered.batteries.length === batteries.length &&
        rendered.batteries.every((battery, index) => battery.id === batteries[index].id)) return;

    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(canvas.width / map.width, 0, 0, canvas.height / map.height, 0, 0);
    for (const hunter of hunters) {
      if (hunter.lit) drawLight(ctx, hunter, HUNTER_COLORS[hunter.id], map);
    }
    for (const battery of batteries) drawBattery(ctx, battery);
    for (const hunter of hunters) drawActor(ctx, hunter, 'hunter', HUNTER_COLORS[hunter.id], false);
    for (const ghost of ghosts) drawActor(ctx, ghost, 'ghost', GHOST_COLORS[ghost.id], role === 'ghost' && localId === ghost.id);
    rendered = { hunters, ghosts, batteries };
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
    push(state) {
      snapshots.push({ time: performance.now(), state });
      if (snapshots.length > 8) snapshots.shift();
    },
    destroy() {
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
