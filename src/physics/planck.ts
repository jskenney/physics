import { Box, Chain, Circle, Polygon, RevoluteJoint, Vec2, WeldJoint, World, type Body, type Shape } from 'planck';
import { getMaterial } from '../materials/registry';
import type { BodyDef, SceneDoc, ShapeDef } from '../scene/schema';
import type { BodyState, PhysicsWorld } from './adapter';
import { polylineOutline } from './outline';

const VELOCITY_ITERATIONS = 8;
const POSITION_ITERATIONS = 3;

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

  constructor(doc: SceneDoc) {
    this.world = new World({ gravity: new Vec2(doc.world.gravity[0], doc.world.gravity[1]) });
    const ground = this.world.createBody();

    for (const def of doc.bodies) {
      if (def.kind === 'decor') continue;
      this.bodies.set(def.id, this.createBody(def));
    }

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
      } else {
        this.world.createJoint(new WeldJoint({}, b, a, anchor));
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

  step(dt: number): void {
    this.world.step(dt, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }

  get(id: string): BodyState | undefined {
    const b = this.bodies.get(id);
    if (!b) return undefined;
    const p = b.getPosition();
    const v = b.getLinearVelocity();
    return { x: p.x, y: p.y, angle: b.getAngle(), vx: v.x, vy: v.y, omega: b.getAngularVelocity(), awake: b.isAwake() };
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
