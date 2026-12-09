import { describe, expect, it } from 'vitest';
import { getMaterial } from '../src/materials/registry';
import { createPlanckWorld, SPRING_K, THRUST } from '../src/physics/planck';
import { emptyScene, validateScene, type BodyDef, type JointDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';

/**
 * The realism check: the simulation measured against the textbook formula for each thing, with
 * how far off it is allowed to be. Where the game uses a simplified rule on purpose (moving air,
 * magnets, heat) the rule itself is checked instead, and DESIGN.md says how it differs from nature.
 */
const G = 9.8;
const scene = (bodies: BodyDef[], joints: JointDef[] = [], world: Partial<SceneDoc['world']> = {}): SceneDoc => {
  const d = emptyScene();
  return validateScene({ ...d, world: { ...d.world, ...world }, bodies, joints });
};
const box = (id: string, m: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: m, shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ball = (id: string, m: string, x: number, y: number, r: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: m, shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 }, ...rest });
const start = (d: SceneDoc) => new Simulation(d, createPlanckWorld);
const steps = (sim: Simulation, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) sim.stepOnce();
};
/** Within this share of the expected value. */
const near = (got: number, want: number, share: number) => expect(Math.abs(got / want - 1), `got ${got}, expected ${want}`).toBeLessThan(share);
const speed = (sim: Simulation, id: string) => Math.hypot(sim.state(id)!.vx, sim.state(id)!.vy);
/** Give a body a starting speed, which a scene cannot hold. */
function push(sim: Simulation, id: string, vx: number, vy: number) {
  const b = (sim as unknown as { world: { bodies: Map<string, { setLinearVelocity(v: { x: number; y: number }): void; getLinearVelocity(): { clone(): { x: number; y: number; set(x: number, y: number): void } } }> } }).world.bodies.get(id)!;
  const v = b.getLinearVelocity().clone();
  v.set(vx, vy);
  b.setLinearVelocity(v);
}

describe('realism: falling and flying', () => {
  it('everything falls together, and a 20 m fall takes √(2h/g) seconds', () => {
    const times = ['steel', 'wood', 'foam'].map((m) => {
      const sim = start(scene([ball('b', m, 0, 30, 0.2)]));
      let t = 0;
      while (sim.state('b')!.y > 10) {
        sim.stepOnce();
        t += STEP;
      }
      return t;
    });
    for (const t of times) near(t, Math.sqrt(40 / G), 0.02);
    expect(times[0]).toBe(times[2]);
  });

  it('a thrown ball goes v²·sin(2θ)/g along and v²·sin²θ/2g up', () => {
    const v = 8;
    const th = Math.PI / 3;
    const sim = start(scene([ball('b', 'steel', 0, 0, 0.1)]));
    push(sim, 'b', v * Math.cos(th), v * Math.sin(th));
    let top = 0;
    let range = 0;
    for (let i = 0; i < 600 && !range; i++) {
      sim.stepOnce();
      const s = sim.state('b')!;
      top = Math.max(top, s.y);
      if (i > 5 && s.y <= 0) range = s.x;
    }
    // Time moves in sixtieths of a second, which costs a fast throw a few per cent of its height.
    near(top, (v * Math.sin(th)) ** 2 / (2 * G), 0.05);
    near(range, (v * v * Math.sin(2 * th)) / G, 0.05);
  });

  it('with no gravity a moving thing keeps its speed and direction (Newton’s first law)', () => {
    const sim = start(scene([ball('b', 'wood', 0, 0, 0.2)], [], { gravity: [0, 0] }));
    push(sim, 'b', 3, 1);
    steps(sim, 10);
    expect(sim.state('b')!.vx).toBeCloseTo(3, 6);
    expect(sim.state('b')!.vy).toBeCloseTo(1, 6);
    near(sim.state('b')!.x, 30, 0.01);
  });
});

