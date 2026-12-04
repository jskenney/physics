import { describe, expect, it } from 'vitest';
import { addCar, addStack, curvePoints, engineTestScene, ground } from '../src/levels/engine-test';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';

function run(doc: SceneDoc, seconds: number, each?: (sim: Simulation) => void): Simulation {
  const sim = new Simulation(doc, createPlanckWorld);
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) {
    sim.stepOnce();
    each?.(sim);
  }
  return sim;
}

describe('engine spike: stacking', () => {
  it('a stack of 10 boxes comes to rest and stays upright', () => {
    const doc = emptyScene();
    doc.bodies.push(ground('ground', -5, 5, 0));
    addStack(doc, 'stack', 0, 0, 10);
    const sim = run(doc, 8);
    for (let i = 0; i < 10; i++) {
      const s = sim.state(`stack-${i}`)!;
      expect(Math.abs(s.x), `box ${i} drifted sideways`).toBeLessThan(0.05);
      // The engine keeps a thin skin (about 1 cm) between resting shapes, which adds up the stack.
      const rise = s.y - (0.3 + i * 0.6);
      expect(rise, `box ${i} sank`).toBeGreaterThan(-0.01);
      expect(rise, `box ${i} floating`).toBeLessThan(0.012 * (i + 1));
      expect(Math.hypot(s.vx, s.vy), `box ${i} still moving`).toBeLessThan(0.01);
      expect(s.awake, `box ${i} should be asleep`).toBe(false);
    }
  });
});

describe('engine spike: rolling on a drawn curve', () => {
  const pts = curvePoints(0, 0.6, 3.5, 6);
  const scene = () => {
    const doc = emptyScene();
    doc.bodies.push(ground('ground', -5, 30, 0));
    doc.bodies.push({
      id: 'track',
      kind: 'fixed',
      material: 'wood',
      shapes: [{ type: 'polyline', points: pts, thickness: 0.16 }],
      pose: { x: 0, y: 0, angle: 0 },
    });
    doc.bodies.push({
      id: 'marble',
      kind: 'dynamic',
      material: 'steel',
      shapes: [{ type: 'circle', r: 0.2 }],
      pose: { x: 0.28, y: 4.4, angle: 0 },
      props: { bullet: true },
    });
    return doc;
  };

  /** Distance from a point to the track centre line. */
  const distToTrack = (x: number, y: number) => {
    let best = Infinity;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i]!;
      const [bx, by] = pts[i + 1]!;
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
    }
    return best;
  };

  it('the marble follows the curve without sinking in, snagging or stalling', () => {
    let minDist = Infinity;
    let maxHop = 0;
    let leftTrackAt = Infinity;
    const endX = pts[pts.length - 1]![0];
    const sim = run(scene(), 5, (s) => {
      const m = s.state('marble')!;
      if (m.x < endX) {
        const d = distToTrack(m.x, m.y);
        minDist = Math.min(minDist, d);
        // After landing on the curve, the marble should hug it.
        if (s.time > 0.6) maxHop = Math.max(maxHop, d);
      } else {
        leftTrackAt = Math.min(leftTrackAt, s.time);
      }
    });
    const touching = 0.2 + 0.08;
    expect(minDist, 'sank into the track').toBeGreaterThan(touching - 0.01);
    expect(maxHop, 'bounced off a segment join').toBeLessThan(touching + 0.02);
    expect(leftTrackAt, 'never rolled off the far end').toBeLessThan(4);
    expect(sim.state('marble')!.x).toBeGreaterThan(endX);
  });
});

describe('engine spike: motorised car', () => {
  it('drives forward, climbs a bump and its axles hold', () => {
    const doc = emptyScene();
    doc.bodies.push(ground('ground', -5, 60, 0));
    doc.bodies.push({
      id: 'bump',
      kind: 'fixed',
      material: 'stone',
      shapes: [{ type: 'polygon', points: [[-1.5, 0], [1.5, 0], [0, 0.45]] }],
      pose: { x: 6, y: 0, angle: 0 },
    });
    addCar(doc, 'car', { x: 0, y: 0 });
    let worstAxle = 0;
    let maxSpeed = 0;
    const sim = run(doc, 8, (s) => {
      const c = s.state('car-chassis')!;
      maxSpeed = Math.max(maxSpeed, Math.hypot(c.vx, c.vy));
      for (const [w, dx] of [['car-rear', -0.75], ['car-front', 0.75]] as const) {
        const wheel = s.state(w)!;
        // Where the axle should be, from the chassis pose.
        const ax = c.x + dx * Math.cos(c.angle) + 0.1 * Math.sin(c.angle);
        const ay = c.y + dx * Math.sin(c.angle) - 0.1 * Math.cos(c.angle);
        worstAxle = Math.max(worstAxle, Math.hypot(wheel.x - ax, wheel.y - ay));
      }
    });
    const c = sim.state('car-chassis')!;
    expect(c.x, 'did not get past the bump').toBeGreaterThan(9);
    expect(Math.abs(c.angle), 'flipped over').toBeLessThan(0.6);
    expect(worstAxle, 'axle joint stretched').toBeLessThan(0.05);
    expect(maxSpeed, 'runaway velocity').toBeLessThan(15);
  });
});

