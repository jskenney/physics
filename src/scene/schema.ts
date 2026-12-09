/**
 * The scene document: the single source of truth for a construction.
 * Build mode edits it; the physics world is always derived from it.
 * Plain JSON, versioned, so saves survive future changes.
 */

export const SCHEMA_VERSION = 1;

export type Vec = [number, number];

export type BodyKind = 'dynamic' | 'fixed' | 'decor';

/** Collision shapes, in body-local coordinates (metres, y up). */
export type ShapeDef =
  | { type: 'circle'; r: number; c?: Vec }
  | { type: 'box'; hw: number; hh: number; c?: Vec; angle?: number }
  /** Convex polygon, counter-clockwise. */
  | { type: 'polygon'; points: Vec[] }
  /** Open thick line: a ramp, track or hook. */
  | { type: 'polyline'; points: Vec[]; thickness: number };

export interface Pose {
  x: number;
  y: number;
  angle: number;
}

/** The drawing as the player made it, kept for rendering. Body-local. */
export interface StrokeDef {
  points: Vec[];
  width: number;
  closed: boolean;
}

/**
 * A special way for a drawing to behave, on top of being an object:
 * - trampoline: very bouncy.
 * - conveyor: its surface carries along whatever touches it.
 * - oneway: things moving the way of its arrow pass through; anything else is stopped.
 * - launcher: kicks whatever touches it the way of its arrow.
 * - trapdoor: held still until its signal comes on, then let go.
 * - switch: turns its signal on when a moving thing touches it.
 * - sensor: not solid; turns its signal on when a moving thing is inside it.
 * - timer: turns its signal on a set time after Play.
 * - hazard: an attempt fails if the thing that must reach the goal touches it.
 * - fan: blows whatever is in front of it along its arrow; light things most.
 * - thruster: pushes itself along its arrow, and whatever it is joined to with it.
 * - magnet: pulls steel towards it.
 * - water: not solid; things in it are buoyed up and slowed. Light materials float, heavy ones sink.
 * - planet: pulls everything towards its middle, harder the closer it is. Bigger ones pull further.
 * - heater: warms what is near it, so ice close by melts faster, even on a freezing page.
 * - liquid: loose water. Not a body: at Play the drawing is filled with drops that pour, slosh and find their own level.
 * - tap: pours loose water along its arrow.
 * - gear: a wheel with teeth. Two gears that touch, each turning on its own pin, turn each other.
 */
export type Role = 'trampoline' | 'conveyor' | 'oneway' | 'launcher' | 'trapdoor' | 'switch' | 'sensor' | 'timer' | 'hazard' | 'fan' | 'thruster' | 'magnet' | 'water' | 'gear' | 'planet' | 'heater' | 'liquid' | 'tap' | 'fire' | 'smoke' | 'fog' | 'electromagnet';
export const ROLES: Role[] = ['trampoline', 'conveyor', 'oneway', 'launcher', 'trapdoor', 'switch', 'sensor', 'timer', 'hazard', 'fan', 'thruster', 'magnet', 'water', 'gear', 'planet', 'heater', 'liquid', 'tap', 'fire', 'smoke', 'fog', 'electromagnet'];
/** How many separate signals there are. A signal, once on, stays on until Reset. */
export const SIGNALS = 4;

export interface BodyProps {
  role?: Role;
  /**
   * Which signal a switch, sensor or timer turns on, or a trapdoor waits for (0..SIGNALS-1).
   * On a fan, thruster, magnet or heater: it works only while this signal is on (unset: always).
   */
  signal?: number;
  /** Which way an arrow points, in quarter turns from the body's own "right" (0..3). Conveyors use 0 or 2. */
  dir?: number;
  /** Timers: how long after Play. */
  seconds?: number;
  /** Ice only: kept cold, so it never melts. */
  cold?: boolean;
  /** Launchers: how fast they send things off (m/s). Unset: the usual hard kick. */
  kick?: number;
  density?: number;
  friction?: number;
  restitution?: number;
  /** Continuous collision for small fast bodies such as marbles. */
  bullet?: boolean;
  /** Extra resistance to moving and spinning (per second), for things that should not roll like marbles. */
  drag?: number;
  /**
   * The hardest knock the body survives, as a sudden change of speed (m/s); anything harder breaks
   * it into pieces. Overrides the material's own strength; 0 means unbreakable.
   */
  strength?: number;
}

