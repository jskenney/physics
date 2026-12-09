import { distToPolyline, pointInPolygon } from '../geometry/poly';
import type { BodyDef, JointDef, Pose, SceneDoc, ShapeDef, Vec } from './schema';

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

export function nextJointId(doc: SceneDoc): string {
  let max = 0;
  for (const j of doc.joints) {
    const m = /^j(\d+)$/.exec(j.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `j${max + 1}`;
}

export function addJoint(doc: SceneDoc, joint: JointDef): SceneDoc {
  return { ...doc, joints: [...doc.joints, joint] };
}

export function removeJoints(doc: SceneDoc, ids: Set<string>): SceneDoc {
  return doc.joints.some((j) => ids.has(j.id)) ? { ...doc, joints: doc.joints.filter((j) => !ids.has(j.id)) } : doc;
}

/** A joint with every one of its points put through the same change. */
export function mapJointPoints(j: JointDef, f: (p: Vec) => Vec, which: { a?: boolean; b?: boolean; wheel?: boolean } = { a: true, b: true, wheel: true }): JointDef {
  return {
    ...j,
    anchor: which.a ? f(j.anchor) : j.anchor,
    ...(j.anchorB ? { anchorB: which.b ? f(j.anchorB) : j.anchorB } : {}),
    ...(j.params?.wheel && which.wheel ? { params: { ...j.params, wheel: f(j.params.wheel) } } : {}),
  };
}

/** Where a joint's ends are right now, given where its bodies have got to. */
export function jointEnds(doc: SceneDoc, j: JointDef, poseOf: (b: BodyDef) => Pose = (b) => b.pose): { a: Vec; b: Vec | null } {
  const follow = (id: string | null, p: Vec): Vec => {
    const body = id === null ? undefined : doc.bodies.find((x) => x.id === id);
    return body ? toWorld(poseOf(body), toLocal(body.pose, p)) : p;
  };
  // A slider's track is laid on its second body (or the background): both its ends go with that.
  if (j.type === 'slider') return { a: follow(j.b, j.anchor), b: follow(j.b, j.anchorB!) };
  return { a: follow(j.a, j.anchor), b: j.anchorB ? follow(j.b, j.anchorB) : null };
}

/** The joint whose marker is nearest a point, within reach. */
export function hitJoint(doc: SceneDoc, p: Vec, reach: number, poseOf: (b: BodyDef) => Pose = (b) => b.pose): JointDef | undefined {
  let best: JointDef | undefined;
  let bestD = reach;
  for (const j of doc.joints) {
    const e = jointEnds(doc, j, poseOf);
    const d = e.b ? distToPolyline(p, j.params?.wheel ? [e.a, j.params.wheel, e.b] : [e.a, e.b]) : Math.hypot(p[0] - e.a[0], p[1] - e.a[1]);
    if (d <= bestD) {
      best = j;
      bestD = d;
    }
  }
  return best;
}

/** Everything joined, directly or through other things, to the given bodies. Scenery is never pulled in. */
export function connected(doc: SceneDoc, ids: Iterable<string>): Set<string> {
  const free = new Set(doc.bodies.filter((b) => !b.locked).map((b) => b.id));
  const out = new Set([...ids].filter((id) => free.has(id)));
  for (let grew = true; grew; ) {
    grew = false;
    for (const j of doc.joints) {
      if (j.b === null || !free.has(j.a) || !free.has(j.b)) continue;
      if (out.has(j.a) !== out.has(j.b)) {
        out.add(j.a);
        out.add(j.b);
        grew = true;
      }
    }
  }
  return out;
}

/**
 * Move, turn or resize bodies together with the parts attached to them.
 * `point` must be the same change applied to a single world point.
 */
export function transformBodies(doc: SceneDoc, ids: Set<string>, body: (b: BodyDef) => BodyDef, point: (p: Vec) => Vec): SceneDoc {
  return {
    ...doc,
    bodies: doc.bodies.map((b) => (ids.has(b.id) ? body(b) : b)),
    joints: doc.joints.map((j) => {
      const moveA = ids.has(j.a);
      const moveB = j.anchorB !== undefined && (j.b === null ? moveA : ids.has(j.b));
      if (!moveA && !moveB) return j;
      // A pulley's wheel comes along only when both of the things hanging from it do.
      return mapJointPoints(j, point, { a: moveA, b: moveB, wheel: moveA && moveB });
    }),
  };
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
  const copy = new Map<string, string>();
  for (const b of doc.bodies) {
    if (!ids.has(b.id) || b.locked) continue;
    if (next.bodies.length >= MAX_BODIES) break;
    const id = nextId(next);
    next = addBody(next, { ...moveBody(b, dx, dy), id });
    made.push(id);
    copy.set(b.id, id);
  }
  // Parts come along when everything they hold is copied (or they hold onto scenery or the background).
  const scenery = new Set(doc.bodies.filter((b) => b.locked).map((b) => b.id));
  for (const j of doc.joints) {
    const a = copy.get(j.a);
    if (!a || (j.b !== null && !copy.has(j.b) && !scenery.has(j.b))) continue;
    const shift = (p: Vec): Vec => [p[0] + dx, p[1] + dy];
    next = addJoint(next, { ...mapJointPoints(j, shift), id: nextJointId(next), a, b: j.b === null ? null : (copy.get(j.b) ?? j.b) });
  }
  return { doc: next, ids: made };
}

/**
 * Make a body into a working gear: a round wheel the size of the drawing, with the gear behaviour,
 * turning on a pin through its middle (on whatever was under it, or the page). A gear only works
 * round and pinned, so this is what choosing "Gear" for any drawing does.
 */
export function asGear(doc: SceneDoc, id: string, under: (at: Vec) => string | null = () => null): SceneDoc {
  const body = doc.bodies.find((b) => b.id === id);
  if (!body) return doc;
  const bb = bodyBounds(body, body.pose);
  const at: Vec = [(bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2];
  const round = body.shapes.length === 1 && body.shapes[0]!.type === 'circle' && !body.shapes[0]!.c;
  const r = round ? (body.shapes[0] as { r: number }).r : Math.max(0.15, Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY) / 2);
  const { stroke: _drawn, props, ...rest } = body;
  const { signal: _s, dir: _d, seconds: _t, kick: _k, ...kept } = props ?? {};
  const gear: BodyDef = { ...rest, kind: 'dynamic', shapes: [{ type: 'circle', r }], pose: round ? body.pose : { x: at[0], y: at[1], angle: 0 }, props: { ...kept, role: 'gear' } };
  const next = { ...doc, bodies: doc.bodies.map((b) => (b.id === id ? gear : b)) };
  // It needs an axle: keep one it has, or pin it where it is.
  const axle = doc.joints.some((j) => j.type === 'revolute' && (j.a === id || j.b === id) && Math.hypot(j.anchor[0] - gear.pose.x, j.anchor[1] - gear.pose.y) < 0.25 * r);
  if (axle) return next;
  const on = under([gear.pose.x, gear.pose.y]);
  return addJoint(next, { id: nextJointId(next), type: 'revolute', a: id, b: on === id ? null : on, anchor: [gear.pose.x, gear.pose.y] });
}
