import { describe, expect, it } from 'vitest';
import { MELT_IN_WATER, MELT_RATE, meltedShape, melts } from '../src/physics/melt';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, parseScene, serializeScene, validateScene, type BodyDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';
import { ChainLog } from '../src/objectives/chain';

const box = (id: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'ice', shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ball = (id: string, x: number, y: number, r: number, material = 'ice'): BodyDef => ({ id, kind: 'dynamic', material, shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 } });
const ground = box('ground', 0, -0.5, 30, 0.5, { kind: 'fixed', material: 'earth' });
const scene = (bodies: BodyDef[]): SceneDoc => validateScene({ ...emptyScene(), bodies });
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
