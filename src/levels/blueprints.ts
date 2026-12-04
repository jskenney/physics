import { addBody, addJoint, MAX_BODIES, nextId, nextJointId } from '../scene/edit';
import type { SceneDoc, Vec } from '../scene/schema';
import { box, disc, glue, motor, pieces, pin, plank, wheel, type Build } from './kit';

export interface Blueprint {
  id: string;
  name: string;
  /** Built around the origin, sitting on y = 0. */
  build: () => Build;
}

/** Ready-made machines to drop into the sandbox and take apart. */
export const BLUEPRINTS: Blueprint[] = [
  {
    id: 'car',
    name: 'Motor car',
    build: pieces(() => {
      const body = box([-1.3, 0.5], [1.3, 1.0]);
      return [body, wheel([-0.85, 0.45], 0.45, body, 'rubber', -5), wheel([0.85, 0.45], 0.45, body, 'rubber', -5)];
    }),
  },
  {
    id: 'seesaw',
    name: 'Seesaw',
    build: pieces(() => {
      const stand = box([-0.3, 0], [0.3, 0.9], 'stone');
      const beam = plank([-3, 1.0], [3, 1.0], 'wood', 0.2);
      pin(beam, stand, [0, 0.85]);
      return [stand, beam, disc([-2.5, 1.45], 0.3)];
    }),
  },
  {
    id: 'pendulum',
    name: 'Pendulum',
    build: pieces(() => {
      const arm = plank([0, 5], [-2.6, 3.5]);
      const bob = disc([-2.6, 3.5], 0.5, 'stone');
      pin(arm, null, [0, 5]);
      glue(bob, arm, [-2.55, 3.53]);
      return [arm, bob];
    }),
  },
  {
    id: 'catapult',
    name: 'Catapult',
    build: pieces(() => {
      const base = box([-0.4, 0], [0.4, 1.3], 'stone');
      const arm = plank([-3.2, 0.25], [1.2, 1.75], 'wood', 0.2);
      const cup = plank([-3.2, 0.3], [-3.3, 0.9]);
      pin(arm, base, [0, 1.33]);
      glue(cup, arm, [-3.2, 0.32]);
      return [base, arm, cup, disc([-2.75, 0.8], 0.3), box([0.6, 4.5], [1.6, 5.5], 'stone')];
    }),
  },
  {
    id: 'fan',
    name: 'Spinner',
    build: pieces(() => {
      const blade = plank([-1.6, 2.2], [1.6, 2.2], 'wood', 0.2);
      motor(blade, null, [0, 2.2], 5);
      return [blade];
    }),
  },
];

/** Add a build to a scene at an offset, giving everything fresh names. Returns null if there is no room. */
export function insertBuild(doc: SceneDoc, build: Build, dx: number, dy: number): { doc: SceneDoc; ids: string[] } | null {
  if (doc.bodies.length + build.bodies.length > MAX_BODIES) return null;
  const shift = (p: Vec): Vec => [p[0] + dx, p[1] + dy];
  const names = new Map<string, string>();
  let next = doc;
  for (const b of build.bodies) {
    const id = nextId(next);
    names.set(b.id, id);
    next = addBody(next, { ...b, id, pose: { ...b.pose, x: b.pose.x + dx, y: b.pose.y + dy } });
  }
  for (const j of build.joints) {
    const a = names.get(j.a);
    if (!a) continue;
    next = addJoint(next, { ...j, id: nextJointId(next), a, b: j.b === null ? null : (names.get(j.b) ?? null), anchor: shift(j.anchor), ...(j.anchorB ? { anchorB: shift(j.anchorB) } : {}) });
  }
  return { doc: next, ids: [...names.values()] };
}
