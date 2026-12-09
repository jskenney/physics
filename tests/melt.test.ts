import { describe, expect, it } from 'vitest';
import { DROP_AREA } from '../src/physics/fluid';
import { heaterWarmth, HEATER_REACH, MELT_IN_WATER, MELT_RATE, meltedShape, melts, meltSpeed } from '../src/physics/melt';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, parseScene, serializeScene, validateScene, type BodyDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';
import { ChainLog } from '../src/objectives/chain';

const box = (id: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'ice', shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ball = (id: string, x: number, y: number, r: number, material = 'ice'): BodyDef => ({ id, kind: 'dynamic', material, shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 } });
const ground = box('ground', 0, -0.5, 30, 0.5, { kind: 'fixed', material: 'earth' });
const scene = (bodies: BodyDef[], world: Partial<SceneDoc['world']> = {}): SceneDoc => {
  const doc = emptyScene();
  return validateScene({ ...doc, world: { ...doc.world, ...world }, bodies });
};
function run(doc: SceneDoc, seconds: number, each?: (sim: Simulation) => void) {
  const sim = new Simulation(doc, createPlanckWorld);
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    sim.stepOnce();
    each?.(sim);
  }
  return sim;
}

describe('what melts', () => {
  it('is ice the player made, not a puzzle\'s scenery, special parts, ice kept cold, or anything else', () => {
    expect(melts(box('a', 0, 0, 1, 1))).toBe(true);
    expect(melts(box('a', 0, 0, 1, 1, { kind: 'fixed' }))).toBe(true);
    expect(melts(box('a', 0, 0, 1, 1, { locked: true }))).toBe(false);
    expect(melts(box('a', 0, 0, 1, 1, { props: { role: 'water' } }))).toBe(false);
    expect(melts(box('a', 0, 0, 1, 1, { props: { cold: true } }))).toBe(false);
    expect(melts(box('a', 0, 0, 1, 1, { material: 'wood' }))).toBe(false);
    expect(melts(box('a', 0, 0, 1, 1, { kind: 'decor' }))).toBe(false);
  });
});

describe('the shape of melting ice', () => {
  it('a block loses the same from every side; a ball from its radius', () => {
    expect(meltedShape(box('a', 0, 0, 1, 0.5), 0.1)!.shapes).toEqual([{ type: 'box', hw: 0.9, hh: 0.4 }]);
    expect(meltedShape(ball('a', 0, 0, 0.3), 0.1)!.shapes[0]).toMatchObject({ type: 'circle' });
    expect((meltedShape(ball('a', 0, 0, 0.3), 0.1)!.shapes[0] as { r: number }).r).toBeCloseTo(0.2, 9);
    expect(meltedShape(box('a', 0, 0, 1, 0.5), 0)!.shapes).toEqual([{ type: 'box', hw: 1, hh: 0.5 }]);
  });
  it('a drawn line keeps its length and gets thinner, and its picture gets thinner with it', () => {
    const line: BodyDef = { id: 'l', kind: 'fixed', material: 'ice', shapes: [{ type: 'polyline', points: [[-3, 0], [3, 1]], thickness: 0.2 }], pose: { x: 0, y: 0, angle: 0 }, stroke: { points: [[-3, 0], [3, 1]], width: 0.2, closed: false } };
    const now = meltedShape(line, 0.05)!;
    expect(now.shapes[0]).toEqual({ type: 'polyline', points: [[-3, 0], [3, 1]], thickness: 0.1 });
    expect(now.stroke).toEqual({ points: [[-3, 0], [3, 1]], width: 0.1, closed: false });
  });
  it('a drawn outline shrinks towards its middle, picture and all', () => {
    const tri: BodyDef = { id: 't', kind: 'dynamic', material: 'ice', shapes: [{ type: 'polygon', points: [[0, 0], [2, 0], [0, 2]] }], pose: { x: 0, y: 0, angle: 0 }, stroke: { points: [[0, 0], [2, 0], [0, 2]], width: 0.1, closed: true } };
    const now = meltedShape(tri, 0.25)!;
    // 2 m across, so losing 0.25 m from each side leaves three quarters of the size, about the middle (1, 1).
    expect((now.shapes[0] as { points: number[][] }).points).toEqual([[0.25, 0.25], [1.75, 0.25], [0.25, 1.75]]);
    expect(now.stroke!.points).toEqual([[0.25, 0.25], [1.75, 0.25], [0.25, 1.75]]);
  });
  it('nothing is left once it is thinner than a sliver', () => {
    expect(meltedShape(box('a', 0, 0, 1, 0.1), 0.09)).toBeNull();
    expect(meltedShape(ball('a', 0, 0, 0.3), 0.28)).toBeNull();
    expect(meltedShape({ ...box('a', 0, 0, 1, 1), shapes: [{ type: 'polyline', points: [[0, 0], [1, 0]], thickness: 0.16 }] }, 0.07)).toBeNull();
  });
});

