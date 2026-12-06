import { Box, Chain, Circle, DistanceJoint, Polygon, RevoluteJoint, RopeJoint, Vec2, WeldJoint, World, type Body, type Shape } from 'planck';
import { isSolidPiece } from '../geometry/decompose';
import { getMaterial } from '../materials/registry';
import type { BodyDef, SceneDoc, ShapeDef } from '../scene/schema';
import type { BodyState, PhysicsWorld } from './adapter';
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

  constructor(doc: SceneDoc) {
    this.world = new World({ gravity: new Vec2(doc.world.gravity[0], doc.world.gravity[1]) });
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
    });
    // A rope passes freely through the landscape it is tied to.
    this.world.on('pre-solve', (c) => {
      const fa = c.getFixtureA();
      const fb = c.getFixtureB();
      const ra = fa.getUserData() as Rope | null;
      const rb = fb.getUserData() as Rope | null;
      if (ra && (ra.a === fb.getBody() || ra.b === fb.getBody())) c.setEnabled(false);
      if (rb && (rb.a === fa.getBody() || rb.b === fa.getBody())) c.setEnabled(false);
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
        this.world.createJoint(
          new RevoluteJoint(
            {
              enableMotor: j.params?.motor ?? false,
              motorSpeed: j.params?.motorSpeed ?? 0,
              maxMotorTorque: j.params?.maxTorque ?? 0,
            },
            b,
            a,
            anchor,
          ),
        );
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

  private createBody(def: BodyDef): Body {
    const mat = getMaterial(def.material);
    const body = this.world.createBody({
      type: def.kind === 'dynamic' ? 'dynamic' : 'static',
      position: new Vec2(def.pose.x, def.pose.y),
      angle: def.pose.angle,
      bullet: def.props?.bullet ?? false,
      // A little rolling and air resistance, so balls on flat ground eventually stop.
      angularDamping: SPIN_DAMPING + (def.props?.drag ?? 0),
      linearDamping: AIR_RESISTANCE + (def.props?.drag ?? 0),
    });
    let weight = 0;
    const md = { mass: 0, center: new Vec2(), I: 0 };
    for (const s of def.shapes) {
      for (const shape of toEngineShapes(s, def.kind === 'fixed')) {
        shape.computeMass(md, def.props?.density ?? mat.density);
        weight += md.mass;
        body.createFixture({
          shape,
          density: def.props?.density ?? mat.density,
          friction: def.props?.friction ?? mat.friction,
          restitution: def.props?.restitution ?? mat.restitution,
          ...(def.kind === 'fixed' ? { filterCategoryBits: FIXED_CATEGORY } : {}),
        });
      }
    }
    this.weights.set(body, Math.max(weight, 0.02));
    return body;
  }

  add(def: BodyDef): void {
    if (def.kind === 'decor' || this.bodies.has(def.id)) return;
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
    this.world.destroyBody(b);
    this.bodies.delete(id);
    this.defs.delete(id);
  }

  step(dt: number): void {
    for (const b of this.bodies.values()) {
      if (!b.isDynamic() || !b.isAwake()) continue;
      const w = b.getAngularVelocity();
      if (w === 0) continue;
      let touching = false;
      for (let c = b.getContactList(); c && !touching; c = c.next ?? null) touching = c.contact.isTouching();
      if (touching) b.setAngularVelocity(Math.abs(w) <= ROLLING_RESISTANCE * dt ? 0 : w - Math.sign(w) * ROLLING_RESISTANCE * dt);
    }
    this.knocks.clear();
    this.world.step(dt, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    this.breakWhatWasHitTooHard();
    // Anything that has fallen far out of the world stops costing simulation time.
    for (const b of this.bodies.values()) {
      if (b.isActive() && b.getPosition().y < this.floor) b.setActive(false);
    }
  }

  private breakWhatWasHitTooHard(): void {
    for (const [body, hit] of this.knocks) {
      const id = [...this.bodies].find(([, b]) => b === body)?.[0];
      const def = id ? this.defs.get(id) : undefined;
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
    return { x: p.x, y: p.y, angle: b.getAngle(), vx: v.x, vy: v.y, omega: b.getAngularVelocity(), awake: b.isAwake(), knock: (this.knocks.get(b) ?? 0) / this.weights.get(b)! };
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
