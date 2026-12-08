import { AABB, Box, Chain, Circle, DistanceJoint, Polygon, RevoluteJoint, RopeJoint, Vec2, WeldJoint, World, type Body, type Contact, type Shape } from 'planck';
import { isSolidPiece } from '../geometry/decompose';
import { getMaterial } from '../materials/registry';
import { bodyBounds } from '../scene/edit';
import { SIGNALS, type BodyDef, type SceneDoc, type ShapeDef } from '../scene/schema';
import type { BodyState, PartEvent, PhysicsWorld } from './adapter';
import { polylineOutline } from './outline';
import { shatter } from './shatter';

/** Most loose pieces from broken things at once; past this, things stop breaking. */
const MAX_FRAGMENTS = 160;

const VELOCITY_ITERATIONS = 8;
const POSITION_ITERATIONS = 3;
/** Spin lost per second by anything touching a surface (rad/s²): makes rolling balls coast to a stop. */
const ROLLING_RESISTANCE = 3;
const SPIN_DAMPING = 0.1;
export const SPRING_HZ = 3;
export const SPRING_DAMPING = 0.3;
const SLIPPERY = 0.1;
const AIR_RESISTANCE = 0.02;
/** Ropes are chains of short links, so they hang, swing and wrap round things. */
const ROPE_LINK = 0.25;
const ROPE_MAX_LINKS = 48;
const ROPE_HALF_WIDTH = 0.035;
/** Mass per metre: light next to anything it carries, heavy enough to hang properly. */
const ROPE_WEIGHT = 0.04;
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
  /** Trapdoors still held, timers still running and motors still waiting. */
  private held: { id: string; body: Body; signal: number }[] = [];
  private timers: { id: string; at: number; signal: number }[] = [];
  private waiting: { joint: RevoluteJoint; signal: number; speed: number }[] = [];
  /** Things to do once the engine has finished its step: it must not be changed from inside its own callbacks. */
  private toFire: { signal: number; kind: 'switch' | 'sensor'; id: string; other: string }[] = [];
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
  /** Area of each body (m²), for wind; and of each of its shapes, for floating. */
  private areas = new Map<Body, number>();
  private wet = new Set<Body>();
  /** Balls and wheels: the only things rolling resistance is for. */
  private round = new Set<Body>();

  constructor(doc: SceneDoc) {
    this.gravity = new Vec2(doc.world.gravity[0], doc.world.gravity[1]);
    this.wind = doc.world.wind ?? 0;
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
    this.world.on('end-contact', (c) => this.passing.delete(c));
    // A rope passes freely through the landscape it is tied to.
    this.world.on('pre-solve', (c) => {
      const fa = c.getFixtureA();
      const fb = c.getFixtureB();
      const ra = fa.getUserData() as Rope | null;
      const rb = fb.getUserData() as Rope | null;
      if (ra && (ra.a === fb.getBody() || ra.b === fb.getBody())) c.setEnabled(false);
      if (rb && (rb.a === fa.getBody() || rb.b === fa.getBody())) c.setEnabled(false);
      if (ra || rb) return;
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
    });
    const ground = this.world.createBody();

    this.floor = doc.world.bounds.minY - 20;
    for (const def of doc.bodies) this.add(def);

    for (const j of doc.joints) {
      const a = this.bodies.get(j.a);
      const b = j.b === null ? ground : this.bodies.get(j.b);
      if (!a || !b) continue;
      const anchor = new Vec2(j.anchor[0], j.anchor[1]);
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
        if (waits && joint) this.waiting.push({ joint, signal: j.params!.waitFor!, speed: j.params!.motorSpeed ?? 0 });
      } else if (j.type === 'weld') {
        this.world.createJoint(new WeldJoint({}, b, a, anchor));
      } else if (j.anchorB) {
        const other = new Vec2(j.anchorB[0], j.anchorB[1]);
        const length = Math.max(0.05, Vec2.distance(anchor, other));
        if (j.type === 'spring') {
          this.world.createJoint(new DistanceJoint({ frequencyHz: j.params?.stiffness ?? SPRING_HZ, dampingRatio: j.params?.damping ?? SPRING_DAMPING, collideConnected: true }, a, b, anchor, other));
        } else {
          this.world.createJoint(new RopeJoint({ maxLength: length, collideConnected: true, bodyA: a, bodyB: b, localAnchorA: a.getLocalPoint(anchor), localAnchorB: b.getLocalPoint(other) }));
          this.addLinks(j.id, a, b, anchor, other, length);
        }
      }
    }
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
      const link = this.world.createBody({ type: 'dynamic', position: at((i + 0.5) / n), angle, linearDamping: 0.2, angularDamping: 0.6 });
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
    if (role === 'switch' || role === 'sensor') this.toFire.push({ signal: def.props?.signal ?? 0, kind: role, id: def.id, other: whom.id });
    else if (role === 'launcher') this.toLaunch.push({ launcher: self, other });
    else if (role === 'hazard') this.events.push({ kind: 'hazard', body: def.id, other: whom.id });
    else if (role === 'conveyor') this.events.push({ kind: 'conveyor', body: def.id, other: whom.id });
    else if (role === 'trampoline') {
      const n = c.getWorldManifold(null)?.normal;
      const v = Vec2.sub(other.getLinearVelocity(), self.getLinearVelocity());
      if (n && Math.abs(v.x * n.x + v.y * n.y) > 1.5) this.events.push({ kind: 'bounce', body: def.id, other: whom.id });
    }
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

  private fire(signal: number, kind: 'switch' | 'sensor' | 'timer', id: string, other?: string): void {
    if (this.on[signal]) return;
    this.on[signal] = true;
    this.events.push({ kind, body: id, ...(other ? { other } : {}) });
    for (const h of this.held) {
      if (h.signal !== signal) continue;
      h.body.setDynamic();
      h.body.setAwake(true);
      // Wake whatever was resting on it.
      for (let e = h.body.getContactList(); e; e = e.next ?? null) e.other?.setAwake(true);
      this.events.push({ kind: 'trapdoor', body: h.id });
    }
    this.held = this.held.filter((h) => h.signal !== signal);
    for (const w of this.waiting) {
      if (w.signal !== signal) continue;
      w.joint.setMotorSpeed(w.speed);
      w.joint.getBodyA().setAwake(true);
      w.joint.getBodyB().setAwake(true);
    }
    this.waiting = this.waiting.filter((w) => w.signal !== signal);
  }

  /** What the special parts asked for during the engine's step. */
  private afterStep(dt: number): void {
    this.time += dt;
    for (const f of this.toFire) this.fire(f.signal, f.kind, f.id, f.other);
    this.toFire = [];
    for (const t of this.timers) if (this.time >= t.at - 1e-9) this.fire(t.signal, 'timer', t.id);
    this.timers = this.timers.filter((t) => this.time < t.at - 1e-9);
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
      other.setLinearVelocity(new Vec2(v.x + (LAUNCH_SPEED - along) * d.x, v.y + (LAUNCH_SPEED - along) * d.y));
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

  private createBody(def: BodyDef): Body {
    const mat = getMaterial(def.material);
    const role = def.props?.role;
    // A trapdoor is held where it was built until its signal comes on.
    const heldStill = role === 'trapdoor' && def.kind === 'dynamic';
    const body = this.world.createBody({
      // Water stays where it is drawn.
      type: def.kind === 'dynamic' && !heldStill && role !== 'water' ? 'dynamic' : 'static',
      position: new Vec2(def.pose.x, def.pose.y),
      angle: def.pose.angle,
      bullet: def.props?.bullet ?? false,
      // A little rolling and air resistance, so balls on flat ground eventually stop.
      angularDamping: SPIN_DAMPING + (def.props?.drag ?? 0),
      linearDamping: AIR_RESISTANCE + (def.props?.drag ?? 0),
    });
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
          isSensor: role === 'sensor' || role === 'water',
          ...(def.kind === 'fixed' ? { filterCategoryBits: FIXED_CATEGORY } : {}),
        });
      }
    }
    this.weights.set(body, Math.max(weight, 0.02));
    this.info.set(body, def);
    this.areas.set(body, Math.max(area, 0.01));
    if (def.shapes.every((sh) => sh.type === 'circle')) this.round.add(body);
    if (role === 'fan' || role === 'magnet' || role === 'water') {
      const bb = bodyBounds(def);
      const at = new Vec2((bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2);
      // A fan's stream is as wide as the fan is across its arrow.
      const across = (def.props?.dir ?? 0) % 2 === 0 ? bb.maxY - bb.minY : bb.maxX - bb.minX;
      if (role === 'fan') this.fans.push({ body, def, at, half: Math.max(0.4, across / 2) });
      else if (role === 'magnet') this.magnets.push({ body, at });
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
    if ((def.kind === 'decor' && !watches) || this.bodies.has(def.id)) return;
    this.bodies.set(def.id, this.createBody(def));
    this.defs.set(def.id, def);
  }

  remove(id: string): void {
    const b = this.bodies.get(id);
    if (!b) return;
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
    this.wet.delete(b);
    if (this.info.get(b)?.props?.role) {
      const before = this.fans.length + this.magnets.length + this.waters.length;
      this.fans = this.fans.filter((f) => f.body !== b);
      this.magnets = this.magnets.filter((m) => m.body !== b);
      this.waters = this.waters.filter((w) => w.body !== b);
      this.thrusters = this.thrusters.filter((t) => t.body !== b);
      // Whatever it was holding up must notice it has gone.
      if (before !== this.fans.length + this.magnets.length + this.waters.length) for (const other of this.bodies.values()) other.setAwake(true);
    }
    this.info.delete(b);
    this.held = this.held.filter((h) => h.body !== b);
    this.timers = this.timers.filter((t) => t.id !== id);
    this.world.destroyBody(b);
    this.bodies.delete(id);
    this.defs.delete(id);
  }

  step(dt: number): void {
    for (const b of this.bodies.values()) {
      if (!b.isDynamic() || !b.isAwake() || !this.round.has(b)) continue;
      const w = b.getAngularVelocity();
      if (w === 0) continue;
      let touching = false;
      for (let c = b.getContactList(); c && !touching; c = c.next ?? null) touching = c.contact.isTouching();
      if (touching) b.setAngularVelocity(Math.abs(w) <= ROLLING_RESISTANCE * dt ? 0 : w - Math.sign(w) * ROLLING_RESISTANCE * dt);
    }
    this.knocks.clear();
    this.applyForces();
    this.world.step(dt, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    this.afterStep(dt);
    this.breakWhatWasHitTooHard();
    // Anything that has fallen far out of the world stops costing simulation time.
    for (const b of this.bodies.values()) {
      if (b.isActive() && b.getPosition().y < this.floor) b.setActive(false);
    }
  }

  /** Wind, fans, thrusters, magnets and water: pushes and pulls worked out afresh for every step. */
  private applyForces(): void {
    for (const t of this.thrusters) {
      if (!t.body.isDynamic() || !t.body.isActive()) continue;
      const d = this.arrow(t.body, t.def);
      t.body.applyForceToCenter(new Vec2(d.x * t.force, d.y * t.force), true);
    }
    if (!this.wind && !this.fans.length && !this.magnets.length && !this.waters.length) return;
    const fans = this.fans.map((f) => ({ ...f, from: f.body.getWorldPoint(f.at), d: this.arrow(f.body, f.def) }));
    const magnets = this.magnets.map((m) => ({ body: m.body, from: m.body.getWorldPoint(m.at), moving: m.body.isDynamic() && m.body.isAwake() }));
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
      const size = Math.sqrt(this.areas.get(body) ?? 0.01);
      const v = body.getLinearVelocity();
      let fx = this.wind ? AIR_PUSH * size * (this.wind * WIND_SPEED - v.x) : 0;
      let fy = 0;
      for (const f of fans) {
        if (f.body === body) continue;
        const rx = c.x - f.from.x;
        const ry = c.y - f.from.y;
        const along = rx * f.d.x + ry * f.d.y;
        if (along <= 0 || along >= FAN_RANGE || Math.abs(rx * f.d.y - ry * f.d.x) > f.half + size / 2) continue;
        const push = AIR_PUSH * size * (FAN_SPEED * (1 - along / FAN_RANGE) - (v.x * f.d.x + v.y * f.d.y));
        fx += f.d.x * push;
        fy += f.d.y * push;
      }
      if (steel) {
        for (const m of magnets) {
          if (m.body === body) continue;
          const rx = m.from.x - c.x;
          const ry = m.from.y - c.y;
          const dist = Math.hypot(rx, ry);
          if (dist >= MAGNET_RANGE || dist < 1e-6) continue;
          const pull = (body.getMass() * MAGNET_PULL) / Math.max(dist, MAGNET_NEAR) ** 2 / dist;
          fx += rx * pull;
          fy += ry * pull;
          // The magnet is pulled towards the steel just as hard.
          if (m.body.isDynamic()) m.body.applyForce(new Vec2(-rx * pull, -ry * pull), m.from, true);
        }
      }
      if (fx || fy) body.applyForceToCenter(new Vec2(fx, fy), false);
      if (this.waters.length) this.float(body, aabb, md);
    }
  }

  /**
   * Buoyancy: every shape of the body is lifted by the weight of the water it pushes aside. How much
   * of a shape is under water is worked out from the box around it, which is close enough to float a boat.
   */
  private float(body: Body, aabb: AABB, md: { mass: number; center: Vec2; I: number }): void {
    let under = 0;
    let total = 0;
    let hit: string | null = null;
    for (let f = body.getFixtureList(); f; f = f.getNext()) {
      const shape = f.getShape();
      shape.computeMass(md, 1);
      const area = md.mass;
      total += area;
      shape.computeAABB(aabb, body.getTransform(), 0);
      const lo = aabb.lowerBound;
      const hi = aabb.upperBound;
      for (const w of this.waters) {
        const x0 = Math.max(lo.x, w.box.minX);
        const x1 = Math.min(hi.x, w.box.maxX);
        const y0 = Math.max(lo.y, w.box.minY);
        const y1 = Math.min(hi.y, w.box.maxY);
        if (x1 <= x0 || y1 <= y0) continue;
        const part = area * ((x1 - x0) / Math.max(hi.x - lo.x, 1e-6)) * ((y1 - y0) / Math.max(hi.y - lo.y, 1e-6));
        under += part;
        hit = w.id;
        const lift = WATER_DENSITY * part;
        body.applyForce(new Vec2(-this.gravity.x * lift, -this.gravity.y * lift), new Vec2((x0 + x1) / 2, (y0 + y1) / 2), false);
      }
    }
    if (!hit) {
      this.wet.delete(body);
      return;
    }
    const v = body.getLinearVelocity();
    if (!this.wet.has(body)) {
      this.wet.add(body);
      const def = this.info.get(body);
      if (def && Math.hypot(v.x, v.y) > SPLASH_SPEED) this.events.push({ kind: 'splash', body: hit, other: def.id });
    }
    const share = Math.min(1, under / Math.max(total, 1e-6));
    const drag = WATER_DRAG * share;
    body.applyForceToCenter(new Vec2(-v.x * drag * body.getMass(), -v.y * drag * body.getMass()), false);
    body.applyTorque(-body.getAngularVelocity() * drag * body.getInertia(), false);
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
    return { x: p.x, y: p.y, angle: b.getAngle(), vx: v.x, vy: v.y, omega: b.getAngularVelocity(), awake: b.isAwake(), knock: (this.knocks.get(b) ?? 0) / this.weights.get(b)!, mass: b.getMass(), cx: c.x, cy: c.y };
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