describe('ice in the simulation', () => {
  it('a block gets smaller, lighter, and sinks down onto the ground as it goes', () => {
    const sim = run(scene([ground, box('ice', 0, 0.5, 0.5, 0.5)]), 30);
    const s = sim.state('ice')!;
    const lost = MELT_RATE * 30;
    expect(lost).toBeCloseTo(0.18, 2);
    // Half a metre tall to begin with: its middle rests half its new height above the ground.
    expect(s.y).toBeCloseTo(0.5 - lost, 1);
    expect(s.mass).toBeCloseTo(0.9 * (1 - 2 * lost) ** 2, 1);
    const shown = sim.melted.get('ice')!;
    expect((shown.shapes[0] as { hw: number }).hw).toBeCloseTo(0.5 - lost, 2);
    expect(sim.meltCount).toBeGreaterThan(20);
  });
  it('thin ice goes first: a thin plank is gone while a thick block is still there', () => {
    const sim = run(scene([ground, box('thin', -3, 0.08, 1, 0.08), box('thick', 3, 0.5, 0.5, 0.5)]), 14);
    expect(sim.state('thin')).toBeUndefined();
    expect(sim.melted.get('thin')).toBeNull();
    expect(sim.state('thick')).toBeDefined();
  });
  it('what stood on it comes down when it has gone', () => {
    let top = 0;
    const sim = run(scene([ground, box('ice', 0, 0.15, 1, 0.15), ball('stone', 0, 0.6, 0.3, 'stone')]), 30, (s) => (top = Math.max(top, s.state('stone')!.y)));
    expect(top).toBeCloseTo(0.6, 1);
    expect(sim.state('stone')!.y).toBeCloseTo(0.3, 1);
    expect(sim.state('ice')).toBeUndefined();
  });
  it('a fixed ice ramp melts too, and reports that it melted away, once', () => {
    const ramp: BodyDef = { id: 'ramp', kind: 'fixed', material: 'ice', shapes: [{ type: 'polyline', points: [[-3, 2], [3, 1]], thickness: 0.16 }], pose: { x: 0, y: 0, angle: 0 } };
    const doc = scene([ground, ramp]);
    const sim = new Simulation(doc, createPlanckWorld);
    const log = new ChainLog(doc);
    let events = 0;
    for (let i = 0; i < 60 * 14; i++) {
      sim.stepOnce();
      events += sim.events.filter((e) => e.kind === 'melt').length;
      log.step(sim.events, (id) => sim.state(id));
    }
    expect(sim.state('ramp')).toBeUndefined();
    expect(events).toBe(1);
    expect(log.kinds).toEqual(['melt']);
  });
  it('melts faster in water', () => {
    const pool = box('pool', 0, 1.5, 4, 1.5, { kind: 'fixed', material: 'wood', props: { role: 'water' } });
    const left = (wet: boolean) => {
      const sim = run(scene([ground, ...(wet ? [pool] : []), box('ice', 0, 3.3, 0.4, 0.4)]), 12);
      return (sim.melted.get('ice')!.shapes[0] as { hw: number }).hw;
    };
    expect(left(false)).toBeCloseTo(0.4 - MELT_RATE * 12, 2);
    // Ice floats nine tenths under, so it melts nearly three times as fast.
    expect(0.4 - left(true)).toBeGreaterThan((0.4 - left(false)) * (MELT_IN_WATER - 0.6));
  });
  it('scenery, special parts and ice kept cold stay as they are; Reset brings melted ice back', () => {
    const doc = scene([ground, box('mine', -4, 0.3, 0.3, 0.3), box('scenery', 0, 0.3, 0.3, 0.3, { locked: true }), box('cold', 4, 0.3, 0.3, 0.3, { props: { cold: true } }), box('pad', 8, 0.3, 0.3, 0.3, { props: { role: 'trampoline' } })]);
    const sim = run(doc, 60);
    expect(sim.state('mine')).toBeUndefined();
    for (const id of ['scenery', 'cold', 'pad']) {
      expect(sim.state(id)!.mass, id).toBeCloseTo(0.9 * 0.36, 3);
      expect(sim.melted.has(id), id).toBe(false);
    }
    sim.reset();
    expect(sim.melted.size).toBe(0);
    expect(sim.state('mine')!.mass).toBeCloseTo(0.9 * 0.36, 3);
  });
  it('"cold" is part of a saved scene', () => {
    const doc = scene([box('a', 0, 0, 1, 1, { props: { cold: true } })]);
    expect(parseScene(serializeScene(doc))).toEqual(doc);
    expect(() => scene([box('a', 0, 0, 1, 1, { props: { cold: 'very' as unknown as boolean } })])).toThrow();
  });
});

