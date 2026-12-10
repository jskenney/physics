import { AABB, Box, Chain, Circle, DistanceJoint, GearJoint, Polygon, PrismaticJoint, PulleyJoint, RevoluteJoint, RopeJoint, Vec2, WeldJoint, World, type Body, type Contact, type Shape } from 'planck';
import { isSolidPiece } from '../geometry/decompose';
import { bodyContains } from '../scene/edit';
import { getMaterial } from '../materials/registry';
import { bodyBounds } from '../scene/edit';
import { SIGNALS, type AutoRule, type AutoTrigger, type BodyDef, type SceneDoc, type ShapeDef } from '../scene/schema';
import type { BodyState, Force, PartEvent, PhysicsWorld } from './adapter';
import { polylineOutline } from './outline';
import { DROP_AREA, DROP_SPACING, Fluid, MAX_DROPS } from './fluid';
import { burnable, flameWarmth, heaterWarmth, IGNITE_SECONDS, MELT_IN_WATER, MELT_RATE, meltedShape, melts, meltSpeed, ROOM, WET_FRICTION } from './melt';
import { shatter } from './shatter';

/** Most loose pieces from broken things at once; past this, things stop breaking. */
const MAX_FRAGMENTS = 160;

const VELOCITY_ITERATIONS = 8;
const POSITION_ITERATIONS = 3;
/** Spin lost per second by anything touching a surface (rad/s²): makes rolling balls coast to a stop. */
const ROLLING_RESISTANCE = 1;
const SPIN_DAMPING = 0.1;
export const SPRING_HZ = 3;
/**
 * The stiffness of an ordinary spring (N/m): what bounces a 0.4 kg thing three times a second.
 * The stiffness setting scales it by its square, so that setting still reads as bounces a second for that weight.
 */
export const SPRING_K = 0.4 * (2 * Math.PI * SPRING_HZ) ** 2;
/** The engine cannot follow a spring faster than this (bounces a second). */
const SPRING_FASTEST = 20;
export const SPRING_DAMPING = 0.3;
const SLIPPERY = 0.1;
const AIR_RESISTANCE = 0.02;
/** Ropes are chains of short links, so they hang, swing and wrap round things. */
const ROPE_LINK = 0.25;
const ROPE_MAX_LINKS = 48;
const ROPE_HALF_WIDTH = 0.035;
/** Mass per metre: light next to anything it carries, heavy enough to hang properly. */
const ROPE_WEIGHT = 0.01;
const ROPE_FRICTION = 0.05;
/**
 * Rope links touch only the fixed landscape: a rope drapes over a peg or a
 * cliff edge, but never tangles with, or blocks, the things that move.
 */
const FIXED_CATEGORY = 0x4;
const ROPE_CATEGORY = 0x2;

/** How fast a conveyor's surface moves, and how fast a launcher sends things off (m/s). */
export const CONVEYOR_SPEED = 3;
export const LAUNCH_SPEED = 11;
const BOUNCY = 0.92;
/** A launcher does not kick the same thing again for this long. */
const LAUNCH_REST = 0.4;

/**
 * Forces that act at a distance. Wind and fans push on a thing's size, not its weight, so light things
 * are blown about and heavy ones hardly notice. These are game numbers tuned for play.
 */
/** How far a fan blows (m) and how fast the air leaves it (m/s); the stream slows evenly to nothing. */
/** Drawings that are not solid and stay put: things pass through them. */
const AIRY = new Set<string>(['water', 'fire', 'smoke', 'fog']);
/** How many drops of loose water in a drawn fire put it out. */
const DOUSE_DROPS = 4;
/** How fast smoke and fog drift, as a share of the air's speed. */
export const CLOUD_DRIFT = 0.4;
/** In air moving at least this fast (m/s), a flame's heat reaches this many times further downwind, and that many times less far upwind. */
const FLAME_WIND = 3;
export const FLAME_BLOWN = 2.5;

export const FAN_RANGE = 7;
export const FAN_SPEED = 10;
/** How fast the air moves for each unit of steady wind (m/s). */
export const WIND_SPEED = 1.5;
/** Moving air pushes a thing by how much faster the air is going than the thing (N per metre of size per m/s). */
export const AIR_PUSH = 0.5;
/** A thruster's push for each square metre of itself (N), and the most any one thruster gives. */
export const THRUST = 20;
export const MAX_THRUST = 60;
/** How far a magnet reaches (m) and how hard it pulls steel: an acceleration of MAGNET_PULL / distance² (m/s²). */
export const MAGNET_RANGE = 5;
export const MAGNET_PULL = 12;
const MAGNET_NEAR = 0.6;
/** Water weighs 1 on the materials' scale, so wood (0.6) floats and stone (2.6) sinks. It also slows things (per second). */
export const WATER_DENSITY = 1;
const WATER_DRAG = 3;
const SPLASH_SPEED = 1.5;
/**
 * A planet pulls everything towards its middle with an acceleration of PLANET_PULL x its area / distance².
 * For a round planet that is ordinary Earth gravity at its surface, whatever its size; a bigger one reaches further.
 */
export const PLANET_PULL = 9.8 / Math.PI;
/** Further out than where the pull has faded to this (m/s²), a planet is not felt at all. */
const PLANET_FAINT = 0.15;

/** Two gears mesh when their rims are this close to just touching, as a share of their two radii together. */
export const GEAR_MESH = { min: 0.8, max: 1.12 };
/** How hard a driven slider can push (N). */
export const SLIDER_FORCE = 500;
/** A piston turns round this close to either end of its track (m). */
const PISTON_TURN = 0.03;

