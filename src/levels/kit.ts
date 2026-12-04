import type { ToolId } from '../core/settings';
import { makeCircle, makeLine, makePolygon, makeRect, type StrokeResult } from '../drawing/stroke';
import { emptyScene, type BodyDef, type GoalDef, type SceneDoc, type Vec } from '../scene/schema';

export interface Solution {
  name: string;
  /** The objects a player would draw, in drawing order. */
  bodies: () => BodyDef[];
}

export interface LevelDef {
  id: string;
  world: number;
  number: number;
  title: string;
  /** One short sentence shown while playing. */
  goal: string;
  scene: () => SceneDoc;
  rules: { tools: ToolId[]; materials: string[] };
  /** A gentle nudge in words. The sketch and worked example come from the first solution. */
  hint: string;
  /** At least two materially different ways to solve it, used by tests and by hints. */
  solutions: Solution[];
}

export const BALL = 'ball';
export const BALL_RADIUS = 0.3;
export const BALL_COLOR = '#d2553f';
export const ALL_DRAW_TOOLS: ToolId[] = ['crayon', 'line', 'rect', 'circle', 'polygon', 'select', 'eraser'];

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

export function scene(bodies: BodyDef[], goals: GoalDef[], bounds = { minX: -16, minY: -6, maxX: 16, maxY: 14 }): SceneDoc {
  const doc = emptyScene();
  doc.world.bounds = bounds;
  doc.bodies = bodies;
  doc.goals = goals;
  return doc;
}

// ---- Pieces a player draws (built by the same code as the drawing tools) ----

let n = 0;
const sid = () => `s${++n}`;
/** Start numbering a solution's pieces. */
export function pieces(make: () => BodyDef[]): () => BodyDef[] {
  return () => {
    n = 0;
    return make();
  };
}

export const plank = (a: Vec, b: Vec, material = 'wood', thickness = 0.16): BodyDef => fromResult(makeLine(a, b, thickness), sid(), { kind: 'dynamic', material });
export const box = (a: Vec, b: Vec, material = 'wood'): BodyDef => fromResult(makeRect(a, b), sid(), { kind: 'dynamic', material });
export const disc = (c: Vec, r: number, material = 'wood'): BodyDef => fromResult(makeCircle(c, [c[0] + r, c[1]]), sid(), { kind: 'dynamic', material });
export const solid = (points: Vec[], material = 'wood'): BodyDef => fromResult(makePolygon(points, 0.16), sid(), { kind: 'dynamic', material });
