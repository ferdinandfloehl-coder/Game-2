export function cornerObstacles({ width, height, cornerCutouts }) {
  if (!cornerCutouts) return [];
  const { width: w, height: h } = cornerCutouts;
  return [
    { x: 0, y: 0, w, h },
    { x: width - w, y: 0, w, h },
    { x: 0, y: height - h, w, h },
    { x: width - w, y: height - h, w, h },
  ];
}

export function arenaArms({ width, height, cornerCutouts }) {
  if (!cornerCutouts) return [{ x: 0, y: 0, w: width, h: height }];
  const { width: x, height: y } = cornerCutouts;
  return [
    { x, y: 0, w: width - x * 2, h: height },
    { x: 0, y, w: width, h: height - y * 2 },
  ];
}

export function lampOrigin(map, actor) {
  if (!map.lampOffset) return actor;
  const sin = Math.sin(actor.angle);
  const cos = Math.cos(actor.angle);
  const { x, y } = map.lampOffset;
  return { x: actor.x + cos * x - sin * y, y: actor.y + sin * x + cos * y };
}

export function wallsInArea(walls, left, top, right, bottom) {
  return walls.filter(wall => wall.x <= right && wall.x + wall.w >= left &&
    wall.y <= bottom && wall.y + wall.h >= top);
}

export function firstWallHit(walls, x, y, dx, dy, limit) {
  const endX = x + dx * limit;
  const endY = y + dy * limit;
  const left = Math.min(x, endX);
  const right = Math.max(x, endX);
  const top = Math.min(y, endY);
  const bottom = Math.max(y, endY);
  const inverseX = 1 / dx;
  const inverseY = 1 / dy;
  let first = Infinity;
  for (const wall of walls) {
    const farX = wall.x + wall.w;
    const farY = wall.y + wall.h;
    if (wall.x > right || farX < left || wall.y > bottom || farY < top) continue;

    const x1 = dx ? (wall.x - x) * inverseX : -Infinity;
    const x2 = dx ? (farX - x) * inverseX : Infinity;
    const y1 = dy ? (wall.y - y) * inverseY : -Infinity;
    const y2 = dy ? (farY - y) * inverseY : Infinity;
    const entry = Math.max(0, Math.min(x1, x2), Math.min(y1, y2));
    const exit = Math.min(limit, Math.max(x1, x2), Math.max(y1, y2));
    if (entry <= exit && entry < first) {
      first = entry;
      if (first === 0) return 0;
    }
  }
  return first;
}