describe('realism: pushes', () => {
  it('a thruster speeds its own mass up at F/m (Newton’s second law)', () => {
    const sim = start(scene([box('t', 'wood', 0, 0, 0.45, 0.3, { props: { role: 'thruster', dir: 0 } })], [], { gravity: [0, 0] }));
    steps(sim, 1);
    const area = 0.9 * 0.6;
    near(sim.state('t')!.vx, (THRUST * area) / (getMaterial('wood').density * area), 0.01);
  });

  it('a collision keeps the total momentum, and the balls part at the material’s bounce times the closing speed', () => {
    for (const m of ['steel', 'rubber', 'wood']) {
      const sim = start(scene([ball('a', m, -2, 0, 0.2), ball('b', m, 0, 0, 0.3)], [], { gravity: [0, 0] }));
      push(sim, 'a', 4, 0);
      steps(sim, 1.5);
      const [ma, mb] = [0.04, 0.09];
      near(ma * sim.state('a')!.vx + mb * sim.state('b')!.vx, ma * 4, 0.001);
      near(sim.state('b')!.vx - sim.state('a')!.vx, getMaterial(m).restitution * 4, 0.02);
    }
  });

  it('a ball dropped from h bounces back to e²·h', () => {
    for (const m of ['rubber', 'steel', 'wood']) {
      const sim = start(scene([box('f', m, 0, -0.5, 10, 0.5, { kind: 'fixed' }), ball('b', m, 0, 3.2, 0.2)]));
      let hit = false;
      let top = 0;
      for (let i = 0; i < 600; i++) {
        sim.stepOnce();
        const s = sim.state('b')!;
        if (s.y < 0.25) hit = true;
        if (hit && s.vy <= 0 && s.y > 0.3) break;
        if (hit) top = Math.max(top, s.y - 0.2);
      }
      near(top, getMaterial(m).restitution ** 2 * 3, 0.06);
    }
  });
});

describe('realism: slopes', () => {
  const slope = (m: string, th: number): BodyDef => ({ id: 's', kind: 'fixed', material: m, shapes: [{ type: 'box', hw: 30, hh: 0.2 }], pose: { x: 0, y: 0, angle: -th } });
  const on = (th: number, lift: number): [number, number] => [-Math.cos(th) * 20 + Math.sin(th) * lift, Math.sin(th) * 20 + Math.cos(th) * lift];
  const gained = (sim: Simulation) => {
    steps(sim, 0.5);
    const v0 = speed(sim, 'b');
    steps(sim, 1);
    return speed(sim, 'b') - v0;
  };

  it('a block slides down at g(sin θ − μ cos θ), and stays put when tan θ is less than μ', () => {
    const th = Math.PI / 6;
    for (const m of ['ice', 'wood', 'steel']) {
      const [x, y] = on(th, 0.45);
      const sim = start(scene([slope(m, th), { id: 'b', kind: 'dynamic', material: m, shapes: [{ type: 'box', hw: 0.4, hh: 0.25 }], pose: { x, y, angle: -th }, props: { cold: true } }]));
      near(gained(sim), G * (Math.sin(th) - getMaterial(m).friction * Math.cos(th)), 0.04);
    }
    // Rubber grips at 0.9: on a 30° slope (tan 30° = 0.58) it does not move.
    const [x, y] = on(th, 0.45);
    const sim = start(scene([slope('rubber', th), { id: 'b', kind: 'dynamic', material: 'rubber', shapes: [{ type: 'box', hw: 0.4, hh: 0.25 }], pose: { x, y, angle: -th } }]));
    steps(sim, 3);
    expect(speed(sim, 'b')).toBeLessThan(0.01);
  });

  it('a ball rolls down at about ⅔·g·sin θ: slower than sliding, because some of the energy goes into spinning', () => {
    const th = (20 * Math.PI) / 180;
    const [x, y] = on(th, 0.5);
    const sim = start(scene([slope('wood', th), ball('b', 'wood', x, y, 0.3)]));
    const a = gained(sim);
    // A little under the ideal, by the rolling resistance.
    near(a, (2 / 3) * G * Math.sin(th), 0.12);
    expect(a).toBeLessThan((2 / 3) * G * Math.sin(th));
  });
});

