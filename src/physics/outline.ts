import type { Vec } from '../scene/schema';

const ARC_STEP = 0.35;
const SHARP_TURN = 0.6;
const MIN_GAP = 0.01;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The outline of a thick line as one closed loop: both sides, rounded ends and
 * rounded outer corners. A single continuous boundary lets fast rolling bodies
 * cross segment joins without catching, which a row of overlapping boxes does not.
 */
export function polylineOutline(points: Vec[], radius: number): Vec[] {
  const pts = points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) > 1e-4);
  if (pts.length < 2) return [];
  const dir: number[] = [];
  for (let i = 0; i + 1 < pts.length; i++) dir.push(Math.atan2(pts[i + 1]![1] - pts[i]![1], pts[i + 1]![0] - pts[i]![0]));
  const last = pts.length - 1;

  const side = (sgn: 1 | -1): Vec[] => {
    const out: Vec[] = [];
    for (let i = 0; i <= last; i++) {
      const [x, y] = pts[i]!;
      const t1 = dir[Math.max(0, i - 1)]!;
      const t2 = dir[Math.min(last - 1, i)]!;
      const turn = wrap(t2 - t1);
      const outer = sgn * turn < 0;
      if (outer && Math.abs(turn) > SHARP_TURN) {
        // Round the outside of a sharp corner, as the drawn stroke is.
        const n = Math.ceil(Math.abs(turn) / ARC_STEP);
        for (let k = 0; k <= n; k++) {
          const a = t1 + (turn * k) / n + (sgn * Math.PI) / 2;
          out.push([x + radius * Math.cos(a), y + radius * Math.sin(a)]);
        }
      } else {
        const a = t1 + turn / 2 + (sgn * Math.PI) / 2;
        const reach = radius / Math.max(0.5, Math.cos(turn / 2));
        out.push([x + reach * Math.cos(a), y + reach * Math.sin(a)]);
      }
    }
    return out;
  };

  const cap = (i: number, from: number): Vec[] => {
    const [x, y] = pts[i]!;
    const out: Vec[] = [];
    const n = 6;
    for (let k = 1; k < n; k++) {
      const a = from - (Math.PI * k) / n;
      out.push([x + radius * Math.cos(a), y + radius * Math.sin(a)]);
    }
    return out;
  };

  const loop = [
    ...side(1),
    ...cap(last, dir[last - 1]! + Math.PI / 2),
    ...side(-1).reverse(),
    ...cap(0, dir[0]! - Math.PI / 2),
  ];

  // The engine rejects loop vertices that sit on top of each other.
  const clean: Vec[] = [];
  for (const p of loop) {
    const q = clean[clean.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > MIN_GAP) clean.push(p);
  }
  while (clean.length > 3 && Math.hypot(clean[0]![0] - clean[clean.length - 1]![0], clean[0]![1] - clean[clean.length - 1]![1]) <= MIN_GAP) clean.pop();
  return clean.length >= 3 ? clean : [];
}
