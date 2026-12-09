import { describe, expect, it } from 'vitest';
import { DROP_AREA, MAX_DROPS } from '../src/physics/fluid';
import { createPlanckWorld, TAP_RATE } from '../src/physics/planck';
import { emptyScene, parseScene, serializeScene, validateScene, type BodyDef, type JointDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';
import { ChainLog } from '../src/objectives/chain';
import type { PartEvent } from '../src/physics/adapter';

const box = (id: string, material: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material, shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const fixed = (id: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}) => box(id, 'stone', x, y, hw, hh, { kind: 'fixed', ...rest });
const ground = fixed('ground', 0, -0.5, 30, 0.5);
const liquid = (id: string, x: number, y: number, hw: number, hh: number) => box(id, 'ice', x, y, hw, hh, { kind: 'fixed', props: { role: 'liquid' } });
/** A tank 6 m wide inside, with walls 4 m tall. */
const tank = [fixed('left', -3.2, 2, 0.2, 2), fixed('right', 3.2, 2, 0.2, 2)];
const scene = (bodies: BodyDef[], joints: JointDef[] = [], world: Partial<SceneDoc['world']> = {}): SceneDoc => {
  const doc = emptyScene();
  return validateScene({ ...doc, world: { ...doc.world, ...world }, bodies, joints });
};
function run(doc: SceneDoc, seconds: number, each?: (sim: Simulation) => void) {
  const sim = new Simulation(doc, createPlanckWorld);
  const events: PartEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    sim.stepOnce();
    events.push(...sim.events);
    each?.(sim);
  }
  return { sim, events };
}
function water(sim: Simulation) {
  const d = sim.drops()!;
  const xs = [...d.x.subarray(0, d.count)];
  const ys = [...d.y.subarray(0, d.count)];
  /** The highest drop in a strip of the tank. */
  const level = (from: number, to: number) => Math.max(-9, ...ys.filter((_y, i) => xs[i]! > from && xs[i]! < to));
  return { count: d.count, xs, ys, level, top: Math.max(...ys), bottom: Math.min(...ys), minX: Math.min(...xs), maxX: Math.max(...xs) };
}

