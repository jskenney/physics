import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, experiment, PENDULUM_LENGTHS } from '../src/levels/lab';
import { DROP_AREA } from '../src/physics/fluid';
import { createPlanckWorld } from '../src/physics/planck';
import { updateBodies } from '../src/scene/edit';
import { parseScene, serializeScene, validateScene, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';

const build = (id: string) => experiment(id)!.build();
function run(doc: SceneDoc, seconds: number, each?: (sim: Simulation) => void) {
  const sim = new Simulation(validateScene(doc), createPlanckWorld);
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    sim.stepOnce();
    each?.(sim);
  }
  return sim;
}
const withWorld = (doc: SceneDoc, world: Partial<SceneDoc['world']>): SceneDoc => ({ ...doc, world: { ...doc.world, ...world } });
const setMaterial = (doc: SceneDoc, id: string, material: string) => updateBodies(doc, new Set([id]), (b) => ({ ...b, material }));

describe('every experiment', () => {
  it('is a valid scene that survives saving, with a question, things to try and an explanation', () => {
    expect(EXPERIMENTS.length).toBe(14);
    expect(new Set(EXPERIMENTS.map((e) => e.id)).size).toBe(EXPERIMENTS.length);
    for (const e of EXPERIMENTS) {
      const doc = e.build();
      expect(parseScene(serializeScene(doc)), e.id).toEqual(doc);
      expect(e.question.endsWith('?'), e.id).toBe(true);
      expect(e.tries.length, e.id).toBeGreaterThanOrEqual(3);
      expect(e.why.length, e.id).toBeGreaterThan(80);
      if (e.follow) expect(doc.bodies.find((b) => b.id === e.follow)?.kind, e.id).toBe('dynamic');
      // Everything but the ground is the player's to change.
      // (The orbit experiment is in empty space and has no ground at all.)
      expect(doc.bodies.filter((b) => b.locked).map((b) => b.id), e.id).toEqual(e.id === 'orbit' ? [] : ['ground']);
    }
  });
  it('starts at rest where it should: nothing is built overlapping or in mid-collapse', () => {
    for (const id of ['balance', 'magnet', 'rocket', 'float']) {
      const doc = build(id);
      const sim = run(doc, STEP * 3);
      for (const b of doc.bodies.filter((x) => x.kind === 'dynamic')) {
        const s = sim.state(b.id)!;
        expect(Math.hypot(s.vx, s.vy), `${id} ${b.id}`).toBeLessThan(1.5);
      }
    }
  });
});

