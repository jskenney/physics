import type { ToolId } from '../core/settings';
import { makeCircle, makeLine, makePolygon, makeRect, type StrokeResult } from '../drawing/stroke';
import { emptyScene, MINE, type AutoRule, type BodyDef, type GoalDef, type JointDef, type Role, type SceneDoc, type Vec } from '../scene/schema';

/** What a player adds to a level: drawings and the parts joining them. */
export interface Build {
  bodies: BodyDef[];
  joints: JointDef[];
  /** Automation rules the player writes, where a level lets them. */
  rules?: AutoRule[];
}

export interface Solution {
  name: string;
  /** The objects a player would draw, in drawing order, and any parts attached. */
  build: () => Build;
}

export interface LevelDef {
  id: string;
  world: number;
  number: number;
  title: string;
  /** One short sentence shown while playing. */
  goal: string;
  scene: () => SceneDoc;
  rules: {
    tools: ToolId[];
    materials: string[];
    /** Most drawings and parts the player may use, if limited. */
    maxPieces?: number;
    /** Special behaviours the player may give drawings (none unless listed). */
    roles?: Role[];
    /** The player may also draw fixed pieces and decoration. */
    fixed?: boolean;
    /** The player may write automation rules. */
    auto?: boolean;
    /** Where the player's things must be when built, if not anywhere. */
    area?: { minX: number; minY: number; maxX: number; maxY: number };
  };
  /** A gentle nudge in words. The sketch and worked example come from the first solution. */
  hint: string;
  /** At least two materially different ways to solve it, used by tests and by hints. */
  solutions: Solution[];
}

export const BALL = 'ball';
export const BALL_RADIUS = 0.3;
export const BALL_COLOR = '#d2553f';
export const ALL_DRAW_TOOLS: ToolId[] = ['crayon', 'line', 'rect', 'circle', 'polygon', 'select', 'eraser'];
export const NO_BUILD: Build = { bodies: [], joints: [] };

function fromResult(r: StrokeResult, id: string, rest: Pick<BodyDef, 'kind' | 'material'> & Partial<BodyDef>): BodyDef {
  if (!r.ok) throw new Error(`level piece ${id} is not a valid shape`);
  return { id, shapes: r.shapes, pose: r.pose, ...(r.stroke ? { stroke: r.stroke } : {}), ...rest };
}

// ---- Scenery ---------------------------------------------------------------

/** A fixed piece of landscape from an outline. */
export function land(id: string, points: Vec[], material = 'earth'): BodyDef {
  return fromResult(makePolygon(points, 0.1), id, { kind: 'fixed', material, locked: true });
}

export function slab(id: string, x0: number, x1: number, top: number, depth = 1, material = 'earth'): BodyDef {
  return land(id, [[x0, top - depth], [x1, top - depth], [x1, top], [x0, top]], material);
}

/**
 * A hill the ball rolls down, ending in a low shelf.
 * The shelf is somewhere obvious to rest the top of a slide: the ball then
 * drops onto the slide instead of having to climb over its end.
 */
export function hillWithShelf(id: string, x0: number, x1: number, high: number, low: number, shelf = 0.9, drop = 0.6): BodyDef {
  return land(id, [[x0, 0], [x1 + shelf, 0], [x1 + shelf, low - drop], [x1, low - drop], [x1, low], [x0, high]]);
}

/** Where to put the ball so it rests on a straight slope from (x0, high) to (x1, low). */
export function onSlope(x: number, x0: number, x1: number, high: number, low: number): BodyDef {
  const t = (x - x0) / (x1 - x0);
  const tilt = Math.atan2(high - low, x1 - x0);
  return ball(x + Math.sin(tilt) * BALL_RADIUS, high + (low - high) * t + Math.cos(tilt) * BALL_RADIUS + 0.01);
}

export function ball(x: number, y: number): BodyDef {
  return { id: BALL, kind: 'dynamic', material: 'wood', color: BALL_COLOR, locked: true, shapes: [{ type: 'circle', r: BALL_RADIUS }], pose: { x, y, angle: 0 }, props: { bullet: true } };
}

export function star(id: string, x: number, y: number): GoalDef {
  return { id, type: 'reach', body: BALL, zone: { shape: 'circle', x, y, r: 0.45 } };
}

/** A goal that some body must get into a box-shaped zone. */
export function zone(id: string, body: string, minX: number, minY: number, maxX: number, maxY: number, stay?: { seconds: number; maxSpeed: number }): GoalDef {
  return { id, type: stay ? 'stay' : 'reach', body, zone: { shape: 'box', minX, minY, maxX, maxY }, ...(stay ?? {}) };
}

/** A loose piece of scenery the puzzle is about: it moves, but the player cannot erase or reshape it. */
export function cargo(id: string, x: number, y: number, hw: number, hh: number, angle = 0, material = 'wood', props: BodyDef['props'] = {}): BodyDef {
  return { id, kind: 'dynamic', material, color: '#c9803d', locked: true, shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle }, props };
}

export function scene(bodies: BodyDef[], goals: GoalDef[], joints: JointDef[] = [], bounds = { minX: -16, minY: -6, maxX: 16, maxY: 14 }): SceneDoc {
  const doc = emptyScene();
  doc.world.bounds = bounds;
  doc.bodies = bodies;
  doc.goals = goals;
  doc.joints = joints;
  return doc;
}

// ---- Pieces a player draws (built by the same code as the drawing tools) ----