describe('loose water', () => {
  it('a drawing of it becomes drops at Play, as many as its area asks for, and is not a body', () => {
    const { sim, events } = run(scene([ground, ...tank, liquid('w', 0, 0.6, 1, 0.5)]), 0.05);
    const w = water(sim);
    expect(w.count).toBeGreaterThan((2 * 1) / DROP_AREA * 0.9);
    expect(w.count).toBeLessThan((2 * 1) / DROP_AREA * 1.1);
    expect(sim.state('w')).toBeUndefined();
    expect(sim.ids()).not.toContain('w');
    expect(events.filter((e) => e.kind === 'pour')).toEqual([{ kind: 'pour', body: 'w' }]);
    // Before Play there is nothing to show but the drawing.
    expect(new Simulation(scene([ground, liquid('w', 0, 0.6, 1, 0.5)]), createPlanckWorld).drops()).toBeNull();
  });
  it('a block of it let go at one end of a tank spreads out, comes to rest level, and keeps its amount', () => {
    const { sim } = run(scene([ground, ...tank, liquid('w', -2, 1, 0.9, 0.9)]), 12);
    const w = water(sim);
    const start = Math.round((1.8 * 1.8) / DROP_AREA);
    expect(Math.abs(w.count - start)).toBeLessThan(start * 0.1);
    // 3.24 m² in a tank 6 m wide: about 0.54 m deep, at both ends alike.
    for (const [a, b] of [[-2.9, -2], [-0.5, 0.5], [2, 2.9]]) {
      expect(w.level(a!, b!), `level ${a}..${b}`).toBeGreaterThan(0.4);
      expect(w.level(a!, b!), `level ${a}..${b}`).toBeLessThan(0.72);
    }
    expect(Math.abs(w.level(-2.9, -2) - w.level(2, 2.9))).toBeLessThan(0.12);
    // It is inside the tank, resting on the floor, and has gone quiet.
    expect(w.minX).toBeGreaterThan(-3.05);
    expect(w.maxX).toBeLessThan(3.05);
    expect(w.bottom).toBeGreaterThan(0);
    const before = water(sim).ys.slice();
    for (let i = 0; i < 30; i++) sim.stepOnce();
    const after = water(sim).ys;
    const moved = after.reduce((sum, y, i) => sum + Math.abs(y - before[i]!), 0) / after.length;
    expect(moved).toBeLessThan(0.02);
  });
  it('finds its own level through a gap under a wall', { timeout: 60000 }, () => {
    // A wall down the middle of the tank that stops 0.45 m short of the floor; all the water starts on the left.
    const wall = fixed('wall', 0, 2.45, 0.15, 2);
    const { sim } = run(scene([ground, ...tank, wall, liquid('w', -1.6, 1.2, 1.3, 1)]), 20);
    const w = water(sim);
    // The same amount of water on each side, to within a tenth, and so the same depth.
    const left = w.xs.filter((x) => x < 0).length;
    const right = w.count - left;
    expect(Math.abs(left - right)).toBeLessThan(w.count * 0.1);
    expect(Math.abs(w.level(-2.9, -0.4) - w.level(0.4, 2.9))).toBeLessThan(0.2);
  });
  it('wood floats in it about half under, stone and steel sink through it, and it rises when they go in', { timeout: 60000 }, () => {
    const rest = (material: string) => {
      const { sim } = run(scene([ground, ...tank, liquid('w', 0, 0.75, 2.9, 0.7), box('b', material, 0, 2.2, 0.3, 0.3)]), 10);
      return { y: sim.state('b')!.y, surface: water(sim).level(1.5, 2.9), vy: sim.state('b')!.vy };
    };
    const wood = rest('wood');
    const foam = rest('foam');
    const stone = rest('stone');
    const steel = rest('steel');
    // Wood: its middle a little below the surface. Foam: riding on top.
    expect(wood.y).toBeGreaterThan(wood.surface - 0.35);
    expect(wood.y).toBeLessThan(wood.surface + 0.1);
    expect(foam.y).toBeGreaterThan(wood.y + 0.1);
    expect(Math.abs(wood.vy)).toBeLessThan(0.1);
    expect(stone.y).toBeLessThan(0.5);
    expect(steel.y).toBeLessThan(0.4);
    const empty = water(run(scene([ground, ...tank, liquid('w', 0, 0.75, 2.9, 0.7)]), 10).sim).level(1.5, 2.9);
    expect(steel.surface).toBeGreaterThan(empty + 0.01);
  });
  it('pushes things along: water let go behind a ball carries it down a channel', () => {
    const ball: BodyDef = { id: 'ball', kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.25 }], pose: { x: -1.2, y: 0.25, angle: 0 } };
    const gate = fixed('back', -3.2, 1, 0.2, 1);
    const still = run(scene([ground, gate, ball]), 4).sim.state('ball')!.x;
    const carried = run(scene([ground, gate, ball, liquid('w', -2.2, 0.8, 0.8, 0.75)]), 4).sim.state('ball')!.x;
    expect(still).toBeCloseTo(-1.2, 1);
    // A metre and a half or more from where it lay.
    expect(carried).toBeGreaterThan(0.3);
  });
  it('turns a water wheel', () => {
    // Paddles on a pinned hub, under a tap set to one side of the axle.
    const hub: BodyDef = { id: 'wheel', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 1, hh: 0.06 }, { type: 'box', hw: 0.06, hh: 1 }], pose: { x: 0, y: 2, angle: 0 } };
    const tap = fixed('tap', 0.7, 4, 0.2, 0.2, { props: { role: 'tap', dir: 3 } });
    const { sim } = run(scene([ground, hub, tap], [{ id: 'axle', type: 'revolute', a: 'wheel', b: null, anchor: [0, 2] }]), 8);
    // Water falling on the right-hand paddle turns it clockwise, round and round.
    expect(sim.state('wheel')!.angle).toBeLessThan(-3);
  });
  it('held in a cup that is carried, it goes with the cup; tipped out, it pours', () => {
    const cup: BodyDef = { id: 'cup', kind: 'dynamic', material: 'steel', shapes: [{ type: 'box', hw: 0.8, hh: 0.08 }, { type: 'box', hw: 0.08, hh: 0.6, c: [-0.72, 0.6] }, { type: 'box', hw: 0.08, hh: 0.6, c: [0.72, 0.6] }], pose: { x: -4, y: 0.1, angle: 0 } };
    const track: JointDef = { id: 's', type: 'slider', a: 'cup', b: null, anchor: [-4, 0.1], anchorB: [2, 0.1], params: { motor: true, motorSpeed: 1 } };
    const { sim } = run(scene([ground, cup, liquid('w', -4, 0.6, 0.55, 0.35)], [track]), 7);
    const w = water(sim);
    expect(sim.state('cup')!.x).toBeCloseTo(2, 1);
    const inCup = w.xs.filter((x, i) => Math.abs(x - 2) < 0.7 && w.ys[i]! > 0.15).length;
    expect(inCup).toBeGreaterThan(w.count * 0.8);
  });
  it('a still pool swallows loose water that reaches it, and water that falls off the page is forgotten', () => {
    const pool = box('pool', 'wood', 0, 0.5, 2, 0.5, { kind: 'fixed', props: { role: 'water' } });
    const into = run(scene([ground, pool, liquid('w', 0, 3, 0.8, 0.5)]), 5);
    expect(water(into.sim).count).toBe(0);
    const off = run(scene([liquid('w', 0, 3, 0.8, 0.5)]), 12);
    expect(off.sim.drops()!.count).toBe(0);
  });
  it('goes round a planet, and hangs where it is with no gravity', () => {
    const planet: BodyDef = { id: 'p', kind: 'fixed', material: 'stone', shapes: [{ type: 'circle', r: 1.5 }], pose: { x: 0, y: 0, angle: 0 }, props: { role: 'planet' } };
    const { sim } = run(scene([planet, liquid('w', 0, 2.6, 0.5, 0.3)], [], { gravity: [0, 0] }), 12);
    const w = water(sim);
    // It has fallen onto the planet and spread out over it, wider than it began, and none has got away.
    const dist = w.xs.map((x, i) => Math.hypot(x, w.ys[i]!));
    expect(Math.max(...dist)).toBeLessThan(2.3);
    expect(Math.min(...dist)).toBeGreaterThan(1.5);
    expect(w.maxX - w.minX).toBeGreaterThan(1.6);
    const adrift = water(run(scene([liquid('w', 0, 2.6, 0.5, 0.3)], [], { gravity: [0, 0] }), 3).sim);
    expect(adrift.top).toBeLessThan(3.4);
    expect(adrift.bottom).toBeGreaterThan(1.8);
  });
  it('is saved with the scene like any other drawing', () => {
    const doc = scene([ground, liquid('w', 0, 1, 1, 0.5), fixed('tap', 3, 3, 0.2, 0.2, { props: { role: 'tap', dir: 3, signal: 1 } })]);
    expect(parseScene(serializeScene(doc))).toEqual(doc);
  });
});