export interface BodyDef {
  id: string;
  kind: BodyKind;
  material: string;
  shapes: ShapeDef[];
  pose: Pose;
  color?: string;
  /** Part of the scenery: cannot be selected, moved or erased while playing. */
  locked?: boolean;
  stroke?: StrokeDef;
  props?: BodyProps;
  /** A character or special object drawn over the body's shape (an animal, an egg). Looks only. */
  look?: string;
}

/**
 * A pin lets two things turn about a point; glue fixes them; springs and ropes join two separate points.
 * A pulley is a rope from `a` up over a wheel on the background and down to `b`: when one end rises the other falls.
 * A slider lets `a` move only along a straight track, from `anchor` to `anchorB`, laid on `b` or on the background.
 */
export type JointType = 'revolute' | 'weld' | 'spring' | 'rope' | 'pulley' | 'slider';
export const JOINT_TYPES: JointType[] = ['revolute', 'weld', 'spring', 'rope', 'pulley', 'slider'];

export interface JointDef {
  id: string;
  type: JointType;
  a: string;
  /** Second body, or null to join to the background. */
  b: string | null;
  /** World-space anchor at the build pose (on body a, for springs and ropes). */
  anchor: Vec;
  /** Part of the scenery: cannot be erased. */
  locked?: boolean;
  /** Springs and ropes only: the other end, on body b or the background. */
  anchorB?: Vec;
  params?: {
    motor?: boolean;
    /** Pins: radians per second, positive is counter-clockwise. Sliders: metres per second, positive is towards the far end. */
    motorSpeed?: number;
    maxTorque?: number;
    /** Motors and driven sliders: work only while this signal is on. */
    waitFor?: number;
    /** Driven sliders: go to the end and come back, over and over (a piston). Otherwise they push one way and hold. */
    piston?: boolean;
    /** Pulleys: where the wheel is. It is fixed to the background. */
    wheel?: Vec;
    /** Springs: how stiff, as a bounce rate in Hz, and how quickly the bouncing dies away (0..1). */
    stiffness?: number;
    damping?: number;
  };
}

export type ZoneDef = { shape: 'circle'; x: number; y: number; r: number } | { shape: 'box'; minX: number; minY: number; maxX: number; maxY: number };

/**
 * Something the player must make happen, judged from the real physics state.
 * - reach: the body touches the zone (a star). Stays collected for the run.
 * - stay: the body's centre is inside the zone, moving no faster than
 *   maxSpeed, for `seconds` in a row (a cup, a parking spot).
 */
export interface GoalDef {
  id: string;
  /** 'events': at least `count` different kinds of thing must happen in the run; its zone is not used. */
  type: 'reach' | 'stay' | 'events';
  count?: number;
  /** The body that must get there, or MINE for "anything the player made". */
  body: string;
  zone: ZoneDef;
  seconds?: number;
  maxSpeed?: number;
  /** The hardest knock (sudden change of speed, m/s) the body may take on the way. A harder one fails the attempt. */
  gentle?: number;
}

/** A goal's body when the goal is about whatever the player builds. */
export const MINE = '@mine';

export interface WorldDef {
  gravity: Vec;
  /** A steady wind across the whole page: how hard it blows to the right (negative: to the left). Unset: still air. */
  wind?: number;
  /** How warm the page is, in degrees Fahrenheit. Unset: an ordinary room, 66 °F. Ice melts above 32 °F, faster the warmer it is. */
  temperature?: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  theme: string;
}

/** What an automation rule waits for: a signal being on or off, or its switches and sensors having been set off a number of times. */
export type AutoTrigger = { on: number } | { off: number } | { count: number; times: number };
export const AUTO_WAITS = [0, 1, 2, 3, 5] as const;
export const AUTO_TIMES = [2, 3, 5] as const;
export const AUTO_ACTIONS = ['on', 'off', 'toggle', 'reverse'] as const;
export const MAX_RULES = 8;

/**
 * "WHEN this THEN wait THEN that." A rule acts once each time its condition becomes true.
 * - on / off / toggle: change the signal, which starts and stops everything that works on it.
 * - reverse: turn round the motors and pistons that work on the signal.
 */
export interface AutoRule {
  id: string;
  when: AutoTrigger;
  /** A second condition and how it is joined to the first. */
  join?: 'and' | 'or';
  also?: AutoTrigger;
  /** Seconds between the condition coming true and the action. */
  wait: number;
  then: (typeof AUTO_ACTIONS)[number];
  signal: number;
  /** Part of a level: the player cannot change it. */
  locked?: boolean;
}

