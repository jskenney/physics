import { decompose } from '../geometry/decompose';
import {
  bounds,
  centroid,
  cleanRing,
  convexHull,
  dist,
  distToPolyline,
  largestSimpleLoop,
  pathLength,
  rdp,
  rdpClosed,
  resample,
  ringCrossings,
  segIntersect,
  signedArea,
  smooth,
} from '../geometry/poly';
import type { Pose, ShapeDef, StrokeDef, Vec } from '../scene/schema';

export interface StrokeOptions {
  /** Stroke width in metres. */
  thickness: number;
  /** Size of one screen pixel in metres at the current zoom. */
  pxSize: number;
  /** Tidy near-straight lines and near-circles into exact ones. */
  tidy: boolean;
}

export interface Drawn {
  ok: true;
  pose: Pose;
  shapes: ShapeDef[];
  stroke?: StrokeDef;
  kind: 'open' | 'solid' | 'line' | 'circle';
}
export interface Rejected {
  ok: false;
  reason: 'too-small' | 'invalid';
}
export type StrokeResult = Drawn | Rejected;

export const MIN_SOLID_AREA = 0.01;
const MAX_RAW_POINTS = 4000;
const MAX_OPEN_POINTS = 80;
const MAX_RING_POINTS = 48;
const MAX_RENDER_POINTS = 240;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const local = (pts: Vec[], c: Vec): Vec[] => pts.map(([x, y]) => [x - c[0], y - c[1]]);

function simplifyTo<T extends Vec[]>(fn: (tol: number) => T, tol: number, max: number): T {
  let out = fn(tol);
  for (let i = 0; i < 12 && out.length > max; i++) {
    tol *= 1.5;
    out = fn(tol);
  }
  return out;
}

/** Does the path end where it began, or cross its own beginning? */
function looksClosed(pts: Vec[], len: number, thickness: number): boolean {
  if (pts.length < 4 || len < Math.max(6 * thickness, 0.5)) return false;
  const gap = dist(pts[0]!, pts[pts.length - 1]!);
  if (gap < Math.max(2.5 * thickness, 0.15 * len)) return true;
  // An overshoot: the last part of the stroke crosses the first part.
  const head = Math.max(2, Math.floor(pts.length * 0.2));
  const tail = Math.max(2, Math.floor(pts.length * 0.2));
  for (let i = 0; i + 1 < head; i++) {
    for (let j = pts.length - tail; j + 1 < pts.length; j++) {
      if (j <= i + 1) continue;
      if (segIntersect(pts[i]!, pts[i + 1]!, pts[j]!, pts[j + 1]!)) return true;
    }
  }
  return false;
}

function asCircle(ring: Vec[]): { c: Vec; r: number } | null {
  const c = centroid(ring);
  const radii = ring.map((p) => dist(p, c));
  const r = radii.reduce((a, b) => a + b, 0) / radii.length;
  if (r < 0.05) return null;
  let worst = 0;
  let sq = 0;
  for (const d of radii) {
    worst = Math.max(worst, Math.abs(d - r));
    sq += (d - r) ** 2;
  }
  const spread = Math.sqrt(sq / radii.length) / r;
  return worst / r < 0.22 && spread < 0.1 ? { c, r } : null;
}

function solidFromRing(ring: Vec[], renderRing: Vec[] | null, thickness: number): Drawn | null {
  const loop = cleanRing(ring);
  if (loop.length < 3 || Math.abs(signedArea(loop)) < MIN_SOLID_AREA) return null;
  let pieces = decompose(loop);
  let outline = renderRing ?? loop;
  if (!pieces) {
    // Could not split the shape reliably: use its convex hull, drawn as such.
    const hull = cleanRing(convexHull(loop));
    pieces = decompose(hull);
    outline = hull;
    if (!pieces) return null;
  }
  const c = centroid(loop);
  return {
    ok: true,
    kind: 'solid',
    pose: { x: c[0], y: c[1], angle: 0 },
    shapes: pieces.map((p) => ({ type: 'polygon', points: local(p, c) })),
    stroke: { points: local(outline, c), width: thickness, closed: true },
  };
}