describe('realism: swinging, springing, balancing, floating', () => {
  it('a pendulum takes 2π√(L/g) a swing, whatever the bob weighs, and keeps most of its swing', () => {
    const L = 2;
    const a0 = 0.2;
    const period = (m: string) => {
      const at: [number, number] = [L * Math.sin(a0), 5 - L * Math.cos(a0)];
      const sim = start(scene([ball('b', m, at[0], at[1], 0.15)], [{ id: 'j', type: 'rope', a: 'b', b: null, anchor: at, anchorB: [0, 5] }]));
      const cross: number[] = [];
      let prev = at[0];
      let amp = 0;
      for (let i = 0; i < 60 * 40 && cross.length < 6; i++) {
        sim.stepOnce();
        const x = sim.state('b')!.x;
        if (prev > 0 && x <= 0) cross.push(sim.time);
        if (cross.length === 5) amp = Math.max(amp, Math.abs(x));
        prev = x;
      }
      return { T: (cross[5]! - cross[0]!) / 5, kept: amp / at[0] };
    };
    const steel = period('steel');
    near(steel.T, 2 * Math.PI * Math.sqrt(L / G), 0.02);
    near(period('wood').T, steel.T, 0.03);
    expect(steel.kept).toBeGreaterThan(0.8);
  });

  it('a spring obeys Hooke’s law: a weight stretches it by m·g/k, and a heavier weight bounces more slowly', () => {
    const hang = (m: string) => {
      const sim = start(scene([ball('b', m, 0, 3, 0.2)], [{ id: 'j', type: 'spring', a: 'b', b: null, anchor: [0, 3], anchorB: [0, 5] }]));
      const turns: number[] = [];
      let prev = 0;
      for (let i = 0; i < 60 * 12; i++) {
        sim.stepOnce();
        const v = sim.state('b')!.vy;
        if (prev < 0 && v >= 0 && turns.length < 3) turns.push(sim.time);
        prev = v;
      }
      return { sag: 3 - sim.state('b')!.y, T: turns[2]! - turns[1]! };
    };
    const mass = (m: string) => getMaterial(m).density * Math.PI * 0.04;
    const steel = hang('steel');
    const stone = hang('stone');
    near(steel.sag, (mass('steel') * G) / SPRING_K, 0.03);
    near(stone.sag, (mass('stone') * G) / SPRING_K, 0.03);
    // Three times the weight: √3 times as slow in theory; the spring's own damping blurs that to somewhat less.
    expect(steel.T).toBeGreaterThan(stone.T * 1.2);
  });

  it('a lever balances when weight × distance is the same on both sides, and tips when it is not', () => {
    const beam = box('beam', 'wood', 0, 1, 3, 0.05);
    const pin: JointDef = { id: 'j', type: 'revolute', a: 'beam', b: null, anchor: [0, 1] };
    const level = start(scene([beam, box('a', 'stone', -1, 1.25, 0.2, 0.2), box('b', 'stone', 2, 1.15, 0.2, 0.1)], [pin]));
    steps(level, 4);
    expect(Math.abs(level.state('beam')!.angle)).toBeLessThan(0.01);
    const tipped = start(scene([beam, box('a', 'stone', -1, 1.25, 0.2, 0.2), box('b', 'stone', 2.5, 1.15, 0.2, 0.1)], [pin]));
    steps(tipped, 2);
    expect(tipped.state('beam')!.angle).toBeLessThan(-0.1);
  });

  it('a floating block sits with its density’s share of itself under water (Archimedes)', () => {
    for (const m of ['wood', 'ice']) {
      const pool = box('p', 'ice', 0, 2, 4, 2, { kind: 'fixed', props: { role: 'water' } });
      const sim = start(scene([pool, box('b', m, 0, 4.2, 0.4, 0.4, { props: { cold: true } })]));
      steps(sim, 12);
      near((4 - (sim.state('b')!.y - 0.4)) / 0.8, getMaterial(m).density, 0.05);
    }
  });

  it('two masses over a pulley speed up at g(m₂ − m₁)/(m₁ + m₂)', () => {
    const a = box('a', 'wood', -1, 2, 0.2, 0.2);
    const b = box('b', 'wood', 1, 2, 0.2, 0.4);
    const sim = start(scene([a, b], [{ id: 'j', type: 'pulley', a: 'a', b: 'b', anchor: [-1, 2.2], anchorB: [1, 2.4], params: { wheel: [0, 40] } }]));
    steps(sim, 0.5);
    const v0 = sim.state('b')!.vy;
    steps(sim, 0.5);
    near(-(sim.state('b')!.vy - v0) / 0.5, G / 3, 0.05);
  });
});