/** The part of an outline that lies inside a box: its area and the middle of it. */
export function clipToBox(points: [number, number][], box: { minX: number; minY: number; maxX: number; maxY: number }): { area: number; cx: number; cy: number } {
  let poly = points;
  // Cut by each side of the box in turn, keeping what is inside.
  const sides: [0 | 1, number, 1 | -1][] = [[0, box.minX, 1], [0, box.maxX, -1], [1, box.minY, 1], [1, box.maxY, -1]];
  for (const [axis, at, sign] of sides) {
    const next: [number, number][] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      const dp = (p[axis] - at) * sign;
      const dq = (q[axis] - at) * sign;
      if (dp >= 0) next.push(p);
      if (dp >= 0 !== dq >= 0) {
        const t = dp / (dp - dq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    poly = next;
    if (poly.length < 3) return { area: 0, cx: 0, cy: 0 };
  }
  let twice = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const cross = p[0] * q[1] - q[0] * p[1];
    twice += cross;
    cx += (p[0] + q[0]) * cross;
    cy += (p[1] + q[1]) * cross;
  }
  if (Math.abs(twice) < 1e-9) return { area: 0, cx: 0, cy: 0 };
  return { area: Math.abs(twice) / 2, cx: cx / (3 * twice), cy: cy / (3 * twice) };
}

/** How many drops a tap pours each second, and how fast they leave it (m/s). */
export const TAP_RATE = 40;
export const TAP_SPEED = 2.5;
/** A thing counts as wet for this long after water last touched it (s). */
const STAYS_WET = 0.5;
/** How long a thing takes to look dry again once it is out of the water (s). */
/** Half the width of a tap's stream (m): two drops abreast. */
const TAP_HALF = 0.06;
export const DRIES_IN = 8;

interface Box2 {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface Rope {
  a: Body;
  b: Body;
  links: Body[];
}

/**
 * Turns one scene shape into engine shapes.
 *
 * A thick line on a fixed body becomes one outline loop, which rolling bodies
 * cross smoothly. On a moving body it becomes capsules, because outline loops
 * have no mass and cannot collide with each other.
 */
export function toEngineShapes(s: ShapeDef, fixed: boolean): Shape[] {
  switch (s.type) {
    case 'circle':
      return [new Circle(new Vec2(s.c?.[0] ?? 0, s.c?.[1] ?? 0), s.r)];
    case 'box':
      return [new Box(s.hw, s.hh, new Vec2(s.c?.[0] ?? 0, s.c?.[1] ?? 0), s.angle ?? 0)];
    case 'polygon':
      // The engine silently swaps a degenerate polygon for a 2 m box; never let one through.
      if (!isSolidPiece(s.points)) return [];
      return [new Polygon(s.points.map(([x, y]) => new Vec2(x, y)))];
    case 'polyline': {
      if (fixed) {
        const loop = polylineOutline(s.points, s.thickness / 2);
        if (loop.length >= 3) return [new Chain(loop.map(([x, y]) => new Vec2(x, y)), true)];
      }
      const out: Shape[] = [];
      const r = s.thickness / 2;
      for (let i = 0; i < s.points.length; i++) {
        const [x, y] = s.points[i]!;
        // Round every vertex so rolling bodies never catch on a segment join.
        out.push(new Circle(new Vec2(x, y), r));
        const next = s.points[i + 1];
        if (!next) continue;
        const dx = next[0] - x;
        const dy = next[1] - y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-4) continue;
        out.push(new Box(len / 2, r, new Vec2(x + dx / 2, y + dy / 2), Math.atan2(dy, dx)));
      }
      return out;
    }
  }
}

class PlanckWorld implements PhysicsWorld {
  private world: World;
  private bodies = new Map<string, Body>();
  private floor: number;
  private impact = 0;
  private ropes = new Map<string, Rope>();
  private defs = new Map<string, BodyDef>();
  /** Hardest knock (impulse, N·s) each body took in the latest step. */
  private knocks = new Map<Body, number>();
  /** What each body weighs, or would weigh if it were free to move. */
  private weights = new Map<Body, number>();
  private breaks: { id: string; pieces: BodyDef[] }[] = [];
  private fragments = 0;
  private info = new Map<Body, BodyDef>();
  private events: PartEvent[] = [];
  private on: boolean[] = Array.from({ length: SIGNALS }, () => false);
  private time = 0;
  /** How many times each signal's switches, sensors and timers have been set off. */
  private counts: number[] = Array.from({ length: SIGNALS }, () => 0);
  /** Signals whose motors and pistons have been turned round by a rule. */
  private flipped: boolean[] = Array.from({ length: SIGNALS }, () => false);
  /** Trapdoors still held, timers still running, and the motors and sliders that work on a signal. */
  private held: { id: string; body: Body; signal: number }[] = [];
  private timers: { id: string; at: number; signal: number }[] = [];
  private driven: { joint: RevoluteJoint | PrismaticJoint; signal: number; speed: number }[] = [];
  /** Sliders that go back and forth, and which way each is going. */
  private pistons: { joint: PrismaticJoint; speed: number; dir: number; signal: number | null; length: number }[] = [];
  private rules: { def: AutoRule; was: boolean }[] = [];
  private pending: { at: number; def: AutoRule }[] = [];
  /** How many places each switch or sensor is being touched by each thing, so one visit counts once. */
  private touches = new Map<string, number>();
  private gears = new Set<Body>();
  /** Ice that is melting: what it was to begin with, and how far its surface has melted back. */
  private ice: { id: string; body: Body; whole: BodyDef; lost: number; shown: number; area: number; water: number }[] = [];
  /** Loose water. */
  private fluid = new Fluid();
  private taps: { body: Body; def: BodyDef; at: Vec2; owed: number; poured: boolean }[] = [];
  /** When water last touched each thing. */
  private damp = new Map<Body, number>();
  /** When each thing was last in a pool. */
  private soaked = new Map<Body, number>();
  /** Things that have been wholly under a pool's surface since they went in. */
  private dunked = new Set<Body>();
  private seed = 12345;
  /** Things that can catch fire, and how long each has been hot enough to. */
  private tinder: { id: string; body: Body; hot: number }[] = [];
  /** Drawn fires: flames that never burn down, until water puts them out. */
  private blazes: { id: string; body: Body; out: boolean }[] = [];
  /** Smoke and fog, which the air carries along. */
  private clouds: Body[] = [];
  /** Things on fire: what each was when it caught, and how far it has burnt back. */
  private fires: { id: string; body: Body; whole: BodyDef; lost: number; shown: number; rate: number }[] = [];
  private marks: { host: Body; at: Vec2 }[] = [];
  private heaters: { body: Body; def: BodyDef; at: Vec2 }[] = [];
  private temperature: number;
  private melted: { id: string; now: BodyDef | null }[] = [];
  /** Things to do once the engine has finished its step: it must not be changed from inside its own callbacks. */
  private toFire: { signal: number; kind: 'switch' | 'sensor'; id: string; other: string }[] = [];
  /** The body being explained, the forces noted on it during the step in hand, and those of the last whole step. */
  private watched: Body | null = null;
  private kept = false;
  private acting: Force[] = [];
  private felt: Force[] = [];
  private dt = 0;
  private toLaunch: { launcher: Body; other: Body }[] = [];
  private launched = new Map<string, number>();
  /** One-way gates: whether each touch is being let through. */
  private passing = new WeakMap<Contact, boolean>();
  private wind: number;
  private gravity: Vec2;
  /** Things that push or pull from a distance. */
  private fans: { body: Body; def: BodyDef; at: Vec2; half: number }[] = [];
  private thrusters: { body: Body; def: BodyDef; force: number }[] = [];
  private magnets: { body: Body; at: Vec2 }[] = [];
  private waters: { body: Body; id: string; box: Box2 }[] = [];
  private planets: { body: Body; at: Vec2; mu: number }[] = [];
  /** Area of each body (m²), for wind; and of each of its shapes, for floating. */
  private areas = new Map<Body, number>();
  private wet = new Set<Body>();
  /** How much of each wet body was under water at the last step (0..1): moving air only pushes the part above. */
  private under = new Map<Body, number>();
  /** Balls and wheels: the only things rolling resistance is for. */
  private round = new Set<Body>();

  constructor(doc: SceneDoc) {
    this.gravity = new Vec2(doc.world.gravity[0], doc.world.gravity[1]);
    this.wind = doc.world.wind ?? 0;
    this.temperature = doc.world.temperature ?? ROOM;
    this.world = new World({ gravity: this.gravity });
    // A slippery surface stays slippery whatever touches it; otherwise the engine's usual blend applies.
    this.world.on('begin-contact', (c) => {
      const a = c.getFixtureA().getFriction();
      const b = c.getFixtureB().getFriction();
      c.setFriction(Math.min(a, b) < SLIPPERY ? Math.min(a, b) : Math.sqrt(a * b));
      // How hard the two things met, for sound: their closing speed along the contact normal.
      const n = c.getWorldManifold(null)?.normal;
      if (n && !c.getFixtureA().getUserData() && !c.getFixtureB().getUserData()) {
        const va = c.getFixtureA().getBody().getLinearVelocity();
        const vb = c.getFixtureB().getBody().getLinearVelocity();
        this.impact = Math.max(this.impact, Math.abs((va.x - vb.x) * n.x + (va.y - vb.y) * n.y));
      }
      this.touched(c, c.getFixtureA().getBody(), c.getFixtureB().getBody());
      this.touched(c, c.getFixtureB().getBody(), c.getFixtureA().getBody());
    });
    this.world.on('end-contact', (c) => {
      this.passing.delete(c);
      this.parted(c.getFixtureA().getBody(), c.getFixtureB().getBody());
      this.parted(c.getFixtureB().getBody(), c.getFixtureA().getBody());
    });
    // A rope passes freely through the landscape it is tied to.
    this.world.on('pre-solve', (c) => {
      const fa = c.getFixtureA();
      const fb = c.getFixtureB();
      const ra = fa.getUserData() as Rope | null;
      const rb = fb.getUserData() as Rope | null;
      if (ra && (ra.a === fb.getBody() || ra.b === fb.getBody())) c.setEnabled(false);
      if (rb && (rb.a === fa.getBody() || rb.b === fa.getBody())) c.setEnabled(false);
      if (ra || rb) return;
      if (this.fluid.count) this.wetFloor(c);
      // Meshed gears are held together by their teeth, not by rubbing rims.
      if (this.gears.has(fa.getBody()) && this.gears.has(fb.getBody())) return c.setEnabled(false);
      this.special(c, fa.getBody(), fb.getBody(), 1);
      this.special(c, fb.getBody(), fa.getBody(), -1);
    });
    this.world.on('post-solve', (c, impulse) => {
      if (c.getFixtureA().getUserData() || c.getFixtureB().getUserData()) return;
      let hit = 0;
      for (const n of impulse.normalImpulses) hit += n;
      for (const body of [c.getFixtureA().getBody(), c.getFixtureB().getBody()]) {
        if (hit > (this.knocks.get(body) ?? 0)) this.knocks.set(body, hit);
      }
      // For the thing being explained: how hard this touch pressed on it and how hard it rubbed, as forces.
      const w = this.watched;
      if (w && this.dt > 0 && (c.getFixtureA().getBody() === w || c.getFixtureB().getBody() === w)) {
        const first = c.getFixtureA().getBody() === w;
        const side = first ? -1 : 1;
        const wm = c.getWorldManifold(null);
        const n = wm?.normal;
        if (n && wm) {
          const count = Math.max(1, c.getManifold().pointCount);
          const at = { x: 0, y: 0 };
          for (let i = 0; i < count; i++) {
            at.x += (wm.points[i]?.x ?? 0) / count;
            at.y += (wm.points[i]?.y ?? 0) / count;
          }
          let rub = 0;
          for (const t of impulse.tangentImpulses) rub += t;
          const other = this.info.get(first ? c.getFixtureB().getBody() : c.getFixtureA().getBody())?.id;
          this.note(w, 'press', (side * n.x * hit) / this.dt, (side * n.y * hit) / this.dt, other, at);
          if (rub) this.note(w, 'friction', (side * n.y * rub) / this.dt, (side * -n.x * rub) / this.dt, other, at);
        }
      }
    });
    const ground = this.world.createBody();

    this.floor = doc.world.bounds.minY - 20;
    for (const def of doc.bodies) this.add(def);

    /** The pin each gear turns on. */
    const axles = new Map<Body, RevoluteJoint>();
    for (const j of doc.joints) {
      const a = this.bodies.get(j.a);
      const b = j.b === null ? ground : this.bodies.get(j.b);
      if (!a || !b) continue;
      const anchor = new Vec2(j.anchor[0], j.anchor[1]);
      if (j.type === 'slider' && j.anchorB) {
        const dx = j.anchorB[0] - j.anchor[0];
        const dy = j.anchorB[1] - j.anchor[1];
        const length = Math.hypot(dx, dy);
        const speed = j.params?.motor ? (j.params.motorSpeed ?? 0) : 0;
        const waits = j.params?.motor && j.params.waitFor !== undefined;
        const piston = !!j.params?.motor && !!j.params.piston;
        const joint = this.world.createJoint(
          new PrismaticJoint(
            { enableLimit: true, lowerTranslation: 0, upperTranslation: length, enableMotor: j.params?.motor ?? false, motorSpeed: waits ? 0 : speed, maxMotorForce: SLIDER_FORCE, collideConnected: true },
            b,
            a,
            anchor,
            new Vec2(dx / length, dy / length),
          ),
        );
        if (joint && piston) this.pistons.push({ joint, speed: Math.abs(speed), dir: speed < 0 ? -1 : 1, signal: waits ? j.params!.waitFor! : null, length });
        else if (joint && waits) this.driven.push({ joint, signal: j.params!.waitFor!, speed });
        continue;
      }
      if (j.type === 'pulley' && j.anchorB && j.params?.wheel && j.b !== null) {
        const wheel = new Vec2(j.params.wheel[0], j.params.wheel[1]);
        this.world.createJoint(new PulleyJoint({ collideConnected: true }, a, b, wheel, wheel.clone(), anchor, new Vec2(j.anchorB[0], j.anchorB[1]), 1));
        continue;
      }
      if (j.type === 'revolute') {
        // A motor told to wait holds still, like a brake, until its signal comes on.
        const waits = j.params?.motor && j.params.waitFor !== undefined;
        const joint = this.world.createJoint(
          new RevoluteJoint(
            {
              enableMotor: j.params?.motor ?? false,
              motorSpeed: waits ? 0 : (j.params?.motorSpeed ?? 0),
              maxMotorTorque: j.params?.maxTorque ?? 0,
            },
            b,
            a,
            anchor,
          ),
        );
        if (waits && joint) this.driven.push({ joint, signal: j.params!.waitFor!, speed: j.params!.motorSpeed ?? 0 });
        // A gear's axle is the pin through its own middle.
        if (joint && this.gears.has(a) && !axles.has(a) && Vec2.distance(anchor, a.getWorldCenter()) < 0.25 * this.gearRadius(a)) axles.set(a, joint);
      } else if (j.type === 'weld') {
        this.world.createJoint(new WeldJoint({}, b, a, anchor));
      } else if (j.anchorB) {
        const other = new Vec2(j.anchorB[0], j.anchorB[1]);
        const length = Math.max(0.05, Vec2.distance(anchor, other));
        if (j.type === 'spring') {
          // Hooke's law: the spring has a stiffness, so how fast it bounces depends on the weight on it.
          const ma = a.getMass();
          const mb = b.getMass();
          const carried = ma > 0 && mb > 0 ? (ma * mb) / (ma + mb) : Math.max(ma, mb, 1e-3);
          const k = SPRING_K * ((j.params?.stiffness ?? SPRING_HZ) / SPRING_HZ) ** 2;
          this.world.createJoint(new DistanceJoint({ frequencyHz: Math.min(SPRING_FASTEST, Math.sqrt(k / carried) / (2 * Math.PI)), dampingRatio: j.params?.damping ?? SPRING_DAMPING, collideConnected: true }, a, b, anchor, other));
        } else {
          this.world.createJoint(new RopeJoint({ maxLength: length, collideConnected: true, bodyA: a, bodyB: b, localAnchorA: a.getLocalPoint(anchor), localAnchorB: b.getLocalPoint(other) }));
          this.addLinks(j.id, a, b, anchor, other, length);
        }
      }
    }
    // Every pair of gears whose rims meet is geared together: one turn of the small one is part of a turn of the big one, the other way.
    const meshing = [...axles.keys()];
    for (let i = 0; i < meshing.length; i++) {
      for (let k = i + 1; k < meshing.length; k++) {
        const g1 = meshing[i]!;
        const g2 = meshing[k]!;
        const r1 = this.gearRadius(g1);
        const r2 = this.gearRadius(g2);
        const gap = Vec2.distance(g1.getWorldCenter(), g2.getWorldCenter()) / (r1 + r2);
        if (gap < GEAR_MESH.min || gap > GEAR_MESH.max) continue;
        this.world.createJoint(new GearJoint({}, g1, g2, axles.get(g1)!, axles.get(g2)!, r2 / r1));
      }
    }
    this.rules = (doc.automation ?? []).map((def) => ({ def, was: false }));
  }

  private gearRadius(body: Body): number {
    const shape = this.info.get(body)?.shapes[0];
    return shape?.type === 'circle' ? shape.r : 0.3;
  }

  /**
   * Hang a chain of links between the two ends of a rope. The single length
   * limit made alongside keeps the rope from stretching under a heavy load.
   */
  private addLinks(id: string, a: Body, b: Body, from: Vec2, to: Vec2, length: number): void {
    const n = Math.min(ROPE_MAX_LINKS, Math.round(length / ROPE_LINK));
    if (n < 2) return;
    const rope: Rope = { a, b, links: [] };
    const seg = length / n;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const at = (t: number) => new Vec2(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
    let prev = a;
    for (let i = 0; i < n; i++) {
      const link = this.world.createBody({ type: 'dynamic', position: at((i + 0.5) / n), angle, linearDamping: 0.02, angularDamping: 0.1 });
      link.createFixture({
        shape: new Box(seg / 2, ROPE_HALF_WIDTH),
        density: ROPE_WEIGHT / (ROPE_HALF_WIDTH * 2),
        friction: ROPE_FRICTION,
        restitution: 0,
        filterCategoryBits: ROPE_CATEGORY,
        filterMaskBits: FIXED_CATEGORY,
        userData: rope,
      });
      this.world.createJoint(new RevoluteJoint({}, prev, link, at(i / n)));
      rope.links.push(link);
      prev = link;
    }
    this.world.createJoint(new RevoluteJoint({}, prev, b, to));
    this.ropes.set(id, rope);
  }

  /** The way a body's arrow points now. */
  private arrow(body: Body, def: BodyDef): Vec2 {
    const a = body.getAngle() + ((def.props?.dir ?? 0) * Math.PI) / 2;
    return new Vec2(Math.cos(a), Math.sin(a));
  }

  /** Two things have just met: what `self`, if it is a special part, makes of `other`. */
  private touched(c: Contact, self: Body, other: Body): void {
    const def = this.info.get(self);
    const role = def?.props?.role;
    const whom = this.info.get(other);
    if (!def || !role || !whom || !other.isDynamic()) return;
    if (role === 'switch' || role === 'sensor') {
      const key = `${def.id}|${whom.id}`;
      const n = this.touches.get(key) ?? 0;
      this.touches.set(key, n + 1);
      // A thing lying across several parts of a switch is one visit, not several.
      if (n === 0) this.toFire.push({ signal: def.props?.signal ?? 0, kind: role, id: def.id, other: whom.id });
    }
    else if (role === 'launcher') this.toLaunch.push({ launcher: self, other });
    else if (role === 'hazard') this.events.push({ kind: 'hazard', body: def.id, other: whom.id });
    else if (role === 'conveyor') this.events.push({ kind: 'conveyor', body: def.id, other: whom.id });
    else if (role === 'trampoline') {
      const n = c.getWorldManifold(null)?.normal;
      const v = Vec2.sub(other.getLinearVelocity(), self.getLinearVelocity());
      if (n && Math.abs(v.x * n.x + v.y * n.y) > 1.5) this.events.push({ kind: 'bounce', body: def.id, other: whom.id });
    }
  }

  /** Two things have stopped touching. */
  private parted(self: Body, other: Body): void {
    const role = this.info.get(self)?.props?.role;
    if (role !== 'switch' && role !== 'sensor') return;
    const key = `${this.info.get(self)!.id}|${this.info.get(other)?.id}`;
    const n = this.touches.get(key) ?? 0;
    if (n <= 1) this.touches.delete(key);
    else this.touches.set(key, n - 1);
  }

  /** Each step two things stay in touch: conveyors carry, one-way gates decide. `side` is +1 when `self` is the contact's first body. */
  private special(c: Contact, self: Body, other: Body, side: number): void {
    const def = this.info.get(self);
    const role = def?.props?.role;
    if (!def || !role) return;
    if (role === 'conveyor') {
      // The belt runs along the body's own arrow, whichever way up it was drawn or has turned.
      const n = c.getWorldManifold(null)?.normal;
      if (!n) return;
      const d = this.arrow(self, def);
      c.setTangentSpeed(side * CONVEYOR_SPEED * (d.x * n.y - d.y * n.x));
    }
    if (role === 'oneway') {
      let pass = this.passing.get(c);
      if (pass === undefined) {
        const d = this.arrow(self, def);
        const v = Vec2.sub(other.getLinearVelocity(), self.getLinearVelocity());
        pass = v.x * d.x + v.y * d.y > 0.1;
        this.passing.set(c, pass);
        const whom = this.info.get(other);
        if (pass && whom) this.events.push({ kind: 'gate', body: def.id, other: whom.id });
      }
      if (pass) c.setEnabled(false);
    }
  }

  /** A switch, sensor or timer has been set off. */
  private fire(signal: number, kind: 'switch' | 'sensor' | 'timer', id: string, other?: string): void {
    this.counts[signal]!++;
    if (this.on[signal]) return;
    this.events.push({ kind, body: id, ...(other ? { other } : {}) });
    this.setSignal(signal, true);
  }

  /** Turn a signal on or off, and everything that works on it with it. Returns whether that changed anything. */
  private setSignal(signal: number, value: boolean): boolean {
    if (this.on[signal] === value) return false;
    this.on[signal] = value;
    if (value) {
      for (const h of this.held) {
        if (h.signal !== signal) continue;
        h.body.setDynamic();
        this.events.push({ kind: 'trapdoor', body: h.id });
      }
      this.held = this.held.filter((h) => h.signal !== signal);
    }
    this.drive(signal);
    // Whatever was resting must notice that a trapdoor, fan or magnet has changed.
    for (const b of this.bodies.values()) b.setAwake(true);
    return true;
  }

  /** Set the motors and sliders that work on a signal going, stopped or turned round, as the signal now stands. */
  private drive(signal: number): void {
    for (const d of this.driven) {
      if (d.signal !== signal) continue;
      d.joint.setMotorSpeed(this.on[signal] ? d.speed * (this.flipped[signal] ? -1 : 1) : 0);
      d.joint.getBodyA().setAwake(true);
      d.joint.getBodyB().setAwake(true);
    }
  }

  private holds(t: AutoTrigger): boolean {
    if ('on' in t) return this.on[t.on]!;
    if ('off' in t) return !this.on[t.off]!;
    return this.counts[t.count]! >= t.times;
  }

  /** Automation: a rule whose condition has just come true acts after its wait. */
  private runRules(): void {
    for (const r of this.rules) {
      const first = this.holds(r.def.when);
      const now = r.def.join && r.def.also ? (r.def.join === 'and' ? first && this.holds(r.def.also) : first || this.holds(r.def.also)) : first;
      if (now && !r.was) this.pending.push({ at: this.time + r.def.wait, def: r.def });
      r.was = now;
    }
    if (this.pending.length === 0) return;
    const due = this.pending.filter((p) => this.time >= p.at - 1e-9);
    this.pending = this.pending.filter((p) => this.time < p.at - 1e-9);
    for (const { def } of due) {
      const s = def.signal;
      let acted: boolean;
      if (def.then === 'reverse') {
        this.flipped[s] = !this.flipped[s];
        this.drive(s);
        let any = this.driven.some((d) => d.signal === s);
        for (const p of this.pistons) {
          if (p.signal !== s) continue;
          p.dir = -p.dir;
          any = true;
        }
        acted = any;
      } else acted = this.setSignal(s, def.then === 'toggle' ? !this.on[s] : def.then === 'on');
      if (acted) this.events.push({ kind: 'rule', body: def.id });
    }
  }

  /** Pistons run to the end of their track and come back; one working on a signal rests while it is off. */
  private runPistons(): void {
    for (const p of this.pistons) {
      const at = p.joint.getJointTranslation();
      if (at >= p.length - PISTON_TURN) p.dir = -1;
      else if (at <= PISTON_TURN) p.dir = 1;
      const going = p.signal === null || this.on[p.signal];
      p.joint.setMotorSpeed(going ? p.dir * p.speed : 0);
      if (going) {
        p.joint.getBodyA().setAwake(true);
        p.joint.getBodyB().setAwake(true);
      }
    }
  }

  /** What the special parts asked for during the engine's step. */
  private afterStep(dt: number): void {
    this.time += dt;
    for (const f of this.toFire) this.fire(f.signal, f.kind, f.id, f.other);
    this.toFire = [];
    for (const t of this.timers) if (this.time >= t.at - 1e-9) this.fire(t.signal, 'timer', t.id);
    this.timers = this.timers.filter((t) => this.time < t.at - 1e-9);
    this.runRules();
    for (const { launcher, other } of this.toLaunch) {
      const def = this.info.get(launcher);
      const whom = this.info.get(other);
      if (!def || !whom || !other.isDynamic()) continue;
      const key = `${def.id}|${whom.id}`;
      if (this.time - (this.launched.get(key) ?? -9) < LAUNCH_REST) continue;
      this.launched.set(key, this.time);
      const d = this.arrow(launcher, def);
      const v = other.getLinearVelocity();
      const along = v.x * d.x + v.y * d.y;
      other.setAwake(true);
      const speed = def.props?.kick ?? LAUNCH_SPEED;
      other.setLinearVelocity(new Vec2(v.x + (speed - along) * d.x, v.y + (speed - along) * d.y));
      this.events.push({ kind: 'launch', body: def.id, other: whom.id });
    }
    this.toLaunch = [];
  }

  takeEvents(): PartEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  signals(): boolean[] {
    return [...this.on];
  }

  /** Give a body the shapes its definition has, in place of any it had. Returns its area. */
  private shape(body: Body, def: BodyDef): number {
    for (let f = body.getFixtureList(); f; ) {
      const next = f.getNext();
      body.destroyFixture(f);
      f = next;
    }
    const mat = getMaterial(def.material);
    const role = def.props?.role;
    let weight = 0;
    let area = 0;
    const md = { mass: 0, center: new Vec2(), I: 0 };
    for (const s of def.shapes) {
      for (const shape of toEngineShapes(s, def.kind === 'fixed')) {
        shape.computeMass(md, def.props?.density ?? mat.density);
        weight += md.mass;
        shape.computeMass(md, 1);
        area += md.mass;
        body.createFixture({
          shape,
          density: def.props?.density ?? mat.density,
          friction: def.props?.friction ?? mat.friction,
          restitution: role === 'trampoline' ? BOUNCY : (def.props?.restitution ?? mat.restitution),
          isSensor: role === 'sensor' || (!!role && AIRY.has(role)),
          ...(def.kind === 'fixed' ? { filterCategoryBits: FIXED_CATEGORY } : {}),
        });
      }
    }
    this.weights.set(body, Math.max(weight, 0.02));
    this.info.set(body, def);
    this.areas.set(body, Math.max(area, 0.01));
    return area;
  }

  warmth(x: number, y: number): number {
    let t = this.temperature;
    for (const h of this.heaters) {
      const signal = h.def.props?.signal;
      if (signal !== undefined && !this.on[signal]) continue;
      // Measured from the heater's edge, so a long heater warms all along itself.
      t += heaterWarmth(this.gap(this.boxOf(h.body), { minX: x, minY: y, maxX: x, maxY: y }));
    }
    for (const f of this.fires) t += flameWarmth(this.flameGap(this.boxOf(f.body), { minX: x, minY: y, maxX: x, maxY: y }));
    for (const f of this.blazes) if (!f.out) t += flameWarmth(this.flameGap(this.boxOf(f.body), { minX: x, minY: y, maxX: x, maxY: y }));
    return t;
  }

  /** The box round a body where it is now. */
  private boxOf(body: Body): Box2 {
    const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    const aabb = new AABB();
    for (let f = body.getFixtureList(); f; f = f.getNext()) {
      for (let i = 0; i < f.getShape().getChildCount(); i++) {
        f.getShape().computeAABB(aabb, body.getTransform(), i);
        box.minX = Math.min(box.minX, aabb.lowerBound.x);
        box.minY = Math.min(box.minY, aabb.lowerBound.y);
        box.maxX = Math.max(box.maxX, aabb.upperBound.x);
        box.maxY = Math.max(box.maxY, aabb.upperBound.y);
      }
    }
    return box;
  }

  /** How far apart two boxes are (0 if they touch or overlap). */
  private gap(a: Box2, b: Box2): number {
    return Math.hypot(Math.max(0, a.minX - b.maxX, b.minX - a.maxX), Math.max(0, a.minY - b.maxY, b.minY - a.maxY));
  }

  /**
   * Fire. Anything that burns catches once it has been hot enough for a moment, from a heater or from
   * something already burning beside it. What is burning shrinks until nothing is left, warms what is
   * near, and is put out by water.
   */
  private burn(dt: number): void {
    if (this.heaters.length === 0 && this.fires.length === 0 && this.blazes.length === 0) return;
    // Looking for what is hot enough is done ten times a second: often enough, and cheap.
    if (Math.round(this.time / dt) % 6 === 0) {
      const sources = [
        ...this.heaters.filter((h) => h.def.props?.signal === undefined || this.on[h.def.props.signal]).map((h) => this.boxOf(h.body)),
      ];
      const flames = this.fires.map((f) => this.boxOf(f.body));
      for (const b of this.blazes) {
        if (b.out) continue;
        const box = this.boxOf(b.body);
        // A few drops of loose water in the flames and they are out, until Reset.
        let wet = 0;
        for (let i = 0; i < this.fluid.count && wet < DOUSE_DROPS; i++) if (this.fluid.x[i]! >= box.minX && this.fluid.x[i]! <= box.maxX && this.fluid.y[i]! >= box.minY && this.fluid.y[i]! <= box.maxY) wet++;
        // So does still water, wherever a fair part of the fire is under it.
        const area = Math.max(1e-6, (box.maxX - box.minX) * (box.maxY - box.minY));
        const sunk = this.waters.some((w) => (Math.max(0, Math.min(box.maxX, w.box.maxX) - Math.max(box.minX, w.box.minX)) * Math.max(0, Math.min(box.maxY, w.box.maxY) - Math.max(box.minY, w.box.minY))) / area > 0.25);
        if (wet >= DOUSE_DROPS || sunk) {
          b.out = true;
          this.events.push({ kind: 'douse', body: b.id });
        } else flames.push(box);
      }
      const caught: typeof this.tinder = [];
      for (const t of this.tinder) {
        const box = this.boxOf(t.body);
        const def = this.info.get(t.body)!;
        const need = getMaterial(def.material).ignites!;
        let warm = this.temperature;
        // Heat is felt at the nearest point of the thing, so a long plank catches at the end by the heater.
        for (const s of sources) warm += heaterWarmth(this.gap(box, s));
        for (const f of flames) warm += flameWarmth(this.flameGap(f, box));
        const damp = (this.under.get(t.body) ?? 0) > 0.3 || this.isDamp(t.body);
        t.hot = damp ? 0 : warm >= need ? t.hot + 6 * dt : Math.max(0, t.hot - 6 * dt);
        if (t.hot >= IGNITE_SECONDS) caught.push(t);
      }
      for (const t of caught) {
        const def = this.info.get(t.body)!;
        this.tinder = this.tinder.filter((x) => x !== t);
        this.fires.push({ id: t.id, body: t.body, whole: def, lost: 0, shown: 0, rate: getMaterial(def.material).burns ?? 0.01 });
        this.events.push({ kind: 'burn', body: t.id });
      }
    }
    for (const b of this.blazes) {
      if (b.out) continue;
      // Anything that moves and is in the flames is told about it.
      for (let e = b.body.getContactList(); e; e = e.next ?? null) {
        const other = e.other ? this.info.get(e.other) : undefined;
        if (other && e.other!.isDynamic() && e.contact.isTouching()) this.events.push({ kind: 'fire', body: b.id, other: other.id });
      }
    }
    const gone: typeof this.fires = [];
    for (const f of this.fires) {
      // Water puts it out; what is left can catch again later.
      if ((this.under.get(f.body) ?? 0) > 0.3 || this.isDamp(f.body)) {
        this.fires = this.fires.filter((x) => x !== f);
        this.tinder.push({ id: f.id, body: f.body, hot: 0 });
        continue;
      }
      // Anything that moves and touches the flames is told about it.
      for (let e = f.body.getContactList(); e; e = e.next ?? null) {
        const other = e.other ? this.info.get(e.other) : undefined;
        if (other && e.other!.isDynamic() && e.contact.isTouching()) this.events.push({ kind: 'fire', body: f.id, other: other.id });
      }
      f.lost += f.rate * dt;
      if (f.lost - f.shown < 0.003) continue;
      f.shown = f.lost;
      const left = meltedShape(f.whole, f.lost);
      if (!left) {
        gone.push(f);
        continue;
      }
      const { stroke: _was, ...rest } = f.whole;
      const now: BodyDef = { ...rest, ...left };
      for (let e = f.body.getContactList(); e; e = e.next ?? null) e.other?.setAwake(true);
      this.shape(f.body, now);
      f.body.setAwake(true);
      this.defs.set(f.id, now);
      this.melted.push({ id: f.id, now });
    }
    for (const f of gone) {
      // A scorch mark on whatever was under it.
      const below = this.under_(f.body);
      if (below) this.marks.push(below);
      this.remove(f.id);
      this.melted.push({ id: f.id, now: null });
    }
  }

  /** The nearly level thing straight below a body, and where on it. */
  private under_(body: Body): { host: Body; at: Vec2 } | null {
    if (this.gravity.length() === 0) return null;
    const from = body.getWorldCenter();
    const down = new Vec2(this.gravity.x / this.gravity.length(), this.gravity.y / this.gravity.length());
    let best: { host: Body; point: Vec2; normal: Vec2 } | null = null;
    this.world.rayCast(from, new Vec2(from.x + down.x * 40, from.y + down.y * 40), (fixture, point, normal, fraction) => {
      const host = fixture.getBody();
      if (host === body || fixture.isSensor() || fixture.getUserData()) return -1;
      best = { host, point: point.clone(), normal: normal.clone() };
      return fraction;
    });
    const hit = best as { host: Body; point: Vec2; normal: Vec2 } | null;
    if (!hit || -(hit.normal.x * down.x + hit.normal.y * down.y) < 0.8) return null;
    return { host: hit.host, at: hit.host.getLocalPoint(hit.point) };
  }

  burning(): string[] {
    return this.fires.map((f) => f.id);
  }

  doused(): string[] {
    return this.blazes.filter((b) => b.out).map((b) => b.id);
  }

  /** What is wet, and how wet (1 just out of the water, fading to 0 as it dries). */
  wetness(): { id: string; amount: number; level?: number }[] {
    const out: { id: string; amount: number; level?: number }[] = [];
    const seen = new Set<Body>();
    for (const from of [this.damp, this.soaked]) {
      for (const [body, when] of from) {
        if (seen.has(body)) continue;
        const last = Math.max(when, this.damp.get(body) ?? -99, this.soaked.get(body) ?? -99);
        // Still in the water (even lying asleep in it): as wet as can be.
        const amount = this.wet.has(body) ? 1 : 1 - (this.time - last) / DRIES_IN;
        const id = this.info.get(body)?.id;
        if (amount > 0 && id) {
          seen.add(body);
          // Floating in a pool, and not splashed by loose water lately: wet only up to the pool's surface.
          let level: number | undefined;
          if (this.wet.has(body) && this.time - (this.damp.get(body) ?? -99) > DRIES_IN) {
            const box = this.boxOf(body);
            const pool = this.waters.find((w) => box.maxX > w.box.minX && box.minX < w.box.maxX && box.minY < w.box.maxY && box.maxY > w.box.minY);
            // Once it has been right under, all of it is wet.
            if (pool && !this.dunked.has(body)) {
              if (box.maxY <= pool.box.maxY) this.dunked.add(body);
              else level = pool.box.maxY;
            }
          }
          if (!this.wet.has(body)) this.dunked.delete(body);
          out.push({ id, amount: Math.min(1, amount), ...(level !== undefined ? { level } : {}) });
        }
      }
    }
    return out;
  }

  scorches(): { x: number; y: number; angle: number }[] {
    return this.marks.map((k) => {
      const at = k.host.getWorldPoint(k.at);
      return { x: at.x, y: at.y, angle: k.host.getAngle() };
    });
  }

  /**
   * Ice melts a little every step, by how warm it is where it lies. Its shape is brought up to date
   * several times a second, its meltwater gathers in a puddle under it, and it is taken away when nothing is left.
   */
  private melt(dt: number): void {
    if (this.ice.length === 0) return;
    const gone: string[] = [];
    for (const m of this.ice) {
      const c = m.body.getWorldCenter();
      // Standing water melts it fastest; being splashed by loose water, somewhat faster.
      const pool = this.under.get(m.body) ?? 0;
      // (Its own trickle of meltwater does not count: it takes a good many drops at once to be "in water".)
      const wet = Math.max(pool, Math.min(1, Math.max(0, ((this.fluid.touched.get(m.body) ?? 0) - 8) / 16)));
      m.lost += MELT_RATE * dt * meltSpeed(this.warmth(c.x, c.y)) * (1 + (MELT_IN_WATER - 1) * wet);
      if (m.lost - m.shown < 0.0015) continue;
      m.shown = m.lost;
      const before = m.area;
      const left = meltedShape(m.whole, m.lost);
      if (!left) {
        // The last sliver turns to water too.
        if (pool < 0.3) this.spill(m, before);
        gone.push(m.id);
        continue;
      }
      const { stroke: _was, ...rest } = m.whole;
      const now: BodyDef = { ...rest, ...left };
      // Whatever rests on it must notice that it has shrunk.
      for (let e = m.body.getContactList(); e; e = e.next ?? null) e.other?.setAwake(true);
      const after = this.shape(m.body, now);
      m.area = after;
      m.body.setAwake(true);
      this.defs.set(m.id, now);
      this.melted.push({ id: m.id, now });
      // Meltwater from ice that is in a pool just joins the pool.
      if (pool < 0.3) this.spill(m, Math.max(0, before - after));
    }
    for (const id of gone) {
      this.remove(id);
      this.melted.push({ id, now: null });
      this.events.push({ kind: 'melt', body: id });
    }
  }

  private random(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** Ice turns into the same amount of loose water, let go from under it a drop at a time. */
  private spill(m: { body: Body; water: number }, area: number): void {
    m.water += area;
    if (m.water < DROP_AREA) return;
    const box = this.boxOf(m.body);
    const still = this.gravity.length() === 0;
    const down = still ? new Vec2(0, 0) : new Vec2(this.gravity.x / this.gravity.length(), this.gravity.y / this.gravity.length());
    const v = m.body.getLinearVelocity();
    while (m.water >= DROP_AREA) {
      m.water -= DROP_AREA;
      // It runs off the sides, low down (anywhere down the sides with no gravity): never from inside or underneath,
      // where the new drop would have to shove the ice aside to make room for itself.
      const t = this.random();
      const x = this.random() < 0.5 ? box.minX - 0.07 : box.maxX + 0.07;
      const y = still ? box.minY + (box.maxY - box.minY) * t : down.y <= 0 ? box.minY + 0.06 + t * 0.1 : box.maxY - 0.06 - t * 0.1;
      this.fluid.add(x, y, v.x, v.y);
    }
  }

  /** Fill a drawing with drops of loose water. */
  private pour(def: BodyDef): void {
    const pose = def.pose;
    const bb = bodyBounds(def, pose);
    let row = 0;
    let any = false;
    for (let y = bb.minY + DROP_SPACING / 2; y < bb.maxY; y += DROP_SPACING * 0.866, row++) {
      for (let x = bb.minX + DROP_SPACING / 2 + (row % 2 ? DROP_SPACING / 2 : 0); x < bb.maxX; x += DROP_SPACING) {
        if (bodyContains(def, pose, [x, y]) && this.fluid.add(x, y)) any = true;
      }
    }
    if (any) this.events.push({ kind: 'pour', body: def.id });
  }

  /** Taps pour while they are on. */
  private runTaps(dt: number): void {
    for (const t of this.taps) {
      const signal = t.def.props?.signal;
      if (signal !== undefined && !this.on[signal]) continue;
      t.owed += TAP_RATE * dt;
      const d = this.arrow(t.body, t.def);
      const bb = bodyBounds(t.def);
      const level = (t.def.props?.dir ?? 0) % 2 === 0;
      const along = (level ? bb.maxX - bb.minX : bb.maxY - bb.minY) / 2;
      const from = t.body.getWorldPoint(t.at);
      const v = t.body.getLinearVelocity();
      // Water leaves in rows of two, side by side, each row a drop's width behind the last. Drops that started on top
      // of one another would push apart and leave in spurts; these leave as one even stream.
      while (t.owed >= 2) {
        t.owed -= 2;
        if (this.fluid.count + 2 > MAX_DROPS - this.spare) { t.owed = 0; break; }
        let full = false;
        for (const side of [-TAP_HALF, TAP_HALF]) {
          const out = along + 0.08;
          if (!this.fluid.add(from.x + d.x * out - d.y * side, from.y + d.y * out + d.x * side, v.x + d.x * TAP_SPEED, v.y + d.y * TAP_SPEED)) full = true;
        }
        if (full) break;
        if (!t.poured) this.events.push({ kind: 'pour', body: t.def.id });
        t.poured = true;
      }
    }
  }

  private isDamp(body: Body): boolean {
    return this.time - (this.damp.get(body) ?? -9) < STAYS_WET;
  }

  /** Move the loose water on, and see what it wet, what pool took it and what fell out of the world. */
  private runWater(dt: number): void {
    this.runTaps(dt);
    if (this.fluid.count === 0) return;
    const pulls = this.planets.map((pl) => {
      const from = pl.body.getWorldPoint(pl.at);
      return { x: from.x, y: from.y, mu: pl.mu, near: 0.6 * Math.sqrt(pl.mu / PLANET_PULL / Math.PI), reach: Math.sqrt(pl.mu / PLANET_FAINT) };
    });
    // Water goes through sensors and ropes, and through pools, which swallow it below.
    this.fluid.step(dt, this.world, this.gravity.x, this.gravity.y, pulls, (f) => !f.isSensor() && !f.getUserData());
    for (const [body, n] of this.fluid.touched) {
      // A thing arriving fast in loose water it was not already in makes a splash, as it does in a pool.
      if (n >= 3 && body.isDynamic() && this.time - (this.damp.get(body) ?? -9) > 0.5) {
        const def = this.info.get(body);
        if (def && body.getLinearVelocity().length() > SPLASH_SPEED) this.events.push({ kind: 'splash', body: def.id, other: def.id });
      }
      if (n >= 2) this.damp.set(body, this.time);
      if (n >= 3 && body.isDynamic()) this.floatLoose(body);
    }
    const pools = this.waters.map((w) => w.box);
    const floor = this.floor;
    this.fluid.removeWhere((x, y) => y < floor || pools.some((b) => x > b.minX && x < b.maxX && y > b.minY && y < b.maxY));
  }

  /**
   * Loose water holds a thing up as a pool does: by the weight of the water it pushes aside. The
   * water's level is read from the drops round the thing, and the part of it below that level is lifted.
   * This is only done where "down" is straight down the page.
   */
  private floatLoose(body: Body): void {
    if (Math.abs(this.gravity.x) > 0.01 || this.gravity.y >= 0) return;
    const box = this.boxOf(body);
    // Water beside the thing shows the level best; failing that, water over and under it.
    const reach = 0.45;
    const level = this.fluid.levelIn(box.minX - reach, box.maxX + reach, box.minY - 0.3, box.maxY + 3, 5);
    if (level === null || level <= box.minY) return;
    const under = { minX: -Infinity, maxX: Infinity, minY: -Infinity, maxY: level };
    let wet = 0;
    let total = 0;
    const md = { mass: 0, center: new Vec2(), I: 0 };
    for (let f = body.getFixtureList(); f; f = f.getNext()) {
      const shape = f.getShape();
      shape.computeMass(md, 1);
      total += md.mass;
      const part = clipToBox(this.outline(body, shape), under);
      if (part.area <= 1e-6) continue;
      wet += part.area;
      body.applyForce(new Vec2(0, -this.gravity.y * WATER_DENSITY * part.area), new Vec2(part.cx, part.cy), true);
      this.note(body, 'float', 0, -this.gravity.y * WATER_DENSITY * part.area, undefined, { x: part.cx, y: part.cy });
    }
    if (wet <= 0) return;
    const share = Math.min(1, wet / Math.max(total, 1e-6));
    const v = body.getLinearVelocity();
    const drag = WATER_DRAG * share;
    body.applyForceToCenter(new Vec2(-v.x * drag * body.getMass() * 0.3, -v.y * drag * body.getMass()), true);
    this.note(body, 'drag', -v.x * drag * body.getMass() * 0.3, -v.y * drag * body.getMass());
    body.applyTorque(-body.getAngularVelocity() * drag * body.getInertia(), true);
  }

  drops(): { count: number; x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array } {
    return { count: this.fluid.count, x: this.fluid.x, y: this.fluid.y, vx: this.fluid.vx, vy: this.fluid.vy };
  }

  /** A wet floor is slippery: where two things touch with water round the place, there is hardly any grip. */
  private wetFloor(c: Contact): void {
    const fa = c.getFixtureA().getFriction();
    const fb = c.getFixtureB().getFriction();
    let grip = Math.min(fa, fb) < SLIPPERY ? Math.min(fa, fb) : Math.sqrt(fa * fb);
    const point = c.getWorldManifold(null)?.points[0];
    if (point && this.fluid.near(point.x, point.y, 0.2) >= 2) grip = Math.min(grip, WET_FRICTION);
    c.setFriction(grip);
  }

  takeMelts(): { id: string; now: BodyDef | null }[] {
    const out = this.melted;
    this.melted = [];
    return out;
  }

  private createBody(def: BodyDef): Body {
    const role = def.props?.role;
    // A trapdoor is held where it was built until its signal comes on.
    const heldStill = role === 'trapdoor' && def.kind === 'dynamic';
    const body = this.world.createBody({
      // Water, fire, smoke and fog stay where they are drawn.
      type: (role === 'smoke' || role === 'fog') && def.kind !== 'decor' ? 'kinematic' : def.kind === 'dynamic' && !heldStill && !(role && AIRY.has(role)) ? 'dynamic' : 'static',
      position: new Vec2(def.pose.x, def.pose.y),
      angle: def.pose.angle,
      bullet: def.props?.bullet ?? false,
      // A little rolling and air resistance, so balls on flat ground eventually stop. Not where there is no gravity: that is empty space.
      angularDamping: (this.gravity.length() > 0 ? SPIN_DAMPING : 0) + (def.props?.drag ?? 0),
      linearDamping: (this.gravity.length() > 0 ? AIR_RESISTANCE : 0) + (def.props?.drag ?? 0),
    });
    const area = this.shape(body, def);
    if (burnable(def, getMaterial(def.material).ignites)) this.tinder.push({ id: def.id, body, hot: 0 });
    if (melts(def)) this.ice.push({ id: def.id, body, whole: def, lost: 0, shown: 0, area, water: 0 });
    if (def.shapes.every((sh) => sh.type === 'circle')) this.round.add(body);
    if (role === 'gear' && def.shapes[0]?.type === 'circle') this.gears.add(body);
    if (role === 'fire' && def.kind !== 'decor') this.blazes.push({ id: def.id, body, out: false });
    if ((role === 'smoke' || role === 'fog') && def.kind !== 'decor') this.clouds.push(body);
    if (role === 'fan' || role === 'magnet' || role === 'electromagnet' || role === 'water' || role === 'planet' || role === 'heater' || role === 'tap') {
      const bb = bodyBounds(def);
      const at = new Vec2((bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2);
      // A fan's stream is as wide as the fan is across its arrow.
      const across = (def.props?.dir ?? 0) % 2 === 0 ? bb.maxY - bb.minY : bb.maxX - bb.minX;
      if (role === 'fan') this.fans.push({ body, def, at, half: Math.max(0.4, across / 2) });
      else if (role === 'magnet' || role === 'electromagnet') this.magnets.push({ body, at });
      else if (role === 'heater') this.heaters.push({ body, def, at });
      else if (role === 'tap') this.taps.push({ body, def, at, owed: 0, poured: false });
      else if (role === 'planet') this.planets.push({ body, at, mu: PLANET_PULL * Math.max(area, 0.01) });
      else {
        const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
        const aabb = new AABB();
        for (let f = body.getFixtureList(); f; f = f.getNext()) {
          for (let i = 0; i < f.getShape().getChildCount(); i++) {
            f.getShape().computeAABB(aabb, body.getTransform(), i);
            box.minX = Math.min(box.minX, aabb.lowerBound.x);
            box.minY = Math.min(box.minY, aabb.lowerBound.y);
            box.maxX = Math.max(box.maxX, aabb.upperBound.x);
            box.maxY = Math.max(box.maxY, aabb.upperBound.y);
          }
        }
        this.waters.push({ body, id: def.id, box });
      }
    }
    if (role === 'thruster' && def.kind === 'dynamic') this.thrusters.push({ body, def, force: Math.min(MAX_THRUST, THRUST * area) });
    if (heldStill) this.held.push({ id: def.id, body, signal: def.props?.signal ?? 0 });
    if (role === 'timer') this.timers.push({ id: def.id, at: this.time + (def.props?.seconds ?? 2), signal: def.props?.signal ?? 0 });
    return body;
  }

  add(def: BodyDef): void {
    // Decoration is not part of the physics, except as a sensor, which only watches.
    const watches = def.props?.role === 'sensor' || def.props?.role === 'water';
    if (def.props?.role === 'liquid') {
      // Loose water is not a body: the drawing is filled with drops, which are then on their own.
      this.pour(def);
      return;
    }
    if (def.kind === 'decor' && def.props?.role === 'timer') {
      // A timer that is only a picture still keeps time.
      if (!this.timers.some((t) => t.id === def.id)) this.timers.push({ id: def.id, at: this.time + (def.props.seconds ?? 2), signal: def.props.signal ?? 0 });
      return;
    }
    if ((def.kind === 'decor' && !watches) || this.bodies.has(def.id)) return;
    this.bodies.set(def.id, this.createBody(def));
    this.defs.set(def.id, def);
  }

  remove(id: string): void {
    const b = this.bodies.get(id);
    if (!b) {
      this.timers = this.timers.filter((t) => t.id !== id);
      return;
    }
    // Wake whatever was resting on it; the engine would otherwise leave it asleep in mid-air.
    for (let c = b.getContactList(); c; c = c.next ?? null) c.other?.setAwake(true);
    // A rope goes with either thing it was tied to.
    for (const [key, rope] of this.ropes) {
      if (rope.a !== b && rope.b !== b) continue;
      for (const link of rope.links) this.world.destroyBody(link);
      this.ropes.delete(key);
    }
    this.weights.delete(b);
    this.areas.delete(b);
    this.round.delete(b);
    this.ice = this.ice.filter((m) => m.body !== b);
    this.heaters = this.heaters.filter((h) => h.body !== b);
    this.taps = this.taps.filter((t) => t.body !== b);
    this.damp.delete(b);
    this.tinder = this.tinder.filter((t) => t.body !== b);
    this.fires = this.fires.filter((f) => f.body !== b);
    this.marks = this.marks.filter((k) => k.host !== b);
    this.gears.delete(b);
    this.wet.delete(b);
    this.under.delete(b);
    if (this.info.get(b)?.props?.role) {
      const before = this.fans.length + this.magnets.length + this.waters.length + this.planets.length;
      this.planets = this.planets.filter((pl) => pl.body !== b);
      this.fans = this.fans.filter((f) => f.body !== b);
      this.magnets = this.magnets.filter((m) => m.body !== b);
      this.waters = this.waters.filter((w) => w.body !== b);
      this.thrusters = this.thrusters.filter((t) => t.body !== b);
      // Whatever it was holding up must notice it has gone.
      if (before !== this.fans.length + this.magnets.length + this.waters.length + this.planets.length) for (const other of this.bodies.values()) other.setAwake(true);
    }
    this.info.delete(b);
    this.held = this.held.filter((h) => h.body !== b);
    this.timers = this.timers.filter((t) => t.id !== id);
    this.world.destroyBody(b);
    this.bodies.delete(id);
    this.defs.delete(id);
  }

  /** Remember a force on the body being explained. Forces of one kind from one thing are added together. */
  private note(body: Body, kind: Force['kind'], fx: number, fy: number, other?: string, at?: { x: number; y: number }): void {
    if (body !== this.watched) return;
    const c = body.getWorldCenter();
    const torque = at ? (at.x - c.x) * fy - (at.y - c.y) * fx : 0;
    const same = this.acting.find((f) => f.kind === kind && f.other === other);
    if (same) {
      same.fx += fx;
      same.fy += fy;
      same.torque = (same.torque ?? 0) + torque;
    } else this.acting.push({ kind, fx, fy, torque, ...(other ? { other } : {}) });
  }

  steer(id: string, x: number, y: number, dt: number): void {
    const b = this.bodies.get(id);
    if (!b || b.isDynamic() || dt <= 0) return;
    // A thing that is moved by velocity pushes what it meets; one that is simply put somewhere would pass through.
    if (!b.isKinematic()) b.setKinematic();
    const p = b.getPosition();
    const dx = x - p.x;
    const dy = y - p.y;
    // A jump of more than a couple of metres is being placed, not moved: go straight there and push nothing.
    if (Math.hypot(dx, dy) > 2) {
      b.setTransform(new Vec2(x, y), b.getAngle());
      b.setLinearVelocity(new Vec2(0, 0));
    } else b.setLinearVelocity(new Vec2(dx / dt, dy / dt));
    b.setAwake(true);
  }

  move(id: string, x: number, y: number, angle: number): void {
    const b = this.bodies.get(id);
    if (!b) return;
    b.setTransform(new Vec2(x, y), angle);
    b.setLinearVelocity(new Vec2(0, 0));
    b.setAngularVelocity(0);
    b.setAwake(true);
  }

  push(id: string, fx: number, fy: number, at?: { x: number; y: number }): void {
    const b = this.bodies.get(id);
    if (!b || !b.isDynamic()) return;
    b.applyForce(new Vec2(fx, fy), at ? new Vec2(at.x, at.y) : b.getWorldCenter(), true);
  }

  watch(id: string | null, awake = false): void {
    // While it is being explained a thing is kept awake, so that what holds it is measured afresh every step.
    if (this.watched && this.kept) this.watched.setSleepingAllowed(true);
    this.watched = id ? (this.bodies.get(id) ?? null) : null;
    this.kept = awake && !!this.watched && this.watched.isDynamic();
    if (this.watched && this.kept) {
      this.watched.setSleepingAllowed(false);
      this.watched.setAwake(true);
    }
    this.acting = [];
    this.felt = [];
  }

  /** Every force on the watched body in the latest step: its weight, what touches it, what holds it and what pushes from afar. */
  forces(): Force[] {
    const b = this.watched;
    if (!b || !b.isDynamic()) return [];
    const out: Force[] = [];
    const m = b.getMass();
    if (this.gravity.length() > 0) out.push({ kind: 'gravity', fx: m * this.gravity.x, fy: m * this.gravity.y });
    out.push(...this.felt.map((f) => ({ ...f })));
    // The air: a small slowing that goes with speed.
    const air = b.getLinearDamping();
    const v = b.getLinearVelocity();
    if (air > 0 && v.length() > 1e-3) {
      const same = out.find((f) => f.kind === 'drag');
      if (same) {
        same.fx -= air * m * v.x;
        same.fy -= air * m * v.y;
      } else out.push({ kind: 'drag', fx: -air * m * v.x, fy: -air * m * v.y });
    }
    if (this.dt > 0) {
      for (let e = b.getJointList(); e; e = e.next ?? null) {
        const j = e.joint;
        if (!j) continue;
        const type = j.getType();
        const turned = (kind: 'motor' | 'gear', torque: number, other?: string) => {
          if (Math.abs(torque) < 1e-6) return;
          const same = out.find((f) => f.kind === kind && f.other === other);
          if (same) same.torque = (same.torque ?? 0) + torque;
          else out.push({ kind, fx: 0, fy: 0, torque, ...(other ? { other } : {}) });
        };
        if (type === 'gear-joint') {
          // Teeth pass on a turning force: on the second gear it is the first's times the ratio of their sizes.
          const gear = j as GearJoint;
          const first = j.getBodyA() === b;
          const partner = this.info.get(first ? j.getBodyB() : j.getBodyA())?.id;
          turned('gear', gear.getReactionTorque(1 / this.dt) * (first ? 1 : gear.getRatio()), partner);
          continue;
        }
        if (type === 'revolute-joint' && (j as RevoluteJoint).isMotorEnabled()) turned('motor', (j as RevoluteJoint).getMotorTorque(1 / this.dt) * (j.getBodyB() === b ? 1 : -1));
        const r = j.getReactionForce(1 / this.dt);
        const sign = j.getBodyB() === b ? 1 : -1;
        const far = j.getBodyB() === b ? j.getBodyA() : j.getBodyB();
        // A rope is a chain of little links: a pin to something that is not part of the scene is the rope's end.
        const kind: Force['kind'] = type === 'revolute-joint' ? (this.info.has(far) || far.isStatic() ? 'pin' : 'rope') : type === 'weld-joint' ? 'glue' : type === 'distance-joint' ? 'spring' : type === 'rope-joint' ? 'rope' : type === 'pulley-joint' ? 'pulley' : 'slider';
        const fx = sign * r.x;
        const fy = sign * r.y;
        if (Math.hypot(fx, fy) < 1e-6) continue;
        const other = this.info.get(far)?.id;
        const at = j.getBodyB() === b ? j.getAnchorB() : j.getAnchorA();
        const c = b.getWorldCenter();
        const torque = (at.x - c.x) * fy - (at.y - c.y) * fx;
        const same = out.find((f) => f.kind === kind && f.other === other);
        if (same) {
          same.fx += fx;
          same.fy += fy;
          same.torque = (same.torque ?? 0) + torque;
        } else out.push({ kind, fx, fy, torque, ...(other ? { other } : {}) });
      }
    }
    return out;
  }

  step(dt: number): void {
    this.dt = dt;
    this.acting = [];
    // Rolling resistance comes from weight pressing on the ground: less on the Moon, none with no gravity.
    const resistance = (ROLLING_RESISTANCE * this.gravity.length()) / 9.8;
    for (const b of this.bodies.values()) {
      if (!b.isDynamic() || !b.isAwake() || !this.round.has(b)) continue;
      const w = b.getAngularVelocity();
      if (w === 0) continue;
      let touching = false;
      for (let c = b.getContactList(); c && !touching; c = c.next ?? null) touching = c.contact.isTouching();
      if (touching) b.setAngularVelocity(Math.abs(w) <= resistance * dt ? 0 : w - Math.sign(w) * resistance * dt);
    }
    this.knocks.clear();
    this.runPistons();
    this.applyForces();
    this.runWater(dt);
    this.world.step(dt, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    // A thing that has gone to sleep is still held by whatever held it as it settled.
    if (!this.watched || this.watched.isAwake()) this.felt = this.acting;
    this.afterStep(dt);
    this.melt(dt);
    this.burn(dt);
    this.breakWhatWasHitTooHard();
    // Anything that has fallen far out of the world stops costing simulation time.
    for (const b of this.bodies.values()) {
      if (b.isActive() && b.getPosition().y < this.floor) b.setActive(false);
    }
  }

  /** How fast the air is moving at a point: the page's wind, and any fan that is on and pointing this way. */
  kindle(id: string): boolean {
    if (this.fires.some((f) => f.id === id)) return true;
    const t = this.tinder.find((x) => x.id === id);
    if (!t || (this.under.get(t.body) ?? 0) > 0.3 || this.isDamp(t.body)) return false;
    const def = this.info.get(t.body)!;
    this.tinder = this.tinder.filter((x) => x !== t);
    this.fires.push({ id: t.id, body: t.body, whole: def, lost: 0, shown: 0, rate: getMaterial(def.material).burns ?? 0.01 });
    this.events.push({ kind: 'burn', body: t.id });
    return true;
  }

  signal(signal: number, on: boolean): void {
    if (signal >= 0 && signal < this.on.length) this.setSignal(signal, on);
  }

  private spare = 0;
  private magnetic = 1;

  magnetism(times: number): void {
    this.magnetic = Math.max(0, times);
  }

  reserve(drops: number): void {
    this.spare = Math.max(0, drops);
  }

  relight(id: string): boolean {
    const b = this.blazes.find((x) => x.id === id);
    if (!b) return false;
    b.out = false;
    return true;
  }

  blow(x: number, y: number, radius: number, vx: number, vy: number): number {
    const f = this.fluid;
    let felt = 0;
    for (let i = 0; i < f.count; i++) {
      const d = Math.hypot(f.x[i]! - x, f.y[i]! - y);
      if (d >= radius) continue;
      const k = 1 - d / radius;
      f.vx[i] = f.vx[i]! + (vx - f.vx[i]!) * k;
      f.vy[i] = f.vy[i]! + (vy - f.vy[i]!) * k;
      felt++;
    }
    return felt;
  }

  spray(x: number, y: number, vx: number, vy: number, n: number, life = 0): number {
    let added = 0;
    // No more than there is room for, counting the passing water it may push out: a splash never pushes out its own drops.
    n = Math.min(n, MAX_DROPS - this.fluid.count + this.fluid.passing);
    this.fluid.makeRoom(n);
    // A tight cluster, a drop's width apart, so that it arrives as a splash and not a jet.
    for (let i = 0; i < n; i++) {
      const a = i * 2.399963, r = DROP_SPACING * 0.75 * Math.sqrt(i);
      if (!this.fluid.add(x + Math.cos(a) * r, y + Math.sin(a) * r, vx, vy, life)) break;
      added++;
    }
    return added;
  }

  air(x: number, y: number): { x: number; y: number } {
    return this.airAt(x, y);
  }

  private airAt(x: number, y: number): { x: number; y: number } {
    let ax = this.wind * WIND_SPEED;
    let ay = 0;
    for (const f of this.fans) {
      const signal = f.def.props?.signal;
      if (signal !== undefined && !this.on[signal]) continue;
      const from = f.body.getWorldPoint(f.at);
      const d = this.arrow(f.body, f.def);
      const rx = x - from.x;
      const ry = y - from.y;
      const along = rx * d.x + ry * d.y;
      if (along <= 0 || along >= FAN_RANGE || Math.abs(rx * d.y - ry * d.x) > f.half + 0.3) continue;
      const speed = FAN_SPEED * (1 - along / FAN_RANGE);
      ax += d.x * speed;
      ay += d.y * speed;
    }
    return { x: ax, y: ay };
  }

  /**
   * How far a flame's heat has to travel to reach something, for working out how warm it gets.
   * Moving air carries the heat: what is downwind is as good as nearer, what is upwind further off.
   */
  private flameGap(flame: Box2, to: Box2): number {
    const dx = Math.max(0, to.minX - flame.maxX) - Math.max(0, flame.minX - to.maxX);
    const dy = Math.max(0, to.minY - flame.maxY) - Math.max(0, flame.minY - to.maxY);
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) return 0;
    const air = this.airAt((flame.minX + flame.maxX) / 2, (flame.minY + flame.maxY) / 2);
    const speed = Math.hypot(air.x, air.y);
    if (speed < 1e-6) return d;
    const along = (dx * air.x + dy * air.y) / (d * speed);
    return d / Math.max(1 / FLAME_BLOWN, 1 + (FLAME_BLOWN - 1) * Math.min(1, speed / FLAME_WIND) * along);
  }

  /** Wind, fans, thrusters, magnets and water: pushes and pulls worked out afresh for every step. */
  private applyForces(): void {
    const off = (def: BodyDef | undefined) => def?.props?.signal !== undefined && !this.on[def.props.signal];
    for (const t of this.thrusters) {
      if (!t.body.isDynamic() || !t.body.isActive() || off(t.def)) continue;
      const d = this.arrow(t.body, t.def);
      t.body.applyForceToCenter(new Vec2(d.x * t.force, d.y * t.force), true);
      this.note(t.body, 'thrust', d.x * t.force, d.y * t.force);
    }
    // Smoke and fog go where the air goes, a little slower than it.
    for (const c of this.clouds) {
      const p = c.getPosition();
      const air = this.airAt(p.x, p.y);
      c.setLinearVelocity(new Vec2(air.x * CLOUD_DRIFT, air.y * CLOUD_DRIFT));
    }
    if (!this.wind && !this.fans.length && !this.magnets.length && !this.waters.length && !this.planets.length) return;
    const planets = this.planets.map((pl) => ({ body: pl.body, from: pl.body.getWorldPoint(pl.at), mu: pl.mu, near: 0.6 * Math.sqrt(pl.mu / PLANET_PULL / Math.PI), reach: Math.sqrt(pl.mu / PLANET_FAINT) }));
    const fans = this.fans.filter((f) => !off(f.def)).map((f) => ({ ...f, from: f.body.getWorldPoint(f.at), d: this.arrow(f.body, f.def) }));
    const magnets = this.magnets.filter((m) => !off(this.info.get(m.body))).map((m) => ({ body: m.body, from: m.body.getWorldPoint(m.at), moving: m.body.isDynamic() && m.body.isAwake() }));
    const aabb = new AABB();
    const md = { mass: 0, center: new Vec2(), I: 0 };
    for (const body of this.bodies.values()) {
      if (!body.isDynamic() || !body.isActive()) continue;
      const c = body.getWorldCenter();
      const steel = magnets.length > 0 && this.info.get(body)?.material === 'steel';
      if (!body.isAwake()) {
        // A sleeping thing stays asleep, unless a magnet has been carried within reach of it.
        if (steel && magnets.some((m) => m.moving && m.body !== body && Vec2.distance(m.from, c) < MAGNET_RANGE)) body.setAwake(true);
        else continue;
      }
      const size = Math.sqrt(this.areas.get(body) ?? 0.01) * (1 - (this.under.get(body) ?? 0));
      const v = body.getLinearVelocity();
      let fx = this.wind ? AIR_PUSH * size * (this.wind * WIND_SPEED - v.x) : 0;
      let fy = 0;
      if (fx) this.note(body, 'wind', fx, 0);
      for (const f of fans) {
        if (f.body === body) continue;
        const rx = c.x - f.from.x;
        const ry = c.y - f.from.y;
        const along = rx * f.d.x + ry * f.d.y;
        if (along <= 0 || along >= FAN_RANGE || Math.abs(rx * f.d.y - ry * f.d.x) > f.half + size / 2) continue;
        const push = AIR_PUSH * size * (FAN_SPEED * (1 - along / FAN_RANGE) - (v.x * f.d.x + v.y * f.d.y));
        fx += f.d.x * push;
        fy += f.d.y * push;
        this.note(body, 'fan', f.d.x * push, f.d.y * push, this.info.get(f.body)?.id);
      }
      if (steel) {
        for (const m of magnets) {
          if (m.body === body) continue;
          const rx = m.from.x - c.x;
          const ry = m.from.y - c.y;
          const dist = Math.hypot(rx, ry);
          if (dist >= MAGNET_RANGE || dist < 1e-6) continue;
          const pull = (body.getMass() * MAGNET_PULL * this.magnetic) / Math.max(dist, MAGNET_NEAR) ** 2 / dist;
          fx += rx * pull;
          fy += ry * pull;
          this.note(body, 'magnet', rx * pull, ry * pull, this.info.get(m.body)?.id);
          // The magnet is pulled towards the steel just as hard.
          if (m.body.isDynamic()) {
            m.body.applyForce(new Vec2(-rx * pull, -ry * pull), m.from, true);
            this.note(m.body, 'magnet', -rx * pull, -ry * pull, this.info.get(body)?.id);
          }
        }
      }
      for (const pl of planets) {
        if (pl.body === body) continue;
        const rx = pl.from.x - c.x;
        const ry = pl.from.y - c.y;
        const dist = Math.hypot(rx, ry);
        if (dist >= pl.reach || dist < 1e-6) continue;
        const pull = (body.getMass() * pl.mu) / Math.max(dist, pl.near) ** 2 / dist;
        fx += rx * pull;
        fy += ry * pull;
        this.note(body, 'planet', rx * pull, ry * pull, this.info.get(pl.body)?.id);
        // A planet that is free to move is pulled back just as hard.
        if (pl.body.isDynamic()) pl.body.applyForce(new Vec2(-rx * pull, -ry * pull), pl.from, true);
      }
      if (fx || fy) body.applyForceToCenter(new Vec2(fx, fy), false);
      if (this.waters.length) this.float(body, aabb, md);
    }
  }

  /**
   * Buoyancy: every shape of the body is lifted by the weight of the water it pushes aside, at the
   * middle of the part that is under. That is what rights a boat and tips a log under a load.
   */
  private float(body: Body, aabb: AABB, md: { mass: number; center: Vec2; I: number }): void {
    let under = 0;
    let total = 0;
    let hit: string | null = null;
    for (let f = body.getFixtureList(); f; f = f.getNext()) {
      const shape = f.getShape();
      shape.computeMass(md, 1);
      total += md.mass;
      shape.computeAABB(aabb, body.getTransform(), 0);
      const lo = aabb.lowerBound;
      const hi = aabb.upperBound;
      let outline: [number, number][] | null = null;
      for (const w of this.waters) {
        if (hi.x <= w.box.minX || lo.x >= w.box.maxX || hi.y <= w.box.minY || lo.y >= w.box.maxY) continue;
        outline ??= this.outline(body, shape);
        const wet = clipToBox(outline, w.box);
        if (wet.area <= 1e-6) continue;
        under += wet.area;
        hit = w.id;
        const lift = WATER_DENSITY * wet.area;
        body.applyForce(new Vec2(-this.gravity.x * lift, -this.gravity.y * lift), new Vec2(wet.cx, wet.cy), false);
        this.note(body, 'float', -this.gravity.x * lift, -this.gravity.y * lift, undefined, { x: wet.cx, y: wet.cy });
      }
    }
    if (!hit) {
      this.wet.delete(body);
      this.under.delete(body);
      return;
    }
    const v = body.getLinearVelocity();
    if (!this.wet.has(body)) {
      this.wet.add(body);
      const def = this.info.get(body);
      if (def && Math.hypot(v.x, v.y) > SPLASH_SPEED) this.events.push({ kind: 'splash', body: hit, other: def.id });
    }
    this.soaked.set(body, this.time);
    const share = Math.min(1, under / Math.max(total, 1e-6));
    this.under.set(body, share);
    const drag = WATER_DRAG * share;
    body.applyForceToCenter(new Vec2(-v.x * drag * body.getMass(), -v.y * drag * body.getMass()), false);
    this.note(body, 'drag', -v.x * drag * body.getMass(), -v.y * drag * body.getMass());
    body.applyTorque(-body.getAngularVelocity() * drag * body.getInertia(), false);
  }

  /** A shape's outline where the body is now, anticlockwise. A circle is taken as a 16-sided shape. */
  private outline(body: Body, shape: Shape): [number, number][] {
    const out: [number, number][] = [];
    if (shape.getType() === 'circle') {
      const circle = shape as Circle;
      const c = body.getWorldPoint(circle.getCenter());
      const r = circle.getRadius();
      for (let i = 0; i < 16; i++) out.push([c.x + Math.cos((i / 16) * Math.PI * 2) * r, c.y + Math.sin((i / 16) * Math.PI * 2) * r]);
    } else if (shape.getType() === 'polygon') {
      for (const v of (shape as Polygon).m_vertices) {
        const p = body.getWorldPoint(v);
        out.push([p.x, p.y]);
      }
    }
    return out;
  }

  private breakWhatWasHitTooHard(): void {
    for (const [body, hit] of this.knocks) {
      const def = this.info.get(body);
      const id = def?.id;
      if (!id || !def) continue;
      const strength = def.props?.strength ?? getMaterial(def.material).strength ?? 0;
      if (strength <= 0 || hit / this.weights.get(body)! <= strength) continue;
      const pieces = shatter(def);
      if (pieces.length < 2 || this.fragments + pieces.length > MAX_FRAGMENTS) continue;
      const p = body.getPosition();
      const pose = { x: p.x, y: p.y, angle: body.getAngle() };
      const v = body.getLinearVelocity().clone();
      const w = body.getAngularVelocity();
      this.remove(id);
      const placed = pieces.map((piece) => ({ ...piece, pose }));
      for (const piece of placed) {
        this.add(piece);
        const made = this.bodies.get(piece.id)!;
        // Each piece carries on with the motion its part of the body had.
        const c = made.getWorldCenter();
        made.setLinearVelocity(new Vec2(v.x - w * (c.y - p.y), v.y + w * (c.x - p.x)));
        made.setAngularVelocity(w);
      }
      this.fragments += placed.length;
      this.breaks.push({ id, pieces: placed });
    }
  }

  takeBreaks(): { id: string; pieces: BodyDef[] }[] {
    const out = this.breaks;
    this.breaks = [];
    return out;
  }

  get(id: string): BodyState | undefined {
    const b = this.bodies.get(id);
    if (!b) return undefined;
    const p = b.getPosition();
    const v = b.getLinearVelocity();
    const c = b.getWorldCenter();
    return { x: p.x, y: p.y, angle: b.getAngle(), vx: v.x, vy: v.y, omega: b.getAngularVelocity(), awake: b.isAwake(), knock: (this.knocks.get(b) ?? 0) / this.weights.get(b)!, mass: b.getMass(), cx: c.x, cy: c.y, inertia: Math.max(0, b.getInertia() - b.getMass() * b.getLocalCenter().lengthSquared()) };
  }

  ropePath(id: string): [number, number][] | undefined {
    const rope = this.ropes.get(id);
    if (!rope) return undefined;
    return rope.links.map((l) => {
      const p = l.getPosition();
      return [p.x, p.y];
    });
  }

  takeImpact(): number {
    const v = this.impact;
    this.impact = 0;
    return v;
  }

  ids(): string[] {
    return [...this.bodies.keys()];
  }

  destroy(): void {
    this.ropes.clear();
    this.bodies.clear();
  }
}

export function createPlanckWorld(doc: SceneDoc): PhysicsWorld {
  return new PlanckWorld(doc);
}
