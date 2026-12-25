export const TAU = Math.PI * 2;

export type Rng = () => number;

/** Случайные числа из зерна (mulberry32): одно зерно, один и тот же бой. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Угол от b до a, от -π до π. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/** Доля пути p→q, на которой он ближе всего к точке c. */
export function nearestOnPath(px: number, py: number, qx: number, qy: number, cx: number, cy: number): number {
  const dx = qx - px, dy = qy - py;
  const len2 = dx * dx + dy * dy;
  return len2 ? Math.min(1, Math.max(0, ((cx - px) * dx + (cy - py) * dy) / len2)) : 0;
}
