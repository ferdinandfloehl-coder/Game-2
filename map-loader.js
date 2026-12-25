import { readFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { loadMap } from './game.js';

const mapFile = new URL('./map.json', import.meta.url);

export async function loadGameMap() {
  const config = JSON.parse(await readFile(mapFile, 'utf8'));
  if (!config.collisionMask) return loadMap(config);
  const bytes = await readFile(new URL('./public/assets/' + config.collisionMask, import.meta.url));
  const { walls, doorways } = maskWalls(bytes, config);
  return { ...loadMap({ ...config, walls: [...(config.walls ?? []), ...walls] }), doorways };
}

function maskWalls(bytes, config) {
  const { width, height, data } = PNG.sync.read(bytes);
  const scale = config.pixelsPerUnit;
  if (!Number.isFinite(scale) || scale <= 0 ||
      Math.abs(width - config.width * scale) > 0.001 || Math.abs(height - config.height * scale) > 0.001) {
    throw new Error('Die Maße der Wandmaske stimmen nicht mit map.json überein.');
  }

  const solid = new Uint8Array(width * height);
  for (let index = 0; index < solid.length; index++) {
    solid[index] = Number(data[index * 4] > 127 && data[index * 4 + 3] > 127);
  }
  const padding = config.doorwayPadding ?? 0;
  const doorways = (config.doorways ?? []).map(([x, y, w, h]) => {
    const horizontal = w > h;
    const dx = horizontal ? padding : 0;
    const dy = horizontal ? 0 : padding;
    const rectangle = [x - dx, y - dy, w + 2 * dx, h + 2 * dy];
    const [left, top, across, down] = rectangle;
    if (!rectangle.every(Number.isInteger) || left < 0 || top < 0 ||
        padding < 0 || Math.min(w, h) < 5 || left + across > width || top + down > height) {
      throw new Error('Ein Türausschnitt liegt außerhalb der Wandmaske.');
    }
    for (let row = top; row < top + down; row++) {
      solid.fill(0, row * width + left, row * width + left + across);
    }
    return {
      source: [x + (horizontal ? 2 : 0), y + (horizontal ? 0 : 2), w - (horizontal ? 4 : 0), h - (horizontal ? 0 : 4)],
      area: rectangle.map(value => value / scale),
    };
  });
  blockExterior(solid, width, height);
  return { walls: mergeRows(solid, width, height, scale), doorways };
}

function blockExterior(solid, width, height) {
  const queue = new Uint32Array(solid.length);
  let head = 0;
  let tail = 0;
  function visit(index) {
    if (solid[index]) return;
    solid[index] = 1;
    queue[tail++] = index;
  }

  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    if (x > 0) visit(index - 1);
    if (x < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < solid.length - width) visit(index + width);
  }
}

function mergeRows(solid, width, height, scale) {
  const rectangles = [];
  let previous = new Map();
  for (let y = 0; y < height; y++) {
    const current = new Map();
    const row = y * width;
    let x = 0;
    while (x < width) {
      if (!solid[row + x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < width && solid[row + x]) x++;
      const key = start * (width + 1) + x;
      let rectangle = previous.get(key);
      if (rectangle) {
        rectangle.rows++;
      } else {
        rectangle = { x: start, y, width: x - start, rows: 1 };
        rectangles.push(rectangle);
      }
      current.set(key, rectangle);
    }
    previous = current;
  }
  return rectangles.map(rect => ({ x: rect.x / scale, y: rect.y / scale, w: rect.width / scale, h: rect.rows / scale }));
}
