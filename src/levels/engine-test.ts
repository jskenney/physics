import { emptyScene, type BodyDef, type SceneDoc, type Vec } from '../scene/schema';

/** Points along a quarter-pipe that flattens out, for rolling tests. */
export function curvePoints(x0: number, y0: number, radius: number, runout: number): Vec[] {
  const pts: Vec[] = [];
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (Math.PI / 2) * (i / n);
    pts.push([x0 + radius + radius * Math.cos(a), y0 + radius + radius * Math.sin(a)]);
  }
  pts.push([x0 + radius + runout, y0]);
  return pts;
}

export interface CarOptions {
  x: number;
  y: number;
  motorSpeed?: number;
}

export function addCar(doc: SceneDoc, id: string, o: CarOptions): void {
  const wheelR = 0.35;
  doc.bodies.push({
    id: `${id}-chassis`,
    kind: 'dynamic',
    material: 'wood',
    shapes: [{ type: 'box', hw: 1, hh: 0.2 }],
    pose: { x: o.x, y: o.y + wheelR + 0.1, angle: 0 },
  });
  for (const [name, dx] of [['rear', -0.75], ['front', 0.75]] as const) {
    const wx = o.x + dx;
    const wy = o.y + wheelR;
    doc.bodies.push({
      id: `${id}-${name}`,
      kind: 'dynamic',
      material: 'rubber',
      shapes: [{ type: 'circle', r: wheelR }],
      pose: { x: wx, y: wy, angle: 0 },
      props: { restitution: 0.1 },
    });
    doc.joints.push({
      id: `${id}-${name}-axle`,
      type: 'revolute',
      a: `${id}-${name}`,
      b: `${id}-chassis`,
      anchor: [wx, wy],
      params: { motor: true, motorSpeed: o.motorSpeed ?? -8, maxTorque: 30 },
    });
  }
}

export function addStack(doc: SceneDoc, id: string, x: number, groundY: number, count: number): void {
  const half = 0.3;
  for (let i = 0; i < count; i++) {
    doc.bodies.push({
      id: `${id}-${i}`,
      kind: 'dynamic',
      material: 'wood',
      shapes: [{ type: 'box', hw: half, hh: half }],
      pose: { x, y: groundY + half + i * half * 2, angle: 0 },
    });
  }
}

export function ground(id: string, x0: number, x1: number, y: number): BodyDef {
  return {
    id,
    kind: 'fixed',
    material: 'stone',
    shapes: [{ type: 'box', hw: (x1 - x0) / 2, hh: 0.25, c: [(x0 + x1) / 2, y - 0.25] }],
    pose: { x: 0, y: 0, angle: 0 },
  };
}

/**
 * The scene used to prove the engine: a tall stack, a marble on a curved
 * track, and a motorised car climbing a bump. Shown on the page until the
 * real game replaces it.
 */
export function engineTestScene(): SceneDoc {
  const doc = emptyScene();
  doc.bodies.push(ground('ground', -14, 14, 0));

  addStack(doc, 'stack', -9, 0, 10);

  doc.bodies.push({
    id: 'track',
    kind: 'fixed',
    material: 'wood',
    shapes: [{ type: 'polyline', points: curvePoints(-6, 0.6, 3.5, 2.5), thickness: 0.16 }],
    pose: { x: 0, y: 0, angle: 0 },
  });
  doc.bodies.push({
    id: 'marble',
    kind: 'dynamic',
    material: 'steel',
    shapes: [{ type: 'circle', r: 0.2 }],
    pose: { x: -5.72, y: 4.4, angle: 0 },
    props: { bullet: true },
  });

  doc.bodies.push({
    id: 'bump',
    kind: 'fixed',
    material: 'stone',
    shapes: [{ type: 'polygon', points: [[-1.5, 0], [1.5, 0], [0, 0.45]] }],
    pose: { x: 9, y: 0, angle: 0 },
  });
  addCar(doc, 'car', { x: 3.5, y: 0 });
  return doc;
}
