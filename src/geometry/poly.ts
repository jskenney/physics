import type { Vec } from '../scene/schema';

export const dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const cross = (o: Vec, a: Vec, b: Vec) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

export function pathLength(pts: Vec[], closed = false): number {
  let len = 0;
  for (let i = 0; i + 1 < pts.length; i++) len += dist(pts[i]!, pts[i + 1]!);
  if (closed && pts.length > 1) len += dist(pts[pts.length - 1]!, pts[0]!);
  return len;
}

/** Positive for counter-clockwise rings. */
export function signedArea(pts: Vec[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function mean(pts: Vec[]): Vec {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return [x / pts.length, y / pts.length];
}

/** Area centroid of a ring; falls back to the mean for degenerate rings. */
export function centroid(pts: Vec[]): Vec {
  const a = signedArea(pts);
  if (Math.abs(a) < 1e-9) return mean(pts);
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    const f = p[0] * q[1] - q[0] * p[1];
    cx += (p[0] + q[0]) * f;
    cy += (p[1] + q[1]) * f;
  }
  return [cx / (6 * a), cy / (6 * a)];
}

export function bounds(pts: Vec[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/** Drop points closer than `spacing` to the last kept point. Keeps both ends. */
export function resample(pts: Vec[], spacing: number): Vec[] {
  if (pts.length === 0) return [];
  const out: Vec[] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    if (dist(pts[i]!, out[out.length - 1]!) >= spacing) out.push(pts[i]!);
  }
  const last = pts[pts.length - 1]!;
  if (out.length > 1 && dist(last, out[out.length - 1]!) > 1e-9) {
    if (dist(last, out[out.length - 1]!) < spacing / 2) out[out.length - 1] = last;
    else out.push(last);
  }
  return out;
}

/** Gentle smoothing that removes hand jitter. Open paths keep their ends. */
export function smooth(pts: Vec[], closed: boolean, passes = 1): Vec[] {
  let cur = pts;
  for (let k = 0; k < passes; k++) {
    const n = cur.length;
    if (n < 3) return cur;
    const next: Vec[] = [];
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) {
        next.push(cur[i]!);
        continue;
      }
      const a = cur[(i - 1 + n) % n]!;
      const b = cur[i]!;
      const c = cur[(i + 1) % n]!;
      next.push([a[0] * 0.25 + b[0] * 0.5 + c[0] * 0.25, a[1] * 0.25 + b[1] * 0.5 + c[1] * 0.25]);
    }
    cur = next;
  }
  return cur;
}

function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

export function distToPolyline(p: Vec, pts: Vec[], closed = false): number {
  if (pts.length === 1) return dist(p, pts[0]!);
  let best = Infinity;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) best = Math.min(best, distToSegment(p, pts[i]!, pts[(i + 1) % pts.length]!));
  return best;
}

/** Ramer–Douglas–Peucker simplification of an open path. */
export function rdp(pts: Vec[], tol: number): Vec[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distToSegment(pts[i]!, pts[a]!, pts[b]!);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at >= 0 && worst > tol) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Simplify a ring by splitting it at the point farthest from the start. */
export function rdpClosed(pts: Vec[], tol: number): Vec[] {
  if (pts.length < 4) return pts.slice();
  let far = 1;
  for (let i = 1; i < pts.length; i++) if (dist(pts[i]!, pts[0]!) > dist(pts[far]!, pts[0]!)) far = i;
  const a = rdp(pts.slice(0, far + 1), tol);
  const b = rdp([...pts.slice(far), pts[0]!], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/** Proper crossing point of segments ab and cd, or null. Shared endpoints do not count. */
export function segIntersect(a: Vec, b: Vec, c: Vec, d: Vec): Vec | null {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    const t = d1 / (d1 - d2);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  return null;
}

/** All crossings between non-adjacent edges of a ring. */
export function ringCrossings(pts: Vec[]): { i: number; j: number; at: Vec }[] {
  const n = pts.length;
  const out: { i: number; j: number; at: Vec }[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const at = segIntersect(pts[i]!, pts[(i + 1) % n]!, pts[j]!, pts[(j + 1) % n]!);
      if (at) out.push({ i, j, at });
    }
  }
  return out;
}

export const isSimple = (pts: Vec[]) => ringCrossings(pts).length === 0;

export function convexHull(points: Vec[]): Vec[] {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const lower: Vec[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Vec[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

export function pointInPolygon(p: Vec, pts: Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function isConvex(pts: Vec[], eps = 1e-9): boolean {
  const n = pts.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    if (cross(pts[i]!, pts[(i + 1) % n]!, pts[(i + 2) % n]!) < -eps) return false;
  }
  return true;
}

/** Remove repeated and collinear vertices from a ring and make it counter-clockwise. */
export function cleanRing(pts: Vec[], minGap = 1e-4): Vec[] {
  let ring: Vec[] = [];
  for (const p of pts) if (!ring.length || dist(p, ring[ring.length - 1]!) > minGap) ring.push(p);
  while (ring.length > 1 && dist(ring[0]!, ring[ring.length - 1]!) <= minGap) ring.pop();
  let changed = true;
  while (changed && ring.length > 3) {
    changed = false;
    for (let i = 0; i < ring.length && ring.length > 3; i++) {
      const a = ring[(i - 1 + ring.length) % ring.length]!;
      const b = ring[i]!;
      const c = ring[(i + 1) % ring.length]!;
      if (Math.abs(cross(a, b, c)) < 1e-7 * Math.max(1, dist(a, b) * dist(b, c))) {
        ring.splice(i, 1);
        changed = true;
        i--;
      }
    }
  }
  if (signedArea(ring) < 0) ring = ring.reverse();
  return ring;
}

/**
 * The largest non-self-crossing loop inside a ring that crosses itself.
 * Handles the common cases (an overshooting tail, a figure of eight) and
 * falls back to the convex hull for scribbles.
 */
export function largestSimpleLoop(pts: Vec[], depth = 0): Vec[] {
  const crossings = ringCrossings(pts);
  if (crossings.length === 0) return pts;
  if (depth > 3 || crossings.length > 40) return convexHull(pts);
  const n = pts.length;
  let best: Vec[] | null = null;
  let bestArea = 0;
  for (const { i, j, at } of crossings) {
    const a: Vec[] = [at, ...pts.slice(i + 1, j + 1)];
    const b: Vec[] = [at, ...pts.slice(j + 1, n), ...pts.slice(0, i + 1)];
    for (const loop of [a, b]) {
      if (loop.length < 3) continue;
      const area = Math.abs(signedArea(loop));
      if (area > bestArea) {
        best = loop;
        bestArea = area;
      }
    }
  }
  if (!best) return convexHull(pts);
  return largestSimpleLoop(best, depth + 1);
}