describe('temperature', () => {
  const halfWidth = (sim: Simulation, id = 'ice') => (sim.melted.get(id)?.shapes[0] as { hw: number } | undefined)?.hw;
  it('an ordinary room is 66 °F; nothing melts at or below freezing; warmer melts faster in proportion', () => {
    expect(meltSpeed(66)).toBe(1);
    expect(meltSpeed(32)).toBe(0);
    expect(meltSpeed(20)).toBe(0);
    expect(meltSpeed(100)).toBeCloseTo(2, 9);
    const block = () => box('ice', 0, 0.5, 0.5, 0.5);
    const room = run(scene([ground, block()]), 10);
    expect(0.5 - halfWidth(room)!).toBeCloseTo(MELT_RATE * 10, 2);
    expect(0.5 - halfWidth(run(scene([ground, block()], { temperature: 66 }), 10))!).toBeCloseTo(0.5 - halfWidth(room)!, 6);
    const hot = run(scene([ground, block()], { temperature: 120 }), 10);
    expect((0.5 - halfWidth(hot)!) / (0.5 - halfWidth(room)!)).toBeCloseTo(88 / 34, 1);
    const frozen = run(scene([ground, block()], { temperature: 20 }), 30);
    expect(frozen.melted.size).toBe(0);
    expect(frozen.state('ice')!.mass).toBeCloseTo(0.9, 3);
  });
  it('is part of a saved scene, is asked of the simulation, and a silly value is refused', () => {
    const doc = scene([ground], { temperature: 90 });
    expect(parseScene(serializeScene(doc)).world.temperature).toBe(90);
    expect(new Simulation(doc, createPlanckWorld).warmth(0, 5)).toBe(90);
    expect(new Simulation(scene([ground]), createPlanckWorld).warmth(0, 5)).toBe(66);
    expect(() => scene([ground], { temperature: 5000 })).toThrow();
  });
});