let n = 0;
let jn = 0;
const sid = () => `s${++n}`;
const jid = () => `sj${++jn}`;
/** Start numbering a solution's pieces. Parts made by the helpers below are collected automatically. */
let parts: JointDef[] = [];
let written: AutoRule[] = [];
export function pieces(make: () => BodyDef[]): () => Build {
  return () => {
    n = 0;
    jn = 0;
    parts = [];
    written = [];
    const bodies = make();
    return { bodies, joints: parts, ...(written.length ? { rules: written } : {}) };
  };
}

/** A rule the player writes: WHEN this THEN wait THEN that. */
export function rule(when: AutoRule['when'], then: AutoRule['then'], signal: number, wait = 0, more: Pick<AutoRule, 'join' | 'also'> = {}): void {
  written.push({ id: `sr${written.length + 1}`, when, ...more, wait, then, signal });
}

export const plank = (a: Vec, b: Vec, material = 'wood', thickness = 0.16): BodyDef => fromResult(makeLine(a, b, thickness), sid(), { kind: 'dynamic', material });
export const box = (a: Vec, b: Vec, material = 'wood'): BodyDef => fromResult(makeRect(a, b), sid(), { kind: 'dynamic', material });
export const disc = (c: Vec, r: number, material = 'wood'): BodyDef => fromResult(makeCircle(c, [c[0] + r, c[1]]), sid(), { kind: 'dynamic', material });
export const solid = (points: Vec[], material = 'wood'): BodyDef => fromResult(makePolygon(points, 0.16), sid(), { kind: 'dynamic', material });

const idOf = (b: BodyDef | string | null) => (b === null || typeof b === 'string' ? b : b.id);
type Ref = BodyDef | string;
/** A pin: `a` turns about a point on `b`, or on the background when `b` is null. */
export function pin(a: Ref, b: Ref | null, at: Vec): void {
  parts.push({ id: jid(), type: 'revolute', a: idOf(a)!, b: idOf(b), anchor: at });
}
export function motor(a: Ref, b: Ref | null, at: Vec, speed: number, torque = MOTOR_TORQUE): void {
  parts.push({ id: jid(), type: 'revolute', a: idOf(a)!, b: idOf(b), anchor: at, params: { motor: true, motorSpeed: speed, maxTorque: torque } });
}
export function glue(a: Ref, b: Ref | null, at: Vec): void {
  parts.push({ id: jid(), type: 'weld', a: idOf(a)!, b: idOf(b), anchor: at });
}
export function spring(a: Ref, at: Vec, b: Ref | null, to: Vec, stiffness?: number): void {
  parts.push({ id: jid(), type: 'spring', a: idOf(a)!, b: idOf(b), anchor: at, anchorB: to, ...(stiffness ? { params: { stiffness } } : {}) });
}
export function rope(a: Ref, at: Vec, b: Ref | null, to: Vec): void {
  parts.push({ id: jid(), type: 'rope', a: idOf(a)!, b: idOf(b), anchor: at, anchorB: to });
}
/** A slider: `a` moves along the track from `from` to `to`, laid on `b` or the background. With a speed it is driven: pushing one way, or back and forth as a piston. */
export function slider(a: Ref, from: Vec, b: Ref | null, to: Vec, drive?: { speed: number; piston?: boolean; waitFor?: number }): void {
  parts.push({ id: jid(), type: 'slider', a: idOf(a)!, b: idOf(b), anchor: from, anchorB: to, ...(drive ? { params: { motor: true, motorSpeed: drive.speed, ...(drive.piston ? { piston: true } : {}), ...(drive.waitFor === undefined ? {} : { waitFor: drive.waitFor }) } } : {}) });
}
/** A pulley: a rope from `a` up over a wheel and down to `b`. */
export function pulley(a: Ref, at: Vec, wheelAt: Vec, b: Ref, to: Vec): void {
  parts.push({ id: jid(), type: 'pulley', a: idOf(a)!, b: idOf(b), anchor: at, anchorB: to, params: { wheel: wheelAt } });
}
/** What the Gear tool makes: a toothed wheel on its own pin, on `on` or on the background. */
export function gear(c: Vec, r: number, on: Ref | null = null, material = 'wood'): BodyDef {
  const g: BodyDef = { ...disc(c, r, material), props: { role: 'gear' } };
  pin(g, on, c);
  return g;
}

/** A wheel drawn on top of something: a disc pinned at its centre. */
export function wheel(c: Vec, r: number, on: Ref, material = 'wood', speed?: number): BodyDef {
  const w = disc(c, r, material);
  if (speed === undefined) pin(w, on, c);
  else motor(w, on, c, speed);
  return w;
}

/** What the Motor tool makes. */
export const MOTOR_SPEED = 5;
export const MOTOR_TORQUE = 60;

/** A round character or special object: a physical ball with a face drawn on it. */
export function creature(id: string, look: string, x: number, y: number, r: number, color: string, props: BodyDef['props'] = {}): BodyDef {
  return { id, kind: 'dynamic', material: 'wood', color, locked: true, look, shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 }, props };
}

/** A goal that at least `count` different kinds of thing happen in the run. */
export function chainGoal(count: number): GoalDef {
  return { id: 'chain', type: 'events', body: MINE, count, zone: { shape: 'circle', x: 0, y: 0, r: 0 } };
}

/** Give a piece a special behaviour. */
export function special(body: BodyDef, role: Role, o: { signal?: number; dir?: number; seconds?: number; kick?: number } = {}): BodyDef {
  return { ...body, props: { ...body.props, role, ...o } };
}

/** Make a drawn piece fixed in place. */
export const fixed = (body: BodyDef): BodyDef => ({ ...body, kind: 'fixed' });