/** Turn a raw freehand stroke (world coordinates) into a physical shape. */
export function processStroke(raw: Vec[], o: StrokeOptions): StrokeResult {
  let input = raw.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (input.length > MAX_RAW_POINTS) {
    const every = Math.ceil(input.length / MAX_RAW_POINTS);
    input = input.filter((_, i) => i % every === 0 || i === input.length - 1);
  }
  const thickness = clamp(o.thickness, 0.04, 1);
  const spacing = clamp(2 * o.pxSize, 0.01, 0.05);
  const tol = clamp(1.5 * o.pxSize, 0.012, 0.06);
  const pts = resample(input, spacing);
  const len = pathLength(pts);
  if (pts.length < 2 || len < Math.max(0.12, thickness)) return { ok: false, reason: 'too-small' };

  if (looksClosed(pts, len, thickness)) {
    const ring = pts.slice();
    if (dist(ring[0]!, ring[ring.length - 1]!) < spacing * 2) ring.pop();
    const smoothed = smooth(ring, true, 2);
    const simple = simplifyTo((t) => rdpClosed(smoothed, t), tol, MAX_RING_POINTS);
    const crossed = ringCrossings(simple).length > 0;
    const loop = crossed ? largestSimpleLoop(simple) : simple;

    if (o.tidy && !crossed) {
      const circle = asCircle(smoothed);
      if (circle) {
        return {
          ok: true,
          kind: 'circle',
          pose: { x: circle.c[0], y: circle.c[1], angle: 0 },
          shapes: [{ type: 'circle', r: circle.r }],
        };
      }
    }
    // Draw the player's own line when it is usable; otherwise the cleaned-up loop.
    const render = crossed ? null : simplifyTo((t) => rdpClosed(smoothed, t), tol / 3, MAX_RENDER_POINTS);
    const solid = solidFromRing(loop, render, thickness);
    if (solid) return solid;
    // Too thin to be a solid: fall through and keep it as a line.
  }

  const smoothed = smooth(pts, false, 2);
  let line = simplifyTo((t) => rdp(smoothed, t), tol, MAX_OPEN_POINTS);
  let kind: Drawn['kind'] = 'open';
  let render = simplifyTo((t) => rdp(smoothed, t), tol / 3, MAX_RENDER_POINTS);
  if (o.tidy) {
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    const chord = dist(a, b);
    let worst = 0;
    for (const p of pts) worst = Math.max(worst, distToPolyline(p, [a, b]));
    if (chord > 0.2 && chord > len * 0.9 && worst < Math.max(0.03 * chord, 0.03)) {
      line = [a, b];
      render = line;
      kind = 'line';
    }
  }
  if (line.length < 2 || pathLength(line) < 0.1) return { ok: false, reason: 'too-small' };
  const bb = bounds(line);
  const c: Vec = [(bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2];
  return {
    ok: true,
    kind,
    pose: { x: c[0], y: c[1], angle: 0 },
    shapes: [{ type: 'polyline', points: local(line, c), thickness }],
    stroke: { points: local(render, c), width: thickness, closed: false },
  };
}

// ---- Shape tools -----------------------------------------------------------

export function makeLine(a: Vec, b: Vec, thickness: number): StrokeResult {
  if (dist(a, b) < 0.12) return { ok: false, reason: 'too-small' };
  const c: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const pts = local([a, b], c);
  return {
    ok: true,
    kind: 'line',
    pose: { x: c[0], y: c[1], angle: 0 },
    shapes: [{ type: 'polyline', points: pts, thickness }],
    stroke: { points: pts, width: thickness, closed: false },
  };
}

export function makeRect(a: Vec, b: Vec): StrokeResult {
  const hw = Math.abs(a[0] - b[0]) / 2;
  const hh = Math.abs(a[1] - b[1]) / 2;
  if (hw < 0.04 || hh < 0.04 || hw * hh * 4 < MIN_SOLID_AREA) return { ok: false, reason: 'too-small' };
  return {
    ok: true,
    kind: 'solid',
    pose: { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, angle: 0 },
    shapes: [{ type: 'box', hw, hh }],
  };
}

export function makeCircle(c: Vec, edge: Vec): StrokeResult {
  const r = dist(c, edge);
  if (r < 0.06) return { ok: false, reason: 'too-small' };
  return { ok: true, kind: 'circle', pose: { x: c[0], y: c[1], angle: 0 }, shapes: [{ type: 'circle', r: Math.min(r, 20) }] };
}

/** A polygon placed corner by corner. */
export function makePolygon(points: Vec[], thickness: number): StrokeResult {
  if (points.length < 3) return { ok: false, reason: 'too-small' };
  const ring = cleanRing(points, 0.02);
  const loop = ringCrossings(ring).length ? largestSimpleLoop(ring) : ring;
  return solidFromRing(loop, null, thickness) ?? { ok: false, reason: 'too-small' };
}