describe('heater', () => {
  const heater = (x: number, rest: Partial<BodyDef> = {}) => box('heater', x, 0.5, 0.3, 0.5, { kind: 'fixed', material: 'steel', props: { role: 'heater' }, ...rest });
  const stop = box('stop', 1.5, 0.2, 0.15, 0.2, { kind: 'fixed', material: 'stone' });
  it('warms what is near, most right beside it and not at all beyond its reach', () => {
    expect(heaterWarmth(0)).toBe(150);
    expect(heaterWarmth(HEATER_REACH / 2)).toBeCloseTo(37.5, 6);
    expect(heaterWarmth(HEATER_REACH)).toBe(0);
    const sim = new Simulation(scene([ground, heater(0)]), createPlanckWorld);
    expect(sim.warmth(0, 0.5)).toBe(216);
    // Measured from its edge: the heater is 0.6 m wide, so 2.3 m from its middle is 2 m from it.
    expect(sim.warmth(2.3, 0.5)).toBeCloseTo(66 + 37.5, 0);
    expect(sim.warmth(9, 0.5)).toBe(66);
  });
  it('melts the ice near it much sooner than ice far away', () => {
    const sim = run(scene([ground, heater(0), box('near', 1, 0.3, 0.3, 0.3), box('far', 9, 0.3, 0.3, 0.3)]), 20);
    expect(sim.melted.get('near')).toBeNull();
    expect(sim.state('far')).toBeDefined();
  });
  it('melts ice on a freezing page, where nothing else would', () => {
    // (A stop behind the near block: ice skates off on its own meltwater otherwise.)
    const sim = run(scene([ground, heater(0), stop, box('near', 1, 0.3, 0.3, 0.3), box('far', 9, 0.3, 0.3, 0.3)], { temperature: 20 }), 30);
    expect(sim.melted.get('near')).toBeNull();
    expect(sim.melted.has('far')).toBe(false);
  });
  it('told to work on a signal, it warms nothing until the signal is on', () => {
    const timer = box('t', -9, 6, 0.2, 0.2, { kind: 'fixed', material: 'wood', props: { role: 'timer', signal: 1, seconds: 5 } });
    const doc = scene([ground, timer, stop, heater(0, { props: { role: 'heater', signal: 1 } }), box('ice', 1, 0.3, 0.3, 0.3)], { temperature: 20 });
    expect(run(doc, 4.5).melted.size).toBe(0);
    expect(run(doc, 30).melted.get('ice')).toBeNull();
  });
  it('is itself never melted, even made of ice', () => {
    const sim = run(scene([ground, heater(0, { material: 'ice' })]), 40);
    expect(sim.melted.size).toBe(0);
  });
});