describe('engine spike: thick lines on moving bodies', () => {
  it('a dynamic drawn hook has mass, falls and rests on the ground at its drawn thickness', () => {
    const doc = emptyScene();
    doc.bodies.push(ground('ground', -5, 5, 0));
    doc.bodies.push({
      id: 'hook',
      kind: 'dynamic',
      material: 'wood',
      shapes: [{ type: 'polyline', points: [[-1, 0], [1, 0], [1, 0.8]], thickness: 0.2 }],
      pose: { x: 0, y: 2, angle: 0 },
    });
    const sim = run(doc, 4);
    const s = sim.state('hook')!;
    expect(s.y).toBeGreaterThan(0.09);
    expect(s.y).toBeLessThan(0.13);
    expect(Math.abs(s.angle)).toBeLessThan(0.02);
    expect(s.awake).toBe(false);
  });
});

describe('engine spike: fast objects', () => {
  it('a fast marble does not pass through a thin wall', () => {
    const doc = emptyScene();
    doc.world.gravity = [0, 0];
    doc.bodies.push({
      id: 'wall',
      kind: 'fixed',
      material: 'wood',
      shapes: [{ type: 'polyline', points: [[5, -3], [5, 3]], thickness: 0.06 }],
      pose: { x: 0, y: 0, angle: 0 },
    });
    doc.bodies.push({
      id: 'marble',
      kind: 'dynamic',
      material: 'steel',
      shapes: [{ type: 'circle', r: 0.1 }],
      pose: { x: 0, y: 0, angle: 0 },
      props: { bullet: true },
    });
    // Launch it with a drop under strong gravity turned sideways: 80 m/s after one second.
    doc.world.gravity = [80, 0];
    const sim = run(doc, 2);
    expect(sim.state('marble')!.x).toBeLessThan(5);
  });
});

describe('engine spike: many bodies', () => {
  it('200 bodies simulate well inside the frame budget and settle', () => {
    const doc = emptyScene();
    doc.bodies.push(ground('ground', -20, 20, 0));
    doc.bodies.push({
      id: 'walls',
      kind: 'fixed',
      material: 'stone',
      shapes: [
        { type: 'box', hw: 0.25, hh: 10, c: [-8, 10] },
        { type: 'box', hw: 0.25, hh: 10, c: [8, 10] },
      ],
      pose: { x: 0, y: 0, angle: 0 },
    });
    for (let i = 0; i < 200; i++) {
      const col = i % 20;
      const row = Math.floor(i / 20);
      doc.bodies.push({
        id: `b${i}`,
        kind: 'dynamic',
        material: i % 3 === 0 ? 'rubber' : 'wood',
        shapes: [i % 2 ? { type: 'circle', r: 0.25 } : { type: 'box', hw: 0.25, hh: 0.2 }],
        pose: { x: -6.5 + col * 0.68 + (row % 2) * 0.2, y: 1 + row * 0.9, angle: 0 },
      });
    }
    const sim = new Simulation(doc, createPlanckWorld);
    const t0 = performance.now();
    const steps = 600;
    for (let i = 0; i < steps; i++) sim.stepOnce();
    const msPerStep = (performance.now() - t0) / steps;
    // A 60 fps frame is 16.7 ms; leave most of it for drawing, and headroom for slow CI machines.
    expect(msPerStep).toBeLessThan(6);
    for (let i = 0; i < 200; i++) {
      const s = sim.state(`b${i}`)!;
      expect(Number.isFinite(s.x) && Number.isFinite(s.y)).toBe(true);
      expect(Math.abs(s.x), `b${i} escaped the box`).toBeLessThan(8);
      expect(s.y, `b${i} fell through the floor`).toBeGreaterThan(0);
    }
  });
});

describe('simulation control', () => {
  it('reset returns every body to its build pose and keeps the construction', () => {
    const doc = engineTestScene();
    const before = JSON.stringify(doc);
    const sim = run(doc, 3);
    expect(sim.state('marble')!.y).not.toBeCloseTo(4.4, 2);
    sim.reset();
    expect(JSON.stringify(doc)).toBe(before);
    for (const b of doc.bodies) {
      const s = sim.state(b.id)!;
      expect(s.x).toBe(b.pose.x);
      expect(s.y).toBe(b.pose.y);
    }
    expect(sim.time).toBe(0);
  });

  it('two runs of the same scene give identical results', () => {
    const a = run(engineTestScene(), 4);
    const b = run(engineTestScene(), 4);
    for (const id of ['marble', 'car-chassis', 'stack-9']) {
      expect(a.state(id)).toEqual(b.state(id));
    }
  });

  it('advances in fixed steps whatever the frame rate, and honours speed', () => {
    const at60 = new Simulation(engineTestScene(), createPlanckWorld);
    const at144 = new Simulation(engineTestScene(), createPlanckWorld);
    at60.playing = at144.playing = true;
    for (let i = 0; i < 120; i++) at60.advance(1 / 60);
    for (let i = 0; i < 288; i++) at144.advance(1 / 144);
    expect(Math.abs(at60.steps - at144.steps)).toBeLessThanOrEqual(1);

    const slow = new Simulation(engineTestScene(), createPlanckWorld);
    slow.playing = true;
    slow.speed = 0.25;
    for (let i = 0; i < 120; i++) slow.advance(1 / 60);
    expect(slow.steps).toBeGreaterThanOrEqual(29);
    expect(slow.steps).toBeLessThanOrEqual(31);

    const paused = new Simulation(engineTestScene(), createPlanckWorld);
    paused.advance(1);
    expect(paused.steps).toBe(0);
  });
});
