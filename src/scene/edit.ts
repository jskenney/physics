import { distToPolyline, pointInPolygon } from '../geometry/poly';
import type { BodyDef, Pose, SceneDoc, ShapeDef, Vec } from './schema';

/** Most bodies a scene may hold, to keep the simulation responsive. */
export const MAX_BODIES = 400;

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function nextId(doc: SceneDoc, prefix = 'b'): string {
  let max = 0;
  for (const b of doc.bodies) {
    const m = /^([a-z]+)(\d+)$/.exec(b.id);
    if (m && m[1] === prefix) max = Math.max(max, Number(m[2]));
  }
  return `${prefix}${max + 1}`;
}

export function addBody(doc: SceneDoc, body: BodyDef): SceneDoc {
  return { ...doc, bodies: [...doc.bodies, body] };
}

export function removeBodies(doc: SceneDoc, ids: Set<string>): SceneDoc {
  if (!doc.bodies.some((b) => ids.has(b.id))) return doc;
  return {
    ...doc,
    bodies: doc.bodies.filter((b) => !ids.has(b.id)),
    joints: doc.joints.filter((j) => !ids.has(j.a) && !(j.b !== null && ids.has(j.b))),
  };
}

export function updateBodies(doc: SceneDoc, ids: Set<string>, fn: (b: BodyDef) => BodyDef): SceneDoc {
  return { ...doc, bodies: doc.bodies.map((b) => (ids.has(b.id) ? fn(b) : b)) };
}

export function toLocal(pose: Pose, p: Vec): Vec {
  const dx = p[0] - pose.x;
  const dy = p[1] - pose.y;
  const c = Math.cos(-pose.angle);
  const s = Math.sin(-pose.angle);
  return [dx * c - dy * s, dx * s + dy * c];
}

export function toWorld(pose: Pose, p: Vec): Vec {
  const c = Math.cos(pose.angle);
  const s = Math.sin(pose.angle);
  return [pose.x + p[0] * c - p[1] * s, pose.y + p[0] * s + p[1] * c];
}

function shapeContains(s: ShapeDef, p: Vec, slack: number): boolean {
  switch (s.type) {
    case 'circle':
      return Math.hypot(p[0] - (s.c?.[0] ?? 0), p[1] - (s.c?.[1] ?? 0)) <= s.r + slack;
    case 'box': {
      const q = toLocal({ x: s.c?.[0] ?? 0, y: s.c?.[1] ?? 0, angle: s.angle ?? 0 }, p);
      return Math.abs(q[0]) <= s.hw + slack && Math.abs(q[1]) <= s.hh + slack;
    }
    case 'polygon':
      return pointInPolygon(p, s.points) || distToPolyline(p, s.points, true) <= slack;
    case 'polyline':
      return distToPolyline(p, s.points) <= s.thickness / 2 + slack;
  }
}

export function bodyContains(body: BodyDef, pose: Pose, world: Vec, slack = 0): boolean {
  const p = toLocal(pose, world);
  return body.shapes.some((s) => shapeContains(s, p, slack));
}

/** The topmost body under a point. Later bodies are drawn on top. */
export function hitTest(
  doc: SceneDoc,
  world: Vec,
  slack: number,
  poseOf: (b: BodyDef) => Pose = (b) => b.pose,
  include: (b: BodyDef) => boolean = (b) => !b.locked,
): BodyDef | undefined {
  for (let i = doc.bodies.length - 1; i >= 0; i--) {
    const b = doc.bodies[i]!;
    if (include(b) && bodyContains(b, poseOf(b), world, slack)) return b;
  }
  return undefined;
}