describe('meltwater', () => {
  const water = (sim: Simulation) => {
    const d = sim.drops()!;
    const xs = [...d.x.subarray(0, d.count)];
    const ys = [...d.y.subarray(0, d.count)];
    return { count: d.count, xs, ys, minX: Math.min(...xs), maxX: Math.max(...xs), top: Math.max(...ys), bottom: Math.min(...ys) };
  };
  it('ice turns into the same amount of water, which stays when the ice has gone', () => {
    const sim = run(scene([ground, box('ice', 2, 0.3, 0.3, 0.3)]), 60);
    expect(sim.state('ice')).toBeUndefined();
    const w = water(sim);
    // 0.36 m² of ice, a drop for every DROP_AREA of it.
    expect(w.count).toBeGreaterThanOrEqual(Math.floor(0.36 / DROP_AREA) - 1);
    expect(w.count).toBeLessThanOrEqual(Math.ceil(0.36 / DROP_AREA));
    // It has run out flat along the ground, either side of where the ice stood.
    expect(w.top).toBeLessThan(0.3);
    expect(w.bottom).toBeGreaterThan(0);
    expect(w.minX).toBeLessThan(1.6);
    expect(w.maxX).toBeGreaterThan(2.4);
  });
  it('comes a little at a time as the ice shrinks', () => {
    const counts: number[] = [];
    run(scene([ground, box('ice', 0, 0.4, 0.4, 0.4)]), 16, (sim) => sim.steps % 240 === 0 && counts.push(sim.drops()!.count));
    expect(counts[0]).toBeGreaterThan(2);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1]!);
  });
  it('runs off a shelf and falls to the ground below, and runs down a slope', () => {
    const shelf = box('shelf', 0, 3, 0.12, 0.1, { kind: 'fixed', material: 'wood' });
    const off = water(run(scene([ground, shelf, box('ice', 0, 3.4, 0.3, 0.3)]), 40));
    expect(off.ys.filter((y) => y < 0.5).length).toBeGreaterThan(off.count * 0.6);
    const slope = box('slope', 0, 2, 5, 0.1, { kind: 'fixed', material: 'wood', pose: { x: 0, y: 2, angle: -0.3 } });
    const down = water(run(scene([ground, slope, box('ice', -3, 4.4, 0.3, 0.3, { kind: 'fixed' })]), 30));
    // The slope runs down to the right: the water has followed it, well away from under the ice.
    expect(down.xs.filter((x) => x > 0).length).toBeGreaterThan(down.count * 0.7);
  });
  it('gathers in a dip, level', () => {
    const left = box('l', -1.5, 0.5, 0.2, 0.5, { kind: 'fixed', material: 'stone' });
    const right = box('r', 1.5, 0.5, 0.2, 0.5, { kind: 'fixed', material: 'stone' });
    const w = water(run(scene([ground, left, right, box('ice', -0.8, 2.5, 0.4, 0.4, { kind: 'fixed' })], { temperature: 120 }), 45));
    expect(w.minX).toBeGreaterThan(-1.3);
    expect(w.maxX).toBeLessThan(1.3);
    // 0.64 m² in a trough 2.6 m wide: about a quarter of a metre deep, and the same at both ends.
    const depth = (from: number, to: number) => Math.max(...w.ys.filter((_y, i) => w.xs[i]! > from && w.xs[i]! < to));
    expect(depth(-1.3, -0.6)).toBeCloseTo(depth(0.6, 1.3), 1);
    expect(w.top).toBeGreaterThan(0.15);
    expect(w.top).toBeLessThan(0.45);
  });
  it('none is made in a pool, where it joins the pool, or on a freezing page', () => {
    const pool = box('pool', 0, 1, 4, 1, { kind: 'fixed', material: 'wood', props: { role: 'water' } });
    expect(run(scene([ground, pool, box('ice', 0, 2, 0.3, 0.3)]), 20).drops()!.count).toBeLessThan(4);
    expect(run(scene([ground, box('ice', 0, 0.3, 0.3, 0.3)], { temperature: 20 }), 10).drops()!.count).toBe(0);
  });
  it('makes the floor slippery: a rubber block that grips a gentle slope slides down it once meltwater runs under it', () => {
    const tilt = -0.25;
    const on = (along: number, up: number): [number, number] => [along * Math.cos(tilt) - up * Math.sin(tilt), 3 + along * Math.sin(tilt) + up * Math.cos(tilt)];
    const floor = box('floor', 0, 3, 8, 0.1, { kind: 'fixed', material: 'wood', pose: { x: 0, y: 3, angle: tilt } });
    const [bx, by] = on(0, 0.32);
    const block = box('b', bx, by, 0.3, 0.2, { material: 'rubber', pose: { x: bx, y: by, angle: tilt } });
    const [ix, iy] = on(-1.5, 1.5);
    const ice = box('ice', ix, iy, 0.4, 0.4, { kind: 'fixed' });
    const moved = (wet: boolean) => {
      const sim = run(scene([floor, block, ...(wet ? [ice] : [])], { temperature: 120 }), 12);
      return Math.hypot(sim.state('b')!.x - bx, sim.state('b')!.y - by);
    };
    expect(moved(false)).toBeLessThan(0.05);
    expect(moved(true)).toBeGreaterThan(1);
  });
  it('is cleared by Reset', () => {
    const sim = run(scene([ground, box('ice', 0, 0.3, 0.3, 0.3)]), 10);
    expect(sim.drops()!.count).toBeGreaterThan(3);
    sim.reset();
    expect(sim.drops()).toBeNull();
    sim.stepOnce();
    expect(sim.drops()!.count).toBe(0);
  });
});