export interface SceneDoc {
  schema: number;
  world: WorldDef;
  bodies: BodyDef[];
  joints: JointDef[];
  /** Reserved for later milestones; kept in the format from the start. */
  parts: unknown[];
  goals: GoalDef[];
  rules: Record<string, unknown>;
  /** Automation rules, if there are any. */
  automation?: AutoRule[];
}

export function emptyScene(): SceneDoc {
  return {
    schema: SCHEMA_VERSION,
    world: {
      gravity: [0, -9.8],
      bounds: { minX: -40, minY: -20, maxX: 40, maxY: 40 },
      theme: 'sketchbook',
    },
    bodies: [],
    joints: [],
    parts: [],
    goals: [],
    rules: {},
  };
}

export class SceneError extends Error {}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec = (v: unknown): v is Vec => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]);

function checkShape(s: ShapeDef, where: string): void {
  switch (s.type) {
    case 'circle':
      if (!isNum(s.r) || s.r <= 0) throw new SceneError(`${where}: circle needs a positive radius`);
      return;
    case 'box':
      if (!isNum(s.hw) || !isNum(s.hh) || s.hw <= 0 || s.hh <= 0)
        throw new SceneError(`${where}: box needs positive half-sizes`);
      return;
    case 'polygon':
      if (!Array.isArray(s.points) || s.points.length < 3 || !s.points.every(isVec))
        throw new SceneError(`${where}: polygon needs at least 3 points`);
      return;
    case 'polyline':
      if (!Array.isArray(s.points) || s.points.length < 2 || !s.points.every(isVec))
        throw new SceneError(`${where}: polyline needs at least 2 points`);
      if (!isNum(s.thickness) || s.thickness <= 0)
        throw new SceneError(`${where}: polyline needs a positive thickness`);
      return;
    default:
      throw new SceneError(`${where}: unknown shape type`);
  }
}

