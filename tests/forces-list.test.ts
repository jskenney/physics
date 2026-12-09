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