function shapePoints(s: ShapeDef): { pts: Vec[]; pad: number } {
  switch (s.type) {
    case 'circle':
      return { pts: [[s.c?.[0] ?? 0, s.c?.[1] ?? 0]], pad: s.r };
    case 'box': {
      const pose = { x: s.c?.[0] ?? 0, y: s.c?.[1] ?? 0, angle: s.angle ?? 0 };
      return { pts: ([[-s.hw, -s.hh], [s.hw, -s.hh], [s.hw, s.hh], [-s.hw, s.hh]] as Vec[]).map((p) => toWorld(pose, p)), pad: 0 };
    }
    case 'polygon':
      return { pts: s.points, pad: 0 };
    case 'polyline':
      return { pts: s.points, pad: s.thickness / 2 };
  }
}

/** Bounding box of a body in its own coordinates (angle 0) or at a pose. */
export function bodyBounds(body: BodyDef, pose: Pose = { x: 0, y: 0, angle: 0 }): Box {
  const box: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const s of body.shapes) {
    const { pts, pad } = shapePoints(s);
    for (const p of pts) {
      const [x, y] = toWorld(pose, p);
      box.minX = Math.min(box.minX, x - pad);
      box.minY = Math.min(box.minY, y - pad);
      box.maxX = Math.max(box.maxX, x + pad);
      box.maxY = Math.max(box.maxY, y + pad);
    }
  }
  return box;
}

export function unionBounds(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  return {
    minX: Math.min(...boxes.map((b) => b.minX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  };
}

export function selectionBounds(doc: SceneDoc, ids: Set<string>): Box | null {
  return unionBounds(doc.bodies.filter((b) => ids.has(b.id)).map((b) => bodyBounds(b, b.pose)));
}

export const moveBody = (b: BodyDef, dx: number, dy: number): BodyDef => ({ ...b, pose: { ...b.pose, x: b.pose.x + dx, y: b.pose.y + dy } });

export function rotateBody(b: BodyDef, pivot: Vec, angle: number): BodyDef {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = b.pose.x - pivot[0];
  const dy = b.pose.y - pivot[1];
  return { ...b, pose: { x: pivot[0] + dx * c - dy * s, y: pivot[1] + dx * s + dy * c, angle: b.pose.angle + angle } };
}

const MIN_SCALED_SIZE = 0.08;

function scaleShape(s: ShapeDef, k: number): ShapeDef {
  const v = (p: Vec): Vec => [p[0] * k, p[1] * k];
  switch (s.type) {
    case 'circle':
      return { ...s, r: s.r * k, c: s.c && v(s.c) };
    case 'box':
      return { ...s, hw: s.hw * k, hh: s.hh * k, c: s.c && v(s.c) };
    case 'polygon':
      return { ...s, points: s.points.map(v) };
    case 'polyline':
      return { ...s, points: s.points.map(v), thickness: Math.max(0.04, s.thickness * k) };
  }
}

/** Resize a body uniformly about a pivot. Refuses to shrink it into a speck. */
export function scaleBody(b: BodyDef, pivot: Vec, k: number): BodyDef {
  const box = bodyBounds(b);
  const size = Math.max(box.maxX - box.minX, box.maxY - box.minY);
  const factor = Math.max(k, MIN_SCALED_SIZE / size);
  return {
    ...b,
    pose: { ...b.pose, x: pivot[0] + (b.pose.x - pivot[0]) * factor, y: pivot[1] + (b.pose.y - pivot[1]) * factor },
    shapes: b.shapes.map((s) => scaleShape(s, factor)),
    stroke: b.stroke && { ...b.stroke, points: b.stroke.points.map((p) => [p[0] * factor, p[1] * factor] as Vec), width: Math.max(0.04, b.stroke.width * factor) },
  };
}

/** Copy the selected bodies, offset so the copies are visible. Returns the new ids. */
export function duplicateBodies(doc: SceneDoc, ids: Set<string>, dx: number, dy: number): { doc: SceneDoc; ids: string[] } {
  let next = doc;
  const made: string[] = [];
  for (const b of doc.bodies) {
    if (!ids.has(b.id) || b.locked) continue;
    if (next.bodies.length >= MAX_BODIES) break;
    const id = nextId(next);
    next = addBody(next, { ...moveBody(b, dx, dy), id });
    made.push(id);
  }
  return { doc: next, ids: made };
}