/** Throws SceneError if the document is not a well-formed current-version scene. */
export function validateScene(doc: SceneDoc): SceneDoc {
  if (doc.schema !== SCHEMA_VERSION) throw new SceneError(`unsupported schema ${String(doc.schema)}`);
  if (!doc.world || !isVec(doc.world.gravity)) throw new SceneError('world.gravity missing');
  if (doc.world.wind !== undefined && !(isNum(doc.world.wind) && Math.abs(doc.world.wind) <= 5)) throw new SceneError('bad wind');
  if (doc.world.temperature !== undefined && !(isNum(doc.world.temperature) && doc.world.temperature >= -60 && doc.world.temperature <= 250)) throw new SceneError('bad temperature');
  if (!Array.isArray(doc.bodies) || !Array.isArray(doc.joints)) throw new SceneError('bodies/joints missing');
  const ids = new Set<string>();
  for (const b of doc.bodies) {
    if (typeof b.id !== 'string' || b.id === '') throw new SceneError('body without id');
    if (ids.has(b.id)) throw new SceneError(`duplicate body id ${b.id}`);
    ids.add(b.id);
    if (!['dynamic', 'fixed', 'decor'].includes(b.kind)) throw new SceneError(`${b.id}: bad kind`);
    if (!b.pose || !isNum(b.pose.x) || !isNum(b.pose.y) || !isNum(b.pose.angle))
      throw new SceneError(`${b.id}: bad pose`);
    if (!Array.isArray(b.shapes) || b.shapes.length === 0) throw new SceneError(`${b.id}: no shapes`);
    b.shapes.forEach((s, i) => checkShape(s, `${b.id}.shapes[${i}]`));
    if (b.look !== undefined && typeof b.look !== 'string') throw new SceneError(`${b.id}: bad look`);
    if (b.props?.cold !== undefined && typeof b.props.cold !== 'boolean') throw new SceneError(`${b.id}: bad cold`);
    if (b.props?.role !== undefined && !ROLES.includes(b.props.role)) throw new SceneError(`${b.id}: unknown role`);
    for (const key of ['signal', 'dir'] as const) {
      const v = b.props?.[key];
      if (v !== undefined && !(Number.isInteger(v) && v >= 0 && v < SIGNALS)) throw new SceneError(`${b.id}: bad ${key}`);
    }
    for (const key of ['strength', 'drag', 'seconds', 'kick'] as const) {
      const v = b.props?.[key];
      if (v !== undefined && !(isNum(v) && v >= 0)) throw new SceneError(`${b.id}: bad ${key}`);
    }
  }
  const jointIds = new Set<string>();
  for (const j of doc.joints) {
    if (jointIds.has(j.id)) throw new SceneError(`duplicate joint id ${j.id}`);
    jointIds.add(j.id);
    if (!ids.has(j.a)) throw new SceneError(`${j.id}: unknown body ${j.a}`);
    if (j.b !== null && !ids.has(j.b)) throw new SceneError(`${j.id}: unknown body ${String(j.b)}`);
    if (!isVec(j.anchor)) throw new SceneError(`${j.id}: bad anchor`);
    if (!JOINT_TYPES.includes(j.type)) throw new SceneError(`${j.id}: unknown joint type`);
    if (j.type !== 'revolute' && j.type !== 'weld' && !isVec(j.anchorB)) throw new SceneError(`${j.id}: needs two ends`);
    if (j.type === 'pulley' && (j.b === null || !isVec(j.params?.wheel))) throw new SceneError(`${j.id}: a pulley needs two things and a wheel`);
    if (j.type === 'slider' && Math.hypot(j.anchorB![0] - j.anchor[0], j.anchorB![1] - j.anchor[1]) < 0.05) throw new SceneError(`${j.id}: track too short`);
    if (j.a === j.b) throw new SceneError(`${j.id}: joins a body to itself`);
    const w = j.params?.waitFor;
    if (w !== undefined && !(Number.isInteger(w) && w >= 0 && w < SIGNALS)) throw new SceneError(`${j.id}: bad signal`);
  }
  if (doc.automation !== undefined) {
    if (!Array.isArray(doc.automation) || doc.automation.length > MAX_RULES) throw new SceneError('bad automation');
    const isSignal = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SIGNALS;
    const isTrigger = (t: AutoTrigger | undefined) => !!t && typeof t === 'object' && ('on' in t ? isSignal(t.on) : 'off' in t ? isSignal(t.off) : isSignal(t.count) && Number.isInteger(t.times) && t.times >= 1 && t.times <= 99);
    const seen = new Set<string>();
    for (const r of doc.automation) {
      if (!r || typeof r.id !== 'string' || seen.has(r.id)) throw new SceneError('rule without its own id');
      seen.add(r.id);
      if (!isTrigger(r.when) || (r.join !== undefined && (!['and', 'or'].includes(r.join) || !isTrigger(r.also)))) throw new SceneError(`rule ${r.id}: bad condition`);
      if (!(isNum(r.wait) && r.wait >= 0 && r.wait <= 60) || !AUTO_ACTIONS.includes(r.then) || !isSignal(r.signal)) throw new SceneError(`rule ${r.id}: bad action`);
    }
  }
  if (!Array.isArray(doc.goals)) throw new SceneError('goals missing');
  for (const g of doc.goals) {
    if (g.type === 'events') {
      if (!(Number.isInteger(g.count) && g.count! > 0)) throw new SceneError(`goal ${String(g.id)}: bad count`);
      continue;
    }
    if (g.type !== 'reach' && g.type !== 'stay') throw new SceneError(`goal ${String(g.id)}: unknown type`);
    if (g.body !== MINE && !ids.has(g.body)) throw new SceneError(`goal ${g.id}: unknown body ${g.body}`);
    if (g.gentle !== undefined && !(isNum(g.gentle) && g.gentle > 0)) throw new SceneError(`goal ${g.id}: bad gentle limit`);
    const z = g.zone;
    const nums = z?.shape === 'circle' ? [z.x, z.y, z.r] : z?.shape === 'box' ? [z.minX, z.minY, z.maxX, z.maxY] : [Number.NaN];
    if (!nums.every(isNum)) throw new SceneError(`goal ${g.id}: bad zone`);
  }
  return doc;
}

/** Upgrades older documents step by step. Only version 1 exists so far. */
export function migrateScene(raw: unknown): SceneDoc {
  if (typeof raw !== 'object' || raw === null) throw new SceneError('not a scene document');
  const doc = raw as SceneDoc;
  if (!isNum(doc.schema)) throw new SceneError('missing schema version');
  if (doc.schema > SCHEMA_VERSION) throw new SceneError('this scene was made by a newer version of the game');
  return validateScene(doc);
}

export function serializeScene(doc: SceneDoc): string {
  return JSON.stringify(validateScene(doc));
}

export function parseScene(json: string): SceneDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new SceneError('not valid JSON');
  }
  return migrateScene(raw);
}

export function cloneScene(doc: SceneDoc): SceneDoc {
  return structuredClone(doc);
}
