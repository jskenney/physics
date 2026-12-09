import { describe, expect, it } from 'vitest';
import { explain, nameOf, way, type Level } from '../src/explain/explain';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, validateScene, type BodyDef, type JointDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';

const scene = (bodies: BodyDef[], joints: JointDef[] = [], world: Partial<SceneDoc['world']> = {}): SceneDoc => {
  const d = emptyScene();
  return validateScene({ ...d, world: { ...d.world, ...world }, bodies, joints });
};
const box = (id: string, m: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: m, shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ball = (id: string, m: string, x: number, y: number, r = 0.2): BodyDef => ({ id, kind: 'dynamic', material: m, shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 } });
const ground = box('ground', 'earth', 0, -0.5, 60, 0.5, { kind: 'fixed' });
function told(doc: SceneDoc, seconds: number, level: Level, id = 'b') {
  const sim = new Simulation(doc, createPlanckWorld);
  sim.watch(id);
  for (let i = 0; i < Math.round(seconds / STEP); i++) sim.stepOnce();
  const e = explain({ body: doc.bodies.find((b) => b.id === id)!, state: sim.state(id)!, forces: sim.forces(), gravity: doc.world.gravity as [number, number], other: (o) => doc.bodies.find((b) => b.id === o) }, level);
  return { ...e, all: e.lines.map((l) => `${l.text} ${l.formula ?? ''}`).join('\n') };
}

describe('names and directions', () => {
  it('names things by what they are', () => {
    expect(nameOf(ball('b', 'wood', 0, 0))).toBe('the wooden ball');
    expect(nameOf(box('b', 'steel', 0, 0, 1, 1))).toBe('the steel block');
    expect(nameOf(ground)).toBe('the ground');
    expect(nameOf(box('f', 'steel', 0, 0, 1, 1, { props: { role: 'fan' } }))).toBe('the fan');
    expect(nameOf(box('w', 'ice', 0, 0, 1, 1, { props: { role: 'water' } }))).toBe('the water');
  });
  it('says which way a push points', () => {
    expect(way(0, -3)).toBe('down');
    expect(way(2, 0.1)).toBe('to the right');
    expect(way(-1, 1)).toBe('up and to the left');
  });
});

describe('explaining a falling stone', () => {
  const doc = scene([box('b', 'stone', 0, 20, 0.2, 0.2)]);
  it('simply: gravity pulls it down and it goes faster, with no numbers', () => {
    const e = told(doc, 0.5, 'little');
    expect(e.name).toBe('the stone block');
    expect(e.headline).toBe('Falling, faster and faster');
    expect(e.all).toContain('Gravity is pulling it down.');
    expect(e.all).toContain('go faster');
    expect(e.all).not.toMatch(/\d/);
  });
  it('with numbers: its weight in newtons, and what the pushes add up to', () => {
    const e = told(doc, 0.5, 'explorer');
    expect(e.all).toContain('Gravity pulls it down with 4.1 N');
    expect(e.all).toMatch(/add up to 4\.\d N down, so it is speeding up/);
    expect(e.all).toMatch(/Speed 4\.9 m\/s, going down/);
  });
  it('with formulas: W = m·g, a = ΣF/m close to g, momentum and energy', () => {
    const e = told(doc, 0.5, 'master');
    expect(e.all).toContain('W = m × g = 0.42 kg × 9.8 m/s² = 4.1 N');
    expect(e.all).toMatch(/a = ΣF \/ m = 4\.\d N \/ 0\.42 kg = 9\.[78] m\/s² down/);
    expect(e.all).toContain('p = m × v');
    expect(e.all).toContain('KE = ½ × m × v²');
    expect(e.all).toContain('PE = m × g × h');
  });
});

describe('explaining other situations', () => {
  it('a block at rest: held up by the ground, balanced, Newton’s first law', () => {
    const doc = scene([ground, box('b', 'stone', 0, 0.2, 0.2, 0.2)]);
    expect(told(doc, 2, 'little').headline).toBe('Sitting still');
    expect(told(doc, 2, 'little').all).toContain('The ground is holding it up.');
    expect(told(doc, 2, 'little').all).toContain('balanced, so it stays put');
    expect(told(doc, 2, 'explorer').all).toContain('cancel out');
    expect(told(doc, 2, 'master').all).toContain('ΣF ≈ 0');
    expect(told(doc, 2, 'master').all).toContain('Normal force');
  });

  it('a block that stays on a slope: friction grips it, with the limit μ × N shown', () => {
    const th = 0.3;
    const slope: BodyDef = { id: 's', kind: 'fixed', material: 'rubber', shapes: [{ type: 'box', hw: 10, hh: 0.2 }], pose: { x: 0, y: 0, angle: -th } };
    const b: BodyDef = { id: 'b', kind: 'dynamic', material: 'rubber', shapes: [{ type: 'box', hw: 0.2, hh: 0.2 }], pose: { x: Math.sin(th) * 0.4, y: Math.cos(th) * 0.4, angle: -th } };
    expect(told(scene([slope, b]), 2, 'little').all).toContain('It is gripping the rubber ramp, so it does not slip.');
    expect(told(scene([slope, b]), 2, 'master').all).toMatch(/limit μ × N = 0\.90 × 1\.6 N = 1\.5 N/);
  });

  it('a ball rolling on the flat, a ball in the wind, steel by a magnet, wood afloat, a weight on a spring, a drifter in space', () => {
    const rolling = scene([ground, { id: 's', kind: 'fixed', material: 'wood', shapes: [{ type: 'box', hw: 3, hh: 0.1 }], pose: { x: -6, y: 1.5, angle: -0.4 } }, ball('b', 'wood', -8, 3.2)]);
    expect(told(rolling, 1, 'little').headline).toMatch(/^Rolling/);
    const windy = told(scene([ball('b', 'foam', 0, 0)], [], { gravity: [0, 0], wind: 2 }), 0.2, 'little');
    expect(windy.all).toContain('The wind is pushing it to the right.');
    const mag = told(scene([box('m', 'steel', 2, 0, 0.4, 0.4, { kind: 'fixed', props: { role: 'magnet' } }), ball('b', 'steel', 0, 0)], [], { gravity: [0, 0] }), 0.2, 'master');
    expect(mag.all).toContain('Magnetic pull');
    expect(mag.all).toMatch(/F = m × K \/ d² = \d/);
    const afloat = told(scene([box('p', 'ice', 0, 2, 4, 2, { kind: 'fixed', props: { role: 'water' } }), box('b', 'wood', 0, 4.2, 0.4, 0.4)]), 12, 'explorer');
    expect(afloat.headline).toBe('Floating, quite still');
    expect(afloat.all).toContain('The water pushes it up with 3.8 N');
    const sprung = told(scene([box('b', 'stone', 0, 3, 0.2, 0.2)], [{ id: 'j', type: 'spring', a: 'b', b: null, anchor: [0, 3], anchorB: [0, 5] }]), 8, 'master');
    expect(sprung.headline).toBe('Hanging still');
    expect(sprung.all).toContain('F = k × x = 4.1 N, up');
    const space = told(scene([ball('b', 'wood', 0, 0)], [], { gravity: [0, 0] }), 1, 'little');
    expect(space.headline).toBe('Floating in space, quite still');
    expect(space.all).toContain('Nothing is pushing or pulling it.');
  });
});
