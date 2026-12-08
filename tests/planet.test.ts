import { describe, expect, it } from 'vitest';
import { createPlanckWorld, PLANET_PULL } from '../src/physics/planck';
import { emptyScene, parseScene, serializeScene, validateScene, type BodyDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';

const ball = (id: string, x: number, y: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.25 }], pose: { x, y, angle: 0 }, ...rest });
const planet = (id: string, x: number, y: number, r: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'fixed', material: 'stone', shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 }, props: { role: 'planet' }, ...rest });
/** A launcher the ball starts touching: it gives the ball its speed at the first step, and then falls away. */
const thrower = (x: number, y: number, dir: number, kick: number): BodyDef => ({ id: 'thrower', kind: 'dynamic', material: 'foam', shapes: [{ type: 'box', hw: 0.1, hh: 0.1 }], pose: { x, y, angle: 0 }, props: { role: 'launcher', dir, kick } });
const space = (bodies: BodyDef[], gravity: [number, number] = [0, 0]): SceneDoc => {
  const doc = emptyScene();
  return validateScene({ ...doc, world: { ...doc.world, gravity }, bodies });
};
function run(doc: SceneDoc, seconds: number, each?: (sim: Simulation) => void) {
  const sim = new Simulation(doc, createPlanckWorld);
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    sim.stepOnce();
    each?.(sim);
  }
  return sim;
}

describe('planet', () => {
  it('pulls a thing straight in, and Earth-hard at its surface whatever its size', () => {
    for (const r of [1, 2.5]) {
      // Let go just above the surface: after a short fall its speed shows the pull there.
      const sim = run(space([planet('p', 0, 0, r), ball('b', 0, r + 0.6)]), 0.1);
      const b = sim.state('b')!;
      expect(b.x).toBeCloseTo(0, 6);
      const here = (PLANET_PULL * Math.PI * r * r) / (r + 0.6) ** 2;
      expect(-b.vy / 0.1).toBeCloseTo(here, 0);
      expect(here).toBeLessThan(9.8);
      expect((PLANET_PULL * Math.PI * r * r) / (r * r)).toBeCloseTo(9.8, 6);
    }
  });
  it('pulls four times as hard at half the distance', () => {
    const pull = (d: number) => -run(space([planet('p', 0, 0, 1), ball('b', 0, d)]), STEP * 3).state('b')!.vy / (STEP * 3);
    expect(pull(2) / pull(4)).toBeCloseTo(4, 0);
  });
  it('a thing thrown sideways at the right speed goes round and round at the same distance', () => {
    const r = 2;
    const d = 4.4;
    const speed = Math.sqrt((PLANET_PULL * Math.PI * r * r) / d);
    expect(speed).toBeCloseTo(3, 1);
    let turned = 0;
    let before = Math.PI / 2;
    const dists: number[] = [];
    run(space([planet('p', 0, 0, r), ball('b', 0, d, { props: { bullet: true } }), thrower(0.33, d, 2, 3)]), 30, (sim) => {
      const b = sim.state('b')!;
      dists.push(Math.hypot(b.x, b.y));
      const a = Math.atan2(b.y, b.x);
      let step = a - before;
      if (step > Math.PI) step -= 2 * Math.PI;
      if (step < -Math.PI) step += 2 * Math.PI;
      turned += step;
      before = a;
    });
    // Three times round in thirty seconds (a little over nine seconds each), never touching down and never drifting off.
    expect(turned / (2 * Math.PI)).toBeGreaterThan(3);
    expect(Math.min(...dists)).toBeGreaterThan(4);
    expect(Math.max(...dists)).toBeLessThan(5);
    // It does not run down: there is no air in empty space.
    expect(dists[dists.length - 1]! - dists[60]!).toBeGreaterThan(-0.3);
  });
  it('thrown too gently it falls in; thrown too hard it leaves for good', () => {
    const end = (kick: number) => {
      const sim = run(space([planet('p', 0, 0, 2), ball('b', 0, 4.4), thrower(0.33, 4.4, 2, kick)]), 12);
      return Math.hypot(sim.state('b')!.x, sim.state('b')!.y);
    };
    expect(end(1)).toBeLessThan(2.4);
    expect(end(6)).toBeGreaterThan(40);
  });
  it('is not felt far away, pulls things of any material, and leaves fixed things alone', () => {
    const sim = run(space([planet('p', 0, 0, 1), ball('far', 30, 0), ball('steel', 0, 3, { material: 'steel' }), ball('foam', 3, 0, { material: 'foam' }), ball('pinned', -3, 0, { kind: 'fixed' })]), 0.5);
    expect(sim.state('far')!.x).toBe(30);
    expect(sim.state('pinned')!.x).toBe(-3);
    // Heavy and light fall in together.
    expect(3 - sim.state('steel')!.y).toBeCloseTo(3 - sim.state('foam')!.x, 3);
    expect(3 - sim.state('steel')!.y).toBeGreaterThan(0.1);
  });
  it('two loose planets fall towards each other and meet in the middle', () => {
    const sim = run(space([planet('a', -4, 0, 1, { kind: 'dynamic' }), planet('b', 4, 0, 1, { kind: 'dynamic' })]), 6);
    expect(sim.state('a')!.x).toBeGreaterThan(-1.3);
    expect(sim.state('a')!.x + sim.state('b')!.x).toBeCloseTo(0, 2);
  });
  it('on an ordinary page it adds to gravity: a ball beside a big planet rolls towards it', () => {
    const ground: BodyDef = { id: 'g', kind: 'fixed', material: 'ice', shapes: [{ type: 'box', hw: 20, hh: 0.5 }], pose: { x: 0, y: -0.5, angle: 0 } };
    const sim = run(space([ground, planet('p', 0, 2.5, 2), ball('b', 5, 0.25)], [0, -9.8]), 3);
    expect(sim.state('b')!.x).toBeLessThan(4);
  });
  it('is part of a saved scene, and so is how hard a launcher kicks', () => {
    const doc = space([planet('p', 0, 0, 1), thrower(0, 3, 0, 6)]);
    expect(parseScene(serializeScene(doc))).toEqual(doc);
    expect(() => space([{ ...thrower(0, 3, 0, 6), props: { role: 'launcher', kick: -1 } }])).toThrow();
  });
});

describe('empty space', () => {
  it('has no air: a thing set moving keeps its speed; on a page with gravity it slowly loses it', () => {
    const after = (gravity: [number, number]) => {
      const sim = run(space([ball('b', 0, 50), thrower(-0.33, 50, 0, 6)], gravity), 5);
      return sim.state('b')!.vx;
    };
    expect(after([0, 0])).toBeCloseTo(6, 3);
    expect(after([0, -1.6])).toBeLessThan(5.6);
  });
});
