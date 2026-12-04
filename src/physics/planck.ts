import { Box, Chain, Circle, DistanceJoint, Polygon, RevoluteJoint, RopeJoint, Vec2, WeldJoint, World, type Body, type Shape } from 'planck';
import { isSolidPiece } from '../geometry/decompose';
import { getMaterial } from '../materials/registry';
import type { BodyDef, SceneDoc, ShapeDef } from '../scene/schema';
import type { BodyState, PhysicsWorld } from './adapter';
import { polylineOutline } from './outline';

const VELOCITY_ITERATIONS = 8;
const POSITION_ITERATIONS = 3;
/** Spin lost per second by anything touching a surface (rad/s²): makes rolling balls coast to a stop. */
const ROLLING_RESISTANCE = 3;
const SPIN_DAMPING = 0.1;
export const SPRING_HZ = 3;
export const SPRING_DAMPING = 0.3;
const SLIPPERY = 0.1;
const AIR_RESISTANCE = 0.02;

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

  constructor(doc: SceneDoc) {
    this.world = new World({ gravity: new Vec2(doc.world.gravity[0], doc.world.gravity[1]) });
    // A slippery surface stays slippery whatever touches it; otherwise the engine's usual blend applies.
    this.world.on('begin-contact', (c) => {
      const a = c.getFixtureA().getFriction();
      const b = c.getFixtureB().getFriction();
      c.setFriction(Math.min(a, b) < SLIPPERY ? Math.min(a, b) : Math.sqrt(a * b));
      // How hard the two things met, for sound: their closing speed along the contact normal.
      const n = c.getWorldManifold(null)?.normal;
      if (n) {
        const va = c.getFixtureA().getBody().getLinearVelocity();
        const vb = c.getFixtureB().getBody().getLinearVelocity();
        this.impact = Math.max(this.impact, Math.abs((va.x - vb.x) * n.x + (va.y - vb.y) * n.y));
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
        }
      }
    }
  }

  private createBody(def: BodyDef): Body {
    const mat = getMaterial(def.material);
    const body = this.world.createBody({
      type: def.kind === 'dynamic' ? 'dynamic' : 'static',
      position: new Vec2(def.pose.x, def.pose.y),
      angle: def.pose.angle,
      bullet: def.props?.bullet ?? false,
      // A little rolling and air resistance, so balls on flat ground eventually stop.
      angularDamping: SPIN_DAMPING,
      linearDamping: AIR_RESISTANCE,
    });
    for (const s of def.shapes) {
      for (const shape of toEngineShapes(s, def.kind === 'fixed')) {
        body.createFixture({
          shape,
          density: def.props?.density ?? mat.density,
          friction: def.props?.friction ?? mat.friction,
          restitution: def.props?.restitution ?? mat.restitution,
        });
      }
    }
    return body;
  }

  add(def: BodyDef): void {
    if (def.kind === 'decor' || this.bodies.has(def.id)) return;
    this.bodies.set(def.id, this.createBody(def));
  }

  remove(id: string): void {
    const b = this.bodies.get(id);
    if (!b) return;
    // Wake whatever was resting on it; the engine would otherwise leave it asleep in mid-air.
    for (let c = b.getContactList(); c; c = c.next ?? null) c.other?.setAwake(true);
    this.world.destroyBody(b);
    this.bodies.delete(id);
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
    this.world.step(dt, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    // Anything that has fallen far out of the world stops costing simulation time.
    for (const b of this.bodies.values()) {
      if (b.isActive() && b.getPosition().y < this.floor) b.setActive(false);
    }
  }

  get(id: string): BodyState | undefined {
    const b = this.bodies.get(id);
    if (!b) return undefined;
    const p = b.getPosition();
    const v = b.getLinearVelocity();
    return { x: p.x, y: p.y, angle: b.getAngle(), vx: v.x, vy: v.y, omega: b.getAngularVelocity(), awake: b.isAwake() };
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
    this.bodies.clear();
  }
}

export function createPlanckWorld(doc: SceneDoc): PhysicsWorld {
  return new PlanckWorld(doc);
}