describe('tap', () => {
  const tap = (rest: Partial<BodyDef> = {}) => fixed('tap', 0, 3, 0.2, 0.2, { props: { role: 'tap', dir: 3 }, ...rest });
  it('pours along its arrow at a steady rate, and counts as a happening once', () => {
    const doc = scene([ground, tap()]);
    const { sim, events } = run(doc, 2);
    const w = water(sim);
    expect(w.count).toBeGreaterThan(TAP_RATE * 2 * 0.9);
    expect(w.count).toBeLessThanOrEqual(TAP_RATE * 2 + 1);
    // Downwards: all of it is below the tap.
    expect(w.top).toBeLessThan(2.85);
    expect(events.filter((e) => e.kind === 'pour')).toHaveLength(1);
    const log = new ChainLog(doc);
    log.step(events, () => undefined);
    expect(log.kinds).toEqual(['pour']);
    const sideways = water(run(scene([ground, tap({ props: { role: 'tap', dir: 0 } })]), 1).sim);
    expect(sideways.maxX).toBeGreaterThan(1);
    expect(sideways.minX).toBeGreaterThan(0.2);
  });
  it('told to work on a signal, it pours only while the signal is on', () => {
    const timer = fixed('t', -8, 5, 0.2, 0.2, { props: { role: 'timer', signal: 2, seconds: 2 } });
    const doc = scene([ground, timer, tap({ props: { role: 'tap', dir: 3, signal: 2 } })]);
    expect(run(doc, 1.9).sim.drops()!.count).toBe(0);
    expect(run(doc, 3).sim.drops()!.count).toBeGreaterThan(30);
  });
  it('stops when there is as much water as the page can hold', () => {
    const { sim } = run(scene([ground, ...tank, tap(), tap({ id: 'tap2', pose: { x: 1, y: 3, angle: 0 } }), tap({ id: 'tap3', pose: { x: -1, y: 3, angle: 0 } })]), 12);
    expect(sim.drops()!.count).toBe(MAX_DROPS);
  });
});