describe('what each experiment shows', () => {
  it('drop: steel, wood and foam land together', () => {
    const landed: Record<string, number> = {};
    run(build('drop'), 2.5, (sim) => {
      for (const id of ['x-steel', 'x-wood', 'x-foam']) if (landed[id] === undefined && sim.state(id)!.y < 0.6) landed[id] = sim.time;
    });
    expect(landed['x-steel']).toBeGreaterThan(1);
    expect(Math.abs(landed['x-steel']! - landed['x-wood']!)).toBeLessThan(0.04);
    expect(Math.abs(landed['x-steel']! - landed['x-foam']!)).toBeLessThan(0.04);
  });
  it('drop: on the Moon the same fall takes about two and a half times as long', () => {
    const time = (g: number) => {
      let t = 0;
      run(withWorld(build('drop'), { gravity: [0, -g] }), 6, (sim) => {
        if (!t && sim.state('x-steel')!.y < 0.6) t = sim.time;
      });
      return t;
    };
    expect(time(1.6) / time(9.8)).toBeCloseTo(Math.sqrt(9.8 / 1.6), 0);
  });
  it('ramp: ice slides away, wood creeps, rubber stays put', () => {
    const doc = build('ramp');
    const sim = run(doc, 3);
    const moved = (id: string) => Math.hypot(sim.state(id)!.x - doc.bodies.find((b) => b.id === id)!.pose.x, sim.state(id)!.y - doc.bodies.find((b) => b.id === id)!.pose.y);
    expect(moved('x-rubber')).toBeLessThan(0.05);
    expect(moved('x-wood')).toBeGreaterThan(0.4);
    expect(moved('x-ice')).toBeGreaterThan(moved('x-wood') + 1);
  });
  it('bounce: rubber rebounds highest, steel next, wood and foam far less', () => {
    const best: Record<string, number> = {};
    const down = new Set<string>();
    const ids = ['x-rubber', 'x-foam', 'x-wood', 'x-steel'];
    run(build('bounce'), 3, (sim) => {
      for (const id of ids) {
        const s = sim.state(id)!;
        if (s.y < 0.5) down.add(id);
        if (down.has(id)) best[id] = Math.max(best[id] ?? 0, s.y);
      }
    });
    expect(best['x-rubber']).toBeGreaterThan(3);
    for (const id of ['x-foam', 'x-wood']) expect(best['x-rubber']).toBeGreaterThan(best[id]! * 2);
    expect(best['x-rubber']).toBeGreaterThan(best['x-steel']! * 1.5);
    for (const id of ['x-foam', 'x-wood']) expect(best['x-steel']).toBeGreaterThan(best[id]! * 1.5);
  });
  /** The time of one full swing: between two passes through the bottom going the same way. */
  function period(doc: SceneDoc, id: string, x0: number): number {
    const passes: number[] = [];
    let before = -1;
    run(doc, 16, (sim) => {
      const dx = sim.state(id)!.x - x0;
      if (before < 0 && dx >= 0) passes.push(sim.time);
      before = dx;
    });
    return (passes[passes.length - 1]! - passes[0]!) / (passes.length - 1);
  }
  it('pendulum: the time of a swing follows the length of the rope, as 2π√(L/g)', () => {
    const doc = build('pendulum');
    const short = period(doc, 'x-short', -5);
    const long = period(doc, 'x-long', 3);
    expect(short).toBeGreaterThan(2 * Math.PI * Math.sqrt(PENDULUM_LENGTHS[0] / 9.8) * 0.9);
    expect(short).toBeLessThan(2 * Math.PI * Math.sqrt(PENDULUM_LENGTHS[0] / 9.8) * 1.15);
    expect(long / short).toBeGreaterThan(1.8);
    expect(long / short).toBeLessThan(2.2);
  });
  it('pendulum: a lighter bob takes the same time; weaker gravity takes longer', () => {
    const doc = build('pendulum');
    const steel = period(doc, 'x-long', 3);
    expect(period(setMaterial(doc, 'x-long', 'stone'), 'x-long', 3) / steel).toBeCloseTo(1, 1);
    expect(period(withWorld(doc, { gravity: [0, -1.6] }), 'x-short', -5) / period(doc, 'x-short', -5)).toBeGreaterThan(2);
  });
  it('balance: the beam stays level, and tips when the light block is moved in', () => {
    const doc = build('balance');
    let worst = 0;
    run(doc, 8, (sim) => (worst = Math.max(worst, Math.abs(sim.state('x-beam')!.angle))));
    expect(worst).toBeLessThan(0.06);
    const moved = updateBodies(doc, new Set(['x-light']), (b) => ({ ...b, pose: { ...b.pose, x: 2 } }));
    // Heavy side (the left) goes down: an anticlockwise turn.
    expect(run(moved, 4).state('x-beam')!.angle).toBeGreaterThan(0.2);
  });
  it('float: foam, wood and ice float; stone and steel sink; nothing escapes the tank', () => {
    const sim = run(build('float'), 9);
    for (const m of ['foam', 'wood', 'ice']) expect(sim.state(`x-${m}`)!.y, m).toBeGreaterThan(2.5);
    for (const m of ['stone', 'steel']) expect(sim.state(`x-${m}`)!.y, m).toBeLessThan(0.6);
    expect(sim.state('x-foam')!.y).toBeGreaterThan(sim.state('x-wood')!.y);
    for (const m of ['foam', 'wood', 'ice', 'stone', 'steel']) expect(Math.abs(sim.state(`x-${m}`)!.x), m).toBeLessThan(5);
  });
  it('magnet: the steel balls come to it and the wooden ones stay', () => {
    const sim = run(build('magnet'), 6);
    expect(sim.state('x-steel1')!.x).toBeGreaterThan(-0.8);
    expect(sim.state('x-steel2')!.x).toBeGreaterThan(-1.3);
    expect(sim.state('x-wood1')!.x).toBeCloseTo(2.4, 2);
    expect(sim.state('x-wood2')!.x).toBeCloseTo(3.6, 2);
  });
  it('wind: foam is carried furthest, then wood; the steel ball only creeps and the stone block stays', () => {
    const doc = build('wind');
    const sim = run(doc, 2.5);
    const moved = (id: string) => sim.state(id)!.x - doc.bodies.find((b) => b.id === id)!.pose.x;
    expect(moved('x-foam')).toBeGreaterThan(moved('x-wood') + 1);
    expect(moved('x-wood')).toBeGreaterThan(moved('x-steel') + 1);
    expect(moved('x-steel')).toBeLessThan(0.6);
    expect(Math.abs(moved('x-stone'))).toBeLessThan(0.02);
  });
  it('rocket: the same thrust gets the light sled going about three times as quickly', () => {
    const doc = build('rocket');
    const sim = run(doc, 1.5);
    const gone = (id: string) => sim.state(id)!.x - doc.bodies.find((b) => b.id === id)!.pose.x;
    expect(gone('x-heavy')).toBeGreaterThan(1.5);
    expect(gone('x-light') / gone('x-heavy')).toBeGreaterThan(2.5);
    expect(gone('x-light') / gone('x-heavy')).toBeLessThan(4);
    // Both stay on their tracks.
    expect(sim.state('x-light')!.y).toBeCloseTo(3.4, 1);
  });
  it('orbit: the ball goes round the planet again and again without landing or leaving; thrown harder, it escapes', () => {
    const doc = build('orbit');
    let turned = 0;
    let before = Math.PI / 2;
    let nearest = 99;
    let furthest = 0;
    run(doc, 30, (sim) => {
      const b = sim.state('x-moon')!;
      const d = Math.hypot(b.x, b.y - 5);
      nearest = Math.min(nearest, d);
      furthest = Math.max(furthest, d);
      const a = Math.atan2(b.y - 5, b.x);
      let step = a - before;
      if (step > Math.PI) step -= 2 * Math.PI;
      if (step < -Math.PI) step += 2 * Math.PI;
      turned += step;
      before = a;
    });
    expect(turned / (2 * Math.PI)).toBeGreaterThan(3);
    expect(nearest).toBeGreaterThan(3.8);
    expect(furthest).toBeLessThan(5.2);
    const harder = updateBodies(doc, new Set(['x-launcher']), (b) => ({ ...b, props: { ...b.props, kick: 6 } }));
    const gone = run(harder, 12).state('x-moon')!;
    expect(Math.hypot(gone.x, gone.y - 5)).toBeGreaterThan(30);
  });
  it('melt: the block by the heater goes first, the one in water next, the one by itself last; nothing melts on a freezing page but the heated one', () => {
    const gone: Record<string, number> = {};
    const ids = ['x-alone', 'x-heated', 'x-wet'];
    const sim = run(build('melt'), 75, (s) => {
      for (const id of ids) if (gone[id] === undefined && s.melted.get(id) === null) gone[id] = s.time;
    });
    expect(gone['x-heated']).toBeLessThan(gone['x-wet']! - 3);
    expect(gone['x-wet']).toBeLessThan(gone['x-alone']! - 20);
    expect(gone['x-alone']).toBeGreaterThan(55);
    // The two on dry ground turned into loose water, 0.64 m² of it each; the one in the pool just joined the pool.
    const drops = sim.drops()!.count;
    expect(drops).toBeGreaterThan((2 * 0.64) / DROP_AREA - 6);
    expect(drops).toBeLessThan((2 * 0.64) / DROP_AREA + 6);
    const cold = run(withWorld(build('melt'), { temperature: 20 }), 40);
    expect(cold.melted.has('x-alone')).toBe(false);
    expect(cold.melted.has('x-wet')).toBe(false);
    expect(cold.melted.get('x-heated')).toBeNull();
  });
  it('flow: the water ends up the same depth on both sides of the wall, with the boat afloat on it', { timeout: 30000 }, () => {
    const sim = run(build('flow'), 25);
    const d = sim.drops()!;
    let left = 0;
    for (let i = 0; i < d.count; i++) if (d.x[i]! < 0) left++;
    expect(d.count).toBeGreaterThan(350);
    expect(Math.abs(left - (d.count - left))).toBeLessThan(d.count * 0.12);
    // About 5.2 m² of water in a tank 6 m wide: the boat rides near 0.9 m up, not on the floor.
    expect(sim.state('x-boat')!.y).toBeGreaterThan(0.6);
    expect(sim.state('x-boat')!.y).toBeLessThan(1.3);
  });
  it('moon: weaker gravity means a higher and longer throw; with none the ball never comes back', () => {
    const top = (g: number) => {
      let best = 0;
      const sim = run(withWorld(build('moon'), { gravity: [0, -g] }), 4, (s) => (best = Math.max(best, s.state('x-ball')!.y)));
      return { best, end: sim.state('x-ball')! };
    };
    const earth = top(9.8);
    expect(earth.best).toBeGreaterThan(3.5);
    expect(earth.best).toBeLessThan(7);
    expect(earth.end.x).toBeGreaterThan(-6);
    expect(earth.end.x).toBeLessThan(13);
    expect(top(24).best).toBeLessThan(earth.best * 0.6);
    expect(top(1.6).best).toBeGreaterThan(earth.best * 2.5);
  });
});
