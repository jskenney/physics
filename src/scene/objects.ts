import type { ObjectId } from '../core/settings';
import type { BodyDef, BodyKind, BodyProps, ShapeDef, Vec } from './schema';

/**
 * Ready-made objects. Each is a real thing with its own shape and size, not a drawing with a
 * behaviour painted on: a fan is a fan. They are made pointing along +x and turned to aim.
 *
 * - `aim`: dragging while placing it points it that way; `rest` is the way it points after a plain click.
 * - `long`: dragging stretches it from one end to the other.
 * - `grow`: dragging out from the middle sets how big it is.
 */
export interface ObjectSpec {
  material: string;
  kind: BodyKind;
  /** Half its length (along the way it points) and half its thickness, in metres; or a radius. */
  hw: number;
  hh: number;
  round?: boolean;
  how: 'aim' | 'long' | 'grow' | 'put';
  /** The angle it lies at after a plain click. */
  rest?: number;
  /** For a long one, the least and most it can be stretched to (whole length). */
  span?: [number, number];
}

const UP = Math.PI / 2;

export const OBJECTS: Record<ObjectId, ObjectSpec> = {
  fan: { material: 'steel', kind: 'fixed', hw: 0.3, hh: 0.6, how: 'aim' },
  thruster: { material: 'wood', kind: 'dynamic', hw: 0.45, hh: 0.3, how: 'aim', rest: UP },
  launcher: { material: 'steel', kind: 'fixed', hw: 0.3, hh: 0.45, how: 'aim', rest: UP },
  tap: { material: 'steel', kind: 'fixed', hw: 0.3, hh: 0.25, how: 'aim', rest: -UP },
  oneway: { material: 'wood', kind: 'fixed', hw: 0.12, hh: 0.7, how: 'aim' },
  trampoline: { material: 'rubber', kind: 'fixed', hw: 1, hh: 0.15, how: 'long', span: [0.8, 6] },
  conveyor: { material: 'rubber', kind: 'fixed', hw: 1.5, hh: 0.18, how: 'long', span: [1, 12] },
  trapdoor: { material: 'wood', kind: 'dynamic', hw: 1, hh: 0.1, how: 'long', span: [0.6, 6] },
  hazard: { material: 'stone', kind: 'fixed', hw: 0.75, hh: 0.15, how: 'long', span: [0.5, 8] },
  sensor: { material: 'glass', kind: 'fixed', hw: 0.75, hh: 0.15, how: 'long', rest: UP, span: [0.5, 6] },
  switch: { material: 'steel', kind: 'fixed', hw: 0.4, hh: 0.15, how: 'put' },
  timer: { material: 'steel', kind: 'fixed', hw: 0.4, hh: 0.4, round: true, how: 'put' },
  magnet: { material: 'steel', kind: 'fixed', hw: 0.4, hh: 0.4, how: 'put' },
  electromagnet: { material: 'steel', kind: 'fixed', hw: 0.5, hh: 0.3, how: 'put' },
  heater: { material: 'steel', kind: 'fixed', hw: 0.5, hh: 0.35, how: 'put' },
  planet: { material: 'stone', kind: 'fixed', hw: 0.6, hh: 0.6, round: true, how: 'grow', span: [0.3, 2.5] },
};

/** A drag shorter than this is a click. */
export const OBJECT_DRAG = 0.25;

export interface ObjectOptions {
  kind?: BodyKind;
  props?: Pick<BodyProps, 'signal' | 'seconds' | 'kick'>;
}

/**
 * The object you get by pressing at `a` and letting go at `b` (the same point for a click).
 * Its arrow, if it has one, runs along its own +x, so turning the object turns the arrow.
 */
export function makeObject(id: string, what: ObjectId, a: Vec, b: Vec = a, o: ObjectOptions = {}): BodyDef {
  const spec = OBJECTS[what];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const pull = Math.hypot(dx, dy);
  const dragged = pull >= OBJECT_DRAG;
  let at: Vec = a;
  let angle = spec.rest ?? 0;
  let back = false;
  let shape: ShapeDef = spec.round ? { type: 'circle', r: spec.hw } : { type: 'box', hw: spec.hw, hh: spec.hh };
  if (spec.how === 'aim' && dragged) angle = Math.atan2(dy, dx);
  else if (spec.how === 'long' && dragged) {
    const [least, most] = spec.span!;
    const len = Math.min(most, Math.max(least, pull));
    angle = Math.atan2(dy, dx);
    at = [a[0] + (Math.cos(angle) * len) / 2, a[1] + (Math.sin(angle) * len) / 2];
    // Keep it the right way up: a trampoline dragged right-to-left is still a trampoline, not one on its back.
    if (Math.cos(angle) < -1e-9) {
      angle += Math.PI;
      back = true;
    }
    shape = { type: 'box', hw: len / 2, hh: spec.hh };
  } else if (spec.how === 'grow' && dragged) {
    const [least, most] = spec.span!;
    shape = { type: 'circle', r: Math.min(most, Math.max(least, pull)) };
  } else if (spec.how === 'put') at = b;
  const arrow = spec.how === 'aim' || what === 'conveyor';
  return {
    id,
    kind: o.kind ?? spec.kind,
    material: spec.material,
    shapes: [shape],
    pose: { x: at[0], y: at[1], angle: Math.atan2(Math.sin(angle), Math.cos(angle)) },
    props: { role: what, ...(arrow ? { dir: back ? 2 : 0 } : {}), ...o.props },
  };
}

/** Whether a body is one whole ready-made object (drawn as the thing itself) and not a drawing that was given a behaviour. */
export function isObject(body: BodyDef): boolean {
  const role = body.props?.role;
  if (!role || !(role in OBJECTS) || body.stroke || body.shapes.length !== 1) return false;
  const s = body.shapes[0]!;
  return (s.type === 'box' || s.type === 'circle') && !s.c && !('angle' in s && s.angle);
}