describe('how much water costs', () => {
  it('a full page of water in a tank takes only a few milliseconds a step', () => {
    const sim = new Simulation(scene([ground, ...tank, liquid('a', 0, 1.4, 2.9, 1.3)]), createPlanckWorld);
    for (let i = 0; i < 60; i++) sim.stepOnce();
    expect(sim.drops()!.count).toBeGreaterThan(500);
    const t0 = performance.now();
    for (let i = 0; i < 120; i++) sim.stepOnce();
    const each = (performance.now() - t0) / 120;
    // A frame is 16.7 ms. It takes about 3 ms here; the limit leaves room for a much slower machine.
    expect(each).toBeLessThan(12);
  });
});

describe('splashing into loose water', () => {
  it('a stone dropped into a tank of loose water reports one splash; one lowered in gently reports none', async () => {
    const { createPlanckWorld } = await import('../src/physics/planck');
    const { emptyScene, validateScene } = await import('../src/scene/schema');
    const { Simulation, STEP } = await import('../src/sim/simulation');
    type B = import('../src/scene/schema').BodyDef;
    const fx = (id: string, x: number, y: number, hw: number, hh: number, props?: B['props']): B => ({ id, kind: 'fixed', material: 'stone', shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...(props ? { props } : {}) });
    const tank = [fx('floor', 0, -0.25, 6, 0.25), fx('l', -2, 1.5, 0.15, 1.5), fx('r', 2, 1.5, 0.15, 1.5), fx('w', 0, 0.6, 1.8, 0.55, { role: 'liquid' })];
    const count = (y: number) => {
      const doc = validateScene({ ...emptyScene(), bodies: [...tank, { id: 'rock', kind: 'dynamic', material: 'stone', shapes: [{ type: 'box', hw: 0.3, hh: 0.3 }], pose: { x: 0, y, angle: 0 } }] });
      const sim = new Simulation(doc, createPlanckWorld);
      let splashes = 0;
      for (let i = 0; i < Math.round(4 / STEP); i++) {
        sim.stepOnce();
        splashes += sim.events.filter((e) => e.kind === 'splash' && e.other === 'rock').length;
      }
      return splashes;
    };
    expect(count(6)).toBe(1);
    expect(count(1.6)).toBe(0);
    // Drops also carry their speed, which is what foam is drawn from.
    const sim = new Simulation(validateScene({ ...emptyScene(), bodies: tank }), createPlanckWorld);
    for (let i = 0; i < 30; i++) sim.stepOnce();
    const d = sim.drops()!;
    expect(d.vx.length).toBe(d.x.length);
    expect(Number.isFinite(d.vy[0]!)).toBe(true);
  });
});

describe('wetness', () => {
  it('a thing in a pool is wet for as long as it floats there; a thing that never touched water is not', async () => {
    const { createPlanckWorld, DRIES_IN } = await import('../src/physics/planck');
    const { emptyScene, validateScene } = await import('../src/scene/schema');
    const { Simulation, STEP } = await import('../src/sim/simulation');
    type B = import('../src/scene/schema').BodyDef;
    const pool: B = { id: 'pool', kind: 'fixed', material: 'ice', shapes: [{ type: 'box', hw: 3, hh: 1 }], pose: { x: 0, y: 1, angle: 0 }, props: { role: 'water' } };
    const floor: B = { id: 'floor', kind: 'fixed', material: 'stone', shapes: [{ type: 'box', hw: 20, hh: 0.25 }], pose: { x: 0, y: -0.25, angle: 0 } };
    const ball: B = { id: 'ball', kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.2 }], pose: { x: 0, y: 0.75, angle: 0 } };
    const dry: B = { id: 'dry', kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.2 }], pose: { x: 8, y: 0.2, angle: 0 } };
    const sim = new Simulation(validateScene({ ...emptyScene(), bodies: [floor, pool, ball, dry] }), createPlanckWorld);
    const amount = (id: string) => sim.wetness().find((w) => w.id === id)?.amount ?? 0;
    for (let i = 0; i < 60; i++) sim.stepOnce();
    expect(amount('ball')).toBeCloseTo(1, 1);
    expect(amount('dry')).toBe(0);
    // With no pool at all, nothing is wet.
    const next = validateScene({ ...emptyScene(), bodies: [floor, ball, dry] });
    const out = new Simulation(next, createPlanckWorld);
    for (let i = 0; i < 30; i++) out.stepOnce();
    expect(out.wetness()).toEqual([]);
    // In the first run, keep going with the ball floating: still fully wet however long it floats.
    for (let i = 0; i < Math.round((DRIES_IN + 2) / STEP); i++) sim.stepOnce();
    expect(amount('ball')).toBeCloseTo(1, 1);
  });
});
