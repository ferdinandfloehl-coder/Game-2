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
