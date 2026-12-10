import { describe, expect, it } from 'vitest';
import type { Force } from '../src/physics/adapter';
import { createPlanckWorld, SPRING_K } from '../src/physics/planck';
import { emptyScene, validateScene, type BodyDef, type JointDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';

const G = 9.8;
const scene = (bodies: BodyDef[], joints: JointDef[] = [], world: Partial<SceneDoc['world']> = {}): SceneDoc => {
  const d = emptyScene();
  return validateScene({ ...d, world: { ...d.world, ...world }, bodies, joints });
};
const box = (id: string, m: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: m, shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ground = box('ground', 'earth', 0, -0.5, 60, 0.5, { kind: 'fixed' });
function after(doc: SceneDoc, seconds: number, id = 'b') {
  const sim = new Simulation(doc, createPlanckWorld);
  sim.watch(id);
  for (let i = 0; i < Math.round(seconds / STEP); i++) sim.stepOnce();
  const forces = sim.forces();
  const of = (kind: Force['kind']) => forces.find((f) => f.kind === kind);
  const net = forces.reduce((a, f) => ({ x: a.x + f.fx, y: a.y + f.fy }), { x: 0, y: 0 });
  return { sim, forces, of, net };
}
const STONE = 2.6 * 0.4 * 0.4; // a 0.4 m square of stone, kg

describe('the forces on a thing', () => {
  it('falling freely: only its weight (and a breath of air), m·g downwards', () => {
    const { forces, of } = after(scene([box('b', 'stone', 0, 20, 0.2, 0.2)]), 0.5);
    expect(of('gravity')!.fy).toBeCloseTo(-STONE * G, 6);
    expect(of('gravity')!.fx).toBe(0);
    expect(forces.map((f) => f.kind).sort()).toEqual(['drag', 'gravity']);
    expect(Math.abs(of('drag')!.fy)).toBeLessThan(0.05);
  });

  it('at rest on the ground: the ground presses up as hard as gravity pulls down, and the two cancel', () => {
    const { of, net } = after(scene([ground, box('b', 'stone', 0, 0.2, 0.2, 0.2)]), 2);
    expect(of('press')!.fy).toBeCloseTo(STONE * G, 1);
    expect(of('press')!.other).toBe('ground');
    expect(Math.hypot(net.x, net.y)).toBeLessThan(0.05);
  });

  it('on a slope it does not slide down: friction holds it with m·g·sin θ, and the slope presses with m·g·cos θ', () => {
    const th = 0.3;
    const slope: BodyDef = { id: 's', kind: 'fixed', material: 'rubber', shapes: [{ type: 'box', hw: 10, hh: 0.2 }], pose: { x: 0, y: 0, angle: -th } };
    const b: BodyDef = { id: 'b', kind: 'dynamic', material: 'rubber', shapes: [{ type: 'box', hw: 0.2, hh: 0.2 }], pose: { x: Math.sin(th) * 0.4, y: Math.cos(th) * 0.4, angle: -th } };
    const m = 1.1 * 0.16;
    const { of, net } = after(scene([slope, b]), 2);
    expect(Math.hypot(of('press')!.fx, of('press')!.fy)).toBeCloseTo(m * G * Math.cos(th), 1);
    expect(Math.hypot(of('friction')!.fx, of('friction')!.fy)).toBeCloseTo(m * G * Math.sin(th), 1);
    // Friction points up the slope.
    expect(of('friction')!.fx).toBeLessThan(0);
    expect(of('friction')!.fy).toBeGreaterThan(0);
    expect(Math.hypot(net.x, net.y)).toBeLessThan(0.05);
  });

  it('hanging on a spring: the spring pulls up with m·g, which is k times its stretch', () => {
    const { sim, of } = after(scene([box('b', 'stone', 0, 3, 0.2, 0.2)], [{ id: 'j', type: 'spring', a: 'b', b: null, anchor: [0, 3], anchorB: [0, 5] }]), 8);
    expect(of('spring')!.fy).toBeCloseTo(STONE * G, 1);
    expect(of('spring')!.fy).toBeCloseTo(SPRING_K * (3 - sim.state('b')!.y), 1);
  });

  it('hanging on a rope or a pin: held up with its whole weight', () => {
    const rope = after(scene([box('b', 'stone', 0, 3, 0.2, 0.2)], [{ id: 'j', type: 'rope', a: 'b', b: null, anchor: [0, 3], anchorB: [0, 5] }]), 4);
    expect(rope.of('rope')!.fy).toBeCloseTo(STONE * G, 0);
    const pin = after(scene([box('b', 'stone', 0, 3, 0.2, 0.2)], [{ id: 'j', type: 'revolute', a: 'b', b: null, anchor: [0, 3] }]), 2);
    expect(pin.of('pin')!.fy).toBeCloseTo(STONE * G, 1);
  });

  it('floating: the water lifts with the weight of the thing, and names itself', () => {
    const pool = box('p', 'ice', 0, 2, 4, 2, { kind: 'fixed', props: { role: 'water' } });
    const { of } = after(scene([pool, box('b', 'wood', 0, 4.2, 0.4, 0.4)]), 12);
    expect(of('float')!.fy).toBeCloseTo(0.6 * 0.64 * G, 1);
  });

  it('pushes from afar are listed with what makes them: wind, fan, magnet, planet, thrust', () => {
    expect(after(scene([box('b', 'foam', 0, 0, 0.2, 0.2)], [], { gravity: [0, 0], wind: 2 }), 0.1).of('wind')!.fx).toBeGreaterThan(0);
    const fan = box('fan', 'steel', -2, 0, 0.3, 0.6, { kind: 'fixed', props: { role: 'fan', dir: 0 } });
    const blown = after(scene([fan, box('b', 'foam', 0, 0, 0.2, 0.2)], [], { gravity: [0, 0] }), 0.1).of('fan')!;
    expect(blown.fx).toBeGreaterThan(0);
    expect(blown.other).toBe('fan');
    const magnet = box('mag', 'steel', 2, 0, 0.4, 0.4, { kind: 'fixed', props: { role: 'magnet' } });
    const pulled = after(scene([magnet, box('b', 'steel', 0, 0, 0.2, 0.2)], [], { gravity: [0, 0] }), 0.1).of('magnet')!;
    expect(pulled.fx).toBeGreaterThan(0);
    expect(pulled.other).toBe('mag');
    const planet: BodyDef = { id: 'pl', kind: 'fixed', material: 'stone', shapes: [{ type: 'circle', r: 1 }], pose: { x: 0, y: -4, angle: 0 }, props: { role: 'planet' } };
    const drawn = after(scene([planet, box('b', 'wood', 0, 0, 0.2, 0.2)], [], { gravity: [0, 0] }), 0.1).of('planet')!;
    expect(drawn.fy).toBeLessThan(0);
    expect(after(scene([box('b', 'wood', 0, 0, 0.45, 0.3, { props: { role: 'thruster', dir: 0 } })], [], { gravity: [0, 0] }), 0.1).of('thrust')!.fx).toBeCloseTo(20 * 0.54, 6);
  });

  it('the forces add up to mass × acceleration (Newton’s second law), and nothing is listed for a fixed thing or when nothing is watched', () => {
    const doc = scene([ground, box('b', 'wood', 0, 0.2, 0.2, 0.2)], [], { wind: 2 });
    const sim = new Simulation(doc, createPlanckWorld);
    sim.watch('b');
    for (let i = 0; i < 30; i++) sim.stepOnce();
    const v0 = sim.state('b')!.vx;
    sim.stepOnce();
    const net = sim.forces().reduce((a, f) => a + f.fx, 0);
    expect((sim.state('b')!.vx - v0) / STEP).toBeCloseTo(net / sim.state('b')!.mass, 1);
    sim.watch('ground');
    sim.stepOnce();
    expect(sim.forces()).toEqual([]);
    sim.watch(null);
    sim.stepOnce();
    expect(sim.forces()).toEqual([]);
  });
});

describe('steering and pressing from outside (for games built on the engine)', () => {
  const walker = (x: number): BodyDef => ({ id: 'w', kind: 'fixed', material: 'stone', shapes: [{ type: 'box', hw: 0.2, hh: 0.5 }], pose: { x, y: 0.5, angle: 0 } });
  it('a steered body goes where it is told, pushes what is in its way, and is not pushed back', () => {
    const world = createPlanckWorld(scene([ground, walker(0), box('b', 'wood', 1, 0.3, 0.3, 0.3)]));
    for (let i = 0; i < 120; i++) {
      world.steer('w', 0 + ((i + 1) * 2) / 120, 0.5, STEP);
      world.step(STEP);
    }
    // It walked two metres; the crate that started a metre ahead has been pushed along in front of it.
    expect(world.get('w')!.x).toBeCloseTo(2, 2);
    expect(world.get('b')!.x).toBeGreaterThan(2.45);
    expect(world.get('b')!.x).toBeLessThan(2.7);
    // Standing still, it stays exactly where it is, whatever leans on it.
    for (let i = 0; i < 60; i++) {
      world.steer('w', 2, 0.5, STEP);
      world.step(STEP);
    }
    expect(world.get('w')!.x).toBeCloseTo(2, 4);
    // Told to be somewhere far off, it is simply put there, and flings nothing.
    world.steer('w', 20, 0.5, STEP);
    world.step(STEP);
    expect(world.get('w')!.x).toBeCloseTo(20, 4);
    expect(Math.abs(world.get('b')!.vx)).toBeLessThan(0.5);
  });

  it('a press on a body is a force for one step: it speeds a free body up by F/m and then stops', () => {
    const world = createPlanckWorld(scene([box('b', 'stone', 0, 0, 0.2, 0.2)], [], { gravity: [0, 0] }));
    for (let i = 0; i < 60; i++) {
      world.push('b', STONE * 3, 0);
      world.step(STEP);
    }
    expect(world.get('b')!.vx).toBeCloseTo(3, 1);
    for (let i = 0; i < 60; i++) world.step(STEP);
    expect(world.get('b')!.vx).toBeCloseTo(3, 1);
    // Nothing happens to a fixed thing, or to one that is not there.
    world.push('nobody', 1, 1);
  });
});

describe('the air, for a game that moves its own characters', () => {
  it('reports the wind, and a fan only in front of it', async () => {
    const { createPlanckWorld } = await import('../src/physics/planck');
    const { emptyScene } = await import('../src/scene/schema');
    const doc = emptyScene();
    doc.world.wind = 2;
    doc.bodies.push({ id: 'fan', kind: 'fixed', material: 'steel', shapes: [{ type: 'box', hw: 0.3, hh: 0.5 }], pose: { x: 0, y: 1, angle: 0 }, props: { role: 'fan', dir: 0 } });
    const world = createPlanckWorld(doc);
    world.step(1 / 60);
    const far = world.air(0, 20), front = world.air(2, 1), behind = world.air(-2, 1);
    expect(far.x).toBeCloseTo(3, 5);
    expect(far.y).toBe(0);
    expect(front.x).toBeGreaterThan(far.x + 4);
    expect(behind.x).toBeCloseTo(far.x, 5);
  });
});

describe('fire and water from outside, for a game with spells', () => {
  const block = (id: string, material: string, x: number) => ({ id, kind: 'dynamic' as const, material, shapes: [{ type: 'box' as const, hw: 0.3, hh: 0.3 }], pose: { x, y: 0.3, angle: 0 } });
  const floor = { id: 'floor', kind: 'fixed' as const, material: 'stone', shapes: [{ type: 'box' as const, hw: 10, hh: 0.5 }], pose: { x: 0, y: -0.5, angle: 0 } };

  it('kindle sets wood alight and not stone, and spray puts it out again', async () => {
    const { createPlanckWorld } = await import('../src/physics/planck');
    const { emptyScene } = await import('../src/scene/schema');
    const doc = emptyScene();
    doc.bodies.push(floor, block('wood', 'wood', 0), block('stone', 'stone', 3));
    const world = createPlanckWorld(doc);
    for (let i = 0; i < 30; i++) world.step(1 / 60);
    expect(world.kindle('stone')).toBe(false);
    expect(world.kindle('nothing')).toBe(false);
    expect(world.kindle('wood')).toBe(true);
    expect(world.kindle('wood')).toBe(true);
    world.step(1 / 60);
    expect(world.burning()).toEqual(['wood']);
    expect(world.spray(0, 1.2, 0, -1, 12)).toBe(12);
    expect(world.drops().count).toBe(12);
    for (let i = 0; i < 90 && world.burning().length; i++) world.step(1 / 60);
    expect(world.burning()).toEqual([]);
    // Wet wood will not catch.
    expect(world.kindle('wood')).toBe(false);
  });

  it('a doused fire can be lit again, and a gust moves loose water', async () => {
    const { createPlanckWorld } = await import('../src/physics/planck');
    const { emptyScene } = await import('../src/scene/schema');
    const doc = emptyScene();
    doc.bodies.push(floor, { id: 'fire', kind: 'fixed', material: 'stone', shapes: [{ type: 'box', hw: 0.5, hh: 0.5 }], pose: { x: 0, y: 0.5, angle: 0 }, props: { role: 'fire' } });
    const world = createPlanckWorld(doc);
    world.spray(-0.8, 0.4, 3, 0, 8, 2);
    for (let i = 0; i < 30 && !world.doused().length; i++) world.step(1 / 60);
    expect(world.doused()).toEqual(['fire']);
    // Once the water has dried up it can be lit again, and stays lit.
    for (let i = 0; i < 150; i++) world.step(1 / 60);
    expect(world.drops().count).toBe(0);
    expect(world.relight('fire')).toBe(true);
    for (let i = 0; i < 30; i++) world.step(1 / 60);
    expect(world.doused()).toEqual([]);
    expect(world.relight('nothing')).toBe(false);
    // A gust: drops near it are sent the way it blows, drops far away are not.
    world.spray(4, 0.3, 0, 0, 5);
    world.spray(-6, 0.3, 0, 0, 5);
    for (let i = 0; i < 60; i++) world.step(1 / 60);
    expect(world.blow(4, 0.3, 1, 6, 0)).toBe(5);
    const d = world.drops();
    for (let i = 0; i < d.count; i++) expect(d.vx[i]! > 1).toBe(d.x[i]! > 0);
  });

  it('a signal set from outside turns a tap on and off, and a tap leaves the room it is told to', async () => {
    const { createPlanckWorld } = await import('../src/physics/planck');
    const { emptyScene } = await import('../src/scene/schema');
    const { MAX_DROPS } = await import('../src/physics/fluid');
    const doc = emptyScene();
    doc.bodies.push({ id: 'basin', kind: 'fixed', material: 'stone', shapes: [{ type: 'box', hw: 3, hh: 0.2 }, { type: 'box', hw: 0.2, hh: 3, offset: [-3, 3] } as never, { type: 'box', hw: 0.2, hh: 3, offset: [3, 3] } as never], pose: { x: 0, y: -0.2, angle: 0 } },
      { id: 'tap', kind: 'fixed', material: 'steel', shapes: [{ type: 'box', hw: 0.2, hh: 0.2 }], pose: { x: 0, y: 4, angle: 0 }, props: { role: 'tap', dir: 3, signal: 1 } });
    const world = createPlanckWorld(doc);
    for (let i = 0; i < 60; i++) world.step(1 / 60);
    expect(world.drops().count).toBe(0);
    world.signal(1, true);
    expect(world.signals()[1]).toBe(true);
    for (let i = 0; i < 60; i++) world.step(1 / 60);
    const poured = world.drops().count;
    expect(poured).toBeGreaterThan(20);
    world.signal(1, false);
    for (let i = 0; i < 60; i++) world.step(1 / 60);
    expect(world.drops().count).toBe(poured);
    world.reserve(MAX_DROPS - poured - 10);
    world.signal(1, true);
    for (let i = 0; i < 120; i++) world.step(1 / 60);
    expect(world.drops().count).toBeLessThanOrEqual(poured + 10);
    expect(world.drops().count).toBeGreaterThanOrEqual(poured + 8);
  });

  it('magnets can be made stronger: a steel block out of the usual pull\'s reach is drawn in', async () => {
    const { createPlanckWorld } = await import('../src/physics/planck');
    const { emptyScene } = await import('../src/scene/schema');
    const pulled = (times: number): number => {
      const doc = emptyScene();
      doc.bodies.push(floor, block('steel', 'steel', 2.5), { id: 'magnet', kind: 'fixed', material: 'steel', shapes: [{ type: 'box', hw: 0.3, hh: 0.3 }], pose: { x: 0, y: 0.3, angle: 0 }, props: { role: 'magnet' } });
      const world = createPlanckWorld(doc);
      world.magnetism(times);
      for (let i = 0; i < 180; i++) world.step(1 / 60);
      return 2.5 - world.get('steel')!.x;
    };
    expect(pulled(1)).toBeLessThan(0.05);
    expect(pulled(6)).toBeGreaterThan(1);
  });

  it('a body can be put somewhere else and keeps its rope', async () => {
    const { createPlanckWorld } = await import('../src/physics/planck');
    const { emptyScene } = await import('../src/scene/schema');
    const doc = emptyScene();
    doc.bodies.push(floor, { ...block('weight', 'stone', 0), pose: { x: 0, y: 3, angle: 0 } });
    doc.joints.push({ id: 'rope', type: 'rope', a: 'weight', b: null, anchor: [0, 3.3], anchorB: [0, 5] });
    const world = createPlanckWorld(doc);
    for (let i = 0; i < 60; i++) world.step(1 / 60);
    world.move('weight', 1, 3.6, 0.4);
    const at = world.get('weight')!;
    expect(at.x).toBeCloseTo(1, 5);
    expect(at.angle).toBeCloseTo(0.4, 5);
    expect(Math.hypot(at.vx, at.vy)).toBe(0);
    for (let i = 0; i < 600; i++) world.step(1 / 60);
    // Still on its rope: hanging under the hook, well clear of the floor.
    expect(world.get('weight')!.y).toBeGreaterThan(2);
    expect(Math.abs(world.get('weight')!.x)).toBeLessThan(1.7);
  });

  it('spray stops when the world is full of water', async () => {
    const { createPlanckWorld } = await import('../src/physics/planck');
    const { emptyScene } = await import('../src/scene/schema');
    const { MAX_DROPS } = await import('../src/physics/fluid');
    const doc = emptyScene();
    doc.bodies.push(floor);
    const world = createPlanckWorld(doc);
    expect(world.spray(0, 3, 0, 0, MAX_DROPS - 5)).toBe(MAX_DROPS - 5);
    expect(world.spray(0, 5, 0, 0, 20)).toBe(5);
    expect(world.spray(0, 5, 0, 0, 20)).toBe(0);
  });

  it('passing water dries up, and gives way to newer water when the world is full', async () => {
    const { createPlanckWorld } = await import('../src/physics/planck');
    const { emptyScene } = await import('../src/scene/schema');
    const { MAX_DROPS } = await import('../src/physics/fluid');
    const doc = emptyScene();
    doc.bodies.push(floor);
    const world = createPlanckWorld(doc);
    expect(world.spray(-5, 1, 0, 0, 10)).toBe(10);
    expect(world.spray(5, 1, 0, 0, 8, 1)).toBe(8);
    for (let i = 0; i < 50; i++) world.step(1 / 60);
    expect(world.drops().count).toBe(18);
    for (let i = 0; i < 20; i++) world.step(1 / 60);
    // The 8 with a second to live have gone; the 10 that stay are still there, on the left.
    const d = world.drops();
    expect(d.count).toBe(10);
    for (let i = 0; i < d.count; i++) expect(d.x[i]).toBeLessThan(0);
    // Full of lasting water but for 5 passing drops: a new splash takes their place, and the lasting water is not touched.
    expect(world.spray(0, 6, 0, 0, MAX_DROPS - 15)).toBe(MAX_DROPS - 15);
    expect(world.spray(3, 3, 0, 0, 5, 30)).toBe(5);
    expect(world.spray(8, 4, 0, 0, 12, 30)).toBeGreaterThanOrEqual(5);
    const full = world.drops();
    expect(full.count).toBe(MAX_DROPS);
    let fresh = 0;
    for (let i = 0; i < full.count; i++) if (full.x[i]! > 7) fresh++;
    expect(fresh).toBe(5);
    // Lasting water cannot be pushed out: the 5 passing drops are all a new splash can take the place of.
    expect(world.spray(0, 9, 0, 0, 9)).toBe(5);
  });
});
