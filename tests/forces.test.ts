import { describe, expect, it } from 'vitest';
import { createPlanckWorld, FAN_RANGE, MAGNET_RANGE } from '../src/physics/planck';
import { emptyScene, parseScene, serializeScene, validateScene, type BodyDef, type JointDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';
import type { PartEvent } from '../src/physics/adapter';

const box = (id: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ball = (id: string, x: number, y: number, material = 'wood', r = 0.3): BodyDef => ({ id, kind: 'dynamic', material, shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 } });
const ground = box('ground', 0, -0.5, 40, 0.5, { kind: 'fixed', material: 'earth' });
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

/** A tank of water 8 m wide whose surface is at y = 3, with a floor under it. */
const water = box('water', 0, 1.5, 4, 1.5, { kind: 'fixed', props: { role: 'water' } });

describe('water', () => {
  it('floats what is lighter than water and sinks what is heavier', () => {
    const { sim } = run(scene([ground, water, ball('wood', -3, 4, 'wood'), ball('foam', -1.5, 4, 'foam'), ball('ice', 0, 4, 'ice'), ball('stone', 1.5, 4, 'stone'), ball('steel', 3, 4, 'steel')]), 8);
    const y = (id: string) => sim.state(id)!.y;
    for (const id of ['wood', 'foam', 'ice']) expect(y(id), id).toBeGreaterThan(2.6);
    for (const id of ['stone', 'steel']) expect(y(id), id).toBeLessThan(0.4);
    // The lighter a floating thing is, the higher it rides.
    expect(y('foam')).toBeGreaterThan(y('wood'));
    expect(y('wood')).toBeGreaterThan(y('ice'));
    // Floating things come to rest instead of bobbing for ever.
    expect(Math.abs(sim.state('wood')!.vy)).toBeLessThan(0.05);
  });
  it('lets a floating block settle with about the right share of itself under water', () => {
    const { sim } = run(scene([ground, water, box('raft', 0, 3.5, 1, 0.5)]), 8);
    // Wood weighs 0.6 of water, so 60% of a 1 m tall block is under: its middle sits 0.1 m below the surface.
    expect(sim.state('raft')!.y).toBeCloseTo(2.9, 1);
  });
  it('slows what sinks through it', () => {
    const fall = (wet: boolean) => {
      let fastest = 0;
      run(scene([ground, ...(wet ? [water] : []), ball('s', 0, 3.2, 'steel')]), 0.7, (sim) => (fastest = Math.max(fastest, -sim.state('s')!.vy)));
      return fastest;
    };
    expect(fall(true)).toBeLessThan(fall(false) * 0.6);
  });
  it('is not solid, stays where it is drawn, and reports a splash once', () => {
    const { sim, events } = run(scene([ground, { ...water, kind: 'dynamic' }, ball('s', 0, 6, 'steel')]), 4);
    expect(sim.state('water')!.y).toBe(1.5);
    expect(sim.state('s')!.y).toBeLessThan(0.4);
    expect(events.filter((e) => e.kind === 'splash')).toEqual([{ kind: 'splash', body: 'water', other: 's' }]);
  });
  it('works as a decoration too, and does nothing with gravity switched off', () => {
    const { sim } = run(scene([ground, { ...water, kind: 'decor' }, ball('w', 0, 4)]), 6);
    expect(sim.state('w')!.y).toBeGreaterThan(2.6);
    const still = run(scene([water, ball('w', 0, 2)], [], { gravity: [0, 0] }), 3);
    expect(still.sim.state('w')!.y).toBeCloseTo(2, 3);
  });
});

describe('fan', () => {
  const fan = (dir: number, rest: Partial<BodyDef> = {}) => box('fan', 0, 0.3, 0.6, 0.3, { kind: 'fixed', props: { role: 'fan', dir }, ...rest });
  it('holds a light ball up in its stream, higher the lighter it is, and cannot lift steel', () => {
    const height = (material: string) => {
      const ys: number[] = [];
      run(scene([ground, fan(1), ball('b', 0, 2, material)]), 20, (sim) => ys.push(sim.state('b')!.y));
      const late = ys.slice(-300);
      return late.reduce((a, b) => a + b, 0) / late.length;
    };
    const foam = height('foam');
    const wood = height('wood');
    expect(wood).toBeGreaterThan(1.5);
    expect(foam).toBeGreaterThan(wood + 1);
    expect(foam).toBeLessThan(0.3 + FAN_RANGE);
    expect(height('steel')).toBeLessThan(1);
  });
  it('blows along its arrow only, and only what is in front of it', () => {
    const { sim } = run(scene([fan(0), ball('front', 2, 0.3, 'foam'), ball('behind', -2, 0.3, 'foam'), ball('above', 2, 3, 'foam')], [], { gravity: [0, 0] }), 2);
    expect(sim.state('front')!.x).toBeGreaterThan(4);
    expect(sim.state('behind')!.x).toBeCloseTo(-2, 1);
    expect(sim.state('above')!.x).toBeCloseTo(2, 1);
  });
  it('turns with the drawing it is on', () => {
    const { sim } = run(scene([ground, fan(0, { pose: { x: 0, y: 0.3, angle: Math.PI } }), ball('b', -2, 0.3, 'foam')]), 2);
    expect(sim.state('b')!.x).toBeLessThan(-4);
  });
  it('does not reach past its range', () => {
    const { sim } = run(scene([ground, fan(0), ball('far', FAN_RANGE + 1, 0.3, 'foam')]), 2);
    expect(sim.state('far')!.x).toBeCloseTo(FAN_RANGE + 1, 1);
  });
});

describe('wind', () => {
  it('blows light things along and leaves heavy ones nearly where they were', () => {
    const { sim } = run(scene([ground, ball('foam', 0, 0.3, 'foam'), ball('steel', 0, 3, 'steel')], [], { wind: 2 }), 3);
    expect(sim.state('foam')!.x).toBeGreaterThan(5);
    expect(Math.abs(sim.state('steel')!.x)).toBeLessThan(2.5);
    const back = run(scene([ground, ball('foam', 0, 0.3, 'foam')], [], { wind: -2 }), 3);
    expect(back.sim.state('foam')!.x).toBeLessThan(-5);
  });
  it('is part of a saved scene, and a silly value is refused', () => {
    const doc = scene([ground], [], { wind: 1 });
    expect(parseScene(serializeScene(doc)).world.wind).toBe(1);
    expect(() => scene([ground], [], { wind: 99 })).toThrow();
  });
});

describe('thruster', () => {
  it('pushes a cart along its arrow, and faster than the cart would go without it', () => {
    const cart = (role: boolean) => {
      const { sim } = run(scene([{ ...ground, material: 'ice' }, box('c', 0, 0.25, 0.8, 0.25, { material: 'ice', ...(role ? { props: { role: 'thruster' as const, dir: 0 } } : {}) })]), 2);
      return sim.state('c')!.x;
    };
    expect(cart(true)).toBeGreaterThan(5);
    expect(cart(false)).toBeCloseTo(0, 2);
  });
  it('lifts itself and what it is glued to when pointed up, and follows the body as it turns', () => {
    const { sim } = run(scene([ground, box('r', 0, 0.5, 0.3, 0.5, { props: { role: 'thruster', dir: 1 } }), box('load', 0, 1.2, 0.3, 0.2)], [{ id: 'j', type: 'weld', a: 'r', b: 'load', anchor: [0, 1] }]), 1.5);
    expect(sim.state('r')!.y).toBeGreaterThan(4);
    expect(sim.state('load')!.y).toBeGreaterThan(sim.state('r')!.y);
  });
  it('does nothing on a fixed drawing', () => {
    const { sim } = run(scene([ground, box('r', 0, 3, 0.3, 0.5, { kind: 'fixed', props: { role: 'thruster', dir: 1 } })]), 1);
    expect(sim.state('r')!.y).toBe(3);
  });
});

describe('magnet', () => {
  const magnet = box('m', 0, 3, 0.4, 0.3, { kind: 'fixed', material: 'steel', props: { role: 'magnet' } });
  it('lifts steel that is close, leaves wood alone, and leaves steel that is out of reach', () => {
    const { sim } = run(scene([ground, magnet, ball('near', 0.2, 2.2, 'steel', 0.2), ball('wood', -0.5, 2.2, 'wood', 0.2), ball('far', MAGNET_RANGE + 2, 0.2, 'steel', 0.2)]), 3);
    expect(sim.state('near')!.y).toBeGreaterThan(2.3);
    expect(sim.state('wood')!.y).toBeLessThan(0.3);
    expect(sim.state('far')!.x).toBeCloseTo(MAGNET_RANGE + 2, 1);
  });
  it('drags a steel ball along the ground towards it', () => {
    const { sim } = run(scene([ground, { ...magnet, pose: { x: 0, y: 0.3, angle: 0 } }, ball('s', 3, 0.2, 'steel', 0.2)]), 4);
    expect(sim.state('s')!.x).toBeLessThan(1);
  });
  it('is pulled towards the steel as hard as it pulls: a loose magnet and a steel block meet in the middle', () => {
    const { sim } = run(scene([{ ...ground, material: 'ice' }, box('m', -1.5, 0.3, 0.3, 0.3, { material: 'steel', props: { role: 'magnet' } }), box('s', 1.5, 0.3, 0.3, 0.3, { material: 'steel' })]), 4);
    expect(sim.state('m')!.x).toBeGreaterThan(-0.9);
    expect(sim.state('s')!.x).toBeLessThan(0.9);
    expect(sim.state('m')!.x + sim.state('s')!.x).toBeCloseTo(0, 0);
  });
  it('wakes sleeping steel when it is carried near', () => {
    const { sim } = run(scene([ground, ball('s', 0, 0.2, 'steel', 0.2), box('m', -12, 0.8, 0.3, 0.3, { material: 'steel', props: { role: 'magnet' } }), box('conv', -8, 0.25, 6, 0.25, { kind: 'fixed', props: { role: 'conveyor', dir: 0 } })]), 8);
    expect(sim.state('s')!.x).toBeLessThan(-0.05);
  });
});

describe('body state', () => {
  it('gives the mass and the centre of mass, which need not be where the drawing was started', () => {
    const lop: BodyDef = { id: 'l', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 0.5, hh: 0.5, c: [2, 0] }], pose: { x: 1, y: 5, angle: 0 } };
    const sim = new Simulation(scene([ground, lop]), createPlanckWorld);
    const s = sim.state('l')!;
    expect(s.mass).toBeCloseTo(0.6, 5);
    expect([s.cx, s.cy]).toEqual([3, 5]);
    expect(sim.state('ground')!.mass).toBe(0);
  });
});
