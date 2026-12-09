import { describe, expect, it } from 'vitest';
import { explain, nameOf, summarize, tell, way, type Level, type Moment } from '../src/explain/explain';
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
    expect(e.all).toMatch(/a = ΣF \/ m = 4\.\d N \/ 0\.42 kg = 9\.[78] m\/s², down/);
    expect(e.all).toContain('p = m × v');
    expect(e.all).toContain('KE = ½ m v²');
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
    expect(told(scene([slope, b]), 2, 'master').all).toMatch(/f ≤ μ × N = 0\.90 × 1\.6 N = 1\.5 N {3}μ = √\(μ₁ × μ₂\) = 0\.90/);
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

describe('turning, energy, heat and moments', () => {
  const pin: JointDef = { id: 'j', type: 'revolute', a: 'b', b: null, anchor: [0, 1] };
  const beam = box('b', 'wood', 0, 1, 3, 0.05);

  it('a balanced lever: the turning effects on each side cancel, so it does not tip', () => {
    const doc = scene([beam, box('l', 'stone', -1, 1.25, 0.2, 0.2), box('r', 'stone', 2, 1.15, 0.2, 0.1)], [pin]);
    expect(told(doc, 3, 'little').all).toContain('The pushes on each side balance, so it does not tip.');
    const numbers = told(doc, 3, 'explorer').all;
    expect(numbers).toMatch(/the stone block on its (left|right) turns it (anti)?clockwise \(4\.\d+ N·m\); the stone block on its (left|right) turns it (anti)?clockwise \(4\.\d+ N·m\)/);
    expect(numbers).toContain('The turning effects cancel, so it does not tip.');
    const formulas = told(doc, 3, 'master').all;
    expect(formulas).toContain('τ = r × F');
    expect(formulas).toContain('Στ ≈ 0 → α = 0');
  });

  it('an unbalanced lever is being turned, with α = Στ / I', () => {
    const doc = scene([beam, box('r', 'stone', 2, 1.25, 0.2, 0.2)], [pin]);
    expect(told(doc, 0.3, 'little').all).toMatch(/turn it clockwise|spinning it faster, clockwise/);
    expect(told(doc, 0.3, 'master').all).toMatch(/α = Στ \/ I = −\d/);
  });

  it('a ball rolling down a slope: it rolls, and ω × r is set against v', () => {
    const slope: BodyDef = { id: 's', kind: 'fixed', material: 'wood', shapes: [{ type: 'box', hw: 6, hh: 0.1 }], pose: { x: 0, y: 2, angle: -0.3 } };
    const doc = scene([slope, ball('b', 'wood', -4, 3.55)]);
    expect(told(doc, 1.5, 'little').headline).toBe('Rolling, and speeding up');
    expect(told(doc, 1.5, 'master').all).toMatch(/ω × r = \d+\.\d × 0\.20 m = (\d+\.\d) m\/s, against v = \1 m\/s/);
  });

  function withStart(doc: SceneDoc, seconds: number, level: Level, show = false) {
    const sim = new Simulation(doc, createPlanckWorld);
    sim.watch('b');
    sim.stepOnce();
    const s0 = sim.state('b')!;
    const start = { ke: 0.5 * s0.mass * (s0.vx ** 2 + s0.vy ** 2), pe: s0.mass * 9.8 * s0.cy };
    for (let i = 0; i < Math.round(seconds / STEP); i++) sim.stepOnce();
    const st = sim.state('b')!;
    const e = explain({ body: doc.bodies.find((b) => b.id === 'b')!, state: st, forces: sim.forces(), gravity: [0, -9.8], other: (o) => doc.bodies.find((b) => b.id === o), start, warmth: sim.warmth(st.cx, st.cy), burning: sim.burning().includes('b') }, level);
    const all = e.lines.map((l) => `${l.text} ${l.formula ?? ''}`).join('\n');
    if (show) console.log('SHOW>>', all);
    return all;
  }

  it('energy over a run: a fall turns height into speed with none missing; a slide down a rough slope loses some to heat', () => {
    const fall = scene([box('b', 'stone', 0, 20, 0.2, 0.2)]);
    expect(withStart(fall, 1, 'little')).toContain('Coming down is turning its height into speed.');
    expect(withStart(fall, 1, 'explorer')).toMatch(/It started with 81\.\d+ J in all\. None has gone missing/);
    expect(withStart(fall, 1, 'master')).toMatch(/E = KE \+ PE = \d+\.\d J {3}E₀ = 81\.\d J {3}ΔE = E − E₀ = −0\.\d+ J/);
    const slope: BodyDef = { id: 's', kind: 'fixed', material: 'wood', shapes: [{ type: 'box', hw: 8, hh: 0.1 }], pose: { x: 0, y: 3, angle: -0.6 } };
    const b: BodyDef = { id: 'b', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 0.3, hh: 0.2 }], pose: { x: -5 + Math.sin(0.6) * 0.3, y: 3 + 5 * Math.tan(0.6) * Math.cos(0.6) * 0 + Math.sin(0.6) * 5 + Math.cos(0.6) * 0.3, angle: -0.6 } };
    expect(withStart(scene([slope, b]), 1.5, 'explorer')).toMatch(/\d J has turned into heat and sound/);
  });

  it('heat: ice is told it is melting and why; wood by a heater is told how hot it is and when it catches; a burning thing that it is alight', () => {
    const ice = scene([ground, box('b', 'ice', 0, 0.3, 0.3, 0.3)]);
    expect(withStart(ice, 1, 'little')).toContain('It is melting, because it is warmer than freezing here.');
    expect(withStart(ice, 1, 'explorer')).toContain('It is 66.0 °F here. Ice melts above 32 °F');
    expect(withStart(ice, 1, 'master')).toContain('T − 32 °F = 34.0 °F');
    const heater = box('h', 'steel', 0, 0.5, 0.3, 0.5, { kind: 'fixed', props: { role: 'heater' } });
    const wood = scene([ground, heater, box('b', 'wood', 1.2, 0.3, 0.3, 0.3)]);
    expect(withStart(wood, 0.5, 'explorer')).toMatch(/It is 1\d\d °F here\. Wood catches fire at 170 °F/);
    const close = scene([ground, heater, box('b', 'wood', 0.62, 0.3, 0.3, 0.3)]);
    expect(withStart(close, 4, 'little')).toContain('It is on fire! Water would put it out.');
  });

  it('moments are told at each level: a bounce, a dead stop, a launch, a splash', () => {
    const hit: Moment = { kind: 'hit', time: 1.24, who: 'the ground', before: 6, after: 3, mass: 0.5, change: 9, back: true };
    expect(tell(hit, 'little').text).toBe('Bump! It bounced off the ground.');
    expect(tell(hit, 'explorer').text).toBe('At 1.2 s: it hit the ground at 6.0 m/s and came away at 3.0 m/s, bouncing back. 75% of its movement energy went into the bump, as heat and sound.');
    const full = tell(hit, 'master');
    expect(full.formula).toContain('J = m × Δv = 0.50 kg × 9.0 m/s = 4.50 N·s');
    expect(full.formula).toContain('v_after / v_before = 3.0 / 6.0 = 0.50');
    expect(full.formula).toContain('ΔKE = ½ m (v_after² − v_before²) = −6.75 J');
    expect(full.math).toHaveLength(3);
    expect(tell({ ...hit, after: 0, back: false }, 'little').text).toBe('Thump! It hit the ground and stopped.');
    expect(tell({ kind: 'launch', time: 2, who: 'the launcher', after: 11, mass: 1 }, 'explorer').text).toBe('At 2.0 s: the launcher kicked it. It left at 11.0 m/s.');
    expect(tell({ kind: 'splash', time: 2, who: 'the water', after: 1, mass: 1 }, 'little').text).toBe('Splash! It went into the water.');
  });
});

describe('pairs, machines, the whole page and telling things apart', () => {
  function full(doc: SceneDoc, seconds: number, level: Level, id = 'b') {
    const sim = new Simulation(doc, createPlanckWorld);
    sim.watch(id);
    for (let i = 0; i < Math.round(seconds / STEP); i++) sim.stepOnce();
    const e = explain({ body: doc.bodies.find((b) => b.id === id)!, state: sim.state(id)!, forces: sim.forces(), gravity: doc.world.gravity as [number, number], other: (o) => doc.bodies.find((b) => b.id === o), scene: doc, stateOf: (o) => sim.state(o) }, level);
    return { sim, all: e.lines.map((l) => `${l.text} ${l.formula ?? ''}`).join('\n') };
  }

  it('two things of the same name are told apart by where they are', () => {
    const doc = scene([box('b', 'wood', 0, 1, 3, 0.05), box('l', 'stone', -1, 1.25, 0.2, 0.2), box('r', 'stone', 2, 1.15, 0.2, 0.1)], [{ id: 'j', type: 'revolute', a: 'b', b: null, anchor: [0, 1] }]);
    const { all } = full(doc, 3, 'explorer');
    expect(all).toContain('The stone block on its left pushes it down with 4.1 N');
    expect(all).toContain('The stone block on its right pushes it down with 2.0 N');
    expect(all).toMatch(/the stone block on its left turns it anticlockwise \(4\.\d+ N·m\)/);
  });

  it('a block resting on another: the pair push on each other equally, and the lighter is changed more', () => {
    const doc = scene([ground, box('under', 'stone', 0, 0.3, 0.5, 0.3), box('b', 'wood', 0, 0.8, 0.2, 0.2)]);
    expect(full(doc, 2, 'little').all).toContain('It and the stone block push on each other just as hard, in opposite ways.');
    expect(full(doc, 2, 'explorer').all).toMatch(/The pair: it and the stone block push on each other with 0\.9 N each, in opposite directions\. The wooden block is the lighter \(0\.10 kg against 1\.56 kg\)/);
    const formulas = full(doc, 2, 'master').all;
    expect(formulas).toContain('F_AB = − F_BA = 0.9 N');
    expect(formulas).toContain('p_A + p_B = (0, 0) kg·m/s');
    // Nothing is said of a pair when all it touches is fixed.
    expect(full(scene([ground, box('b', 'wood', 0, 0.2, 0.2, 0.2)]), 2, 'explorer').all).not.toContain('The pair');
  });

  it('a gear: it turns its neighbour the other way, and the rim speeds match', () => {
    const gear = (id: string, x: number, r: number): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r }], pose: { x, y: 3, angle: 0 }, props: { role: 'gear' } });
    const doc = scene([gear('b', 0, 0.5), gear('big', 1.5, 1)], [
      { id: 'j1', type: 'revolute', a: 'b', b: null, anchor: [0, 3], params: { motor: true, motorSpeed: 2, maxTorque: 60 } },
      { id: 'j2', type: 'revolute', a: 'big', b: null, anchor: [1.5, 3] },
    ]);
    const { sim, all } = full(doc, 2, 'master');
    expect(sim.state('b')!.omega * sim.state('big')!.omega).toBeLessThan(0);
    expect(all).toContain('ω₁ × r₁ = ω₂ × r₂');
    const speeds = [...all.matchAll(/= (\d+\.\d+) m\/s/g)].map((x) => Number(x[1]));
    expect(speeds[0]).toBeGreaterThan(0.5);
    expect(speeds[1]).toBeCloseTo(speeds[0]!, 1);
    expect(all).toContain('τ₂ / τ₁ = r₂ / r₁ = 2.00');
    expect(full(doc, 2, 'little').all).toContain('Its teeth turn the other gear the opposite way. The bigger gear turns more slowly.');
    expect(full(doc, 2, 'explorer').all).toContain('the other gear, with 2 times the radius, turns 2 times as slowly but 2 times as hard');
  });

  it('a pulley: one rope, one tension, and the formula for two hanging weights agrees with the rope', () => {
    const doc = scene([box('b', 'wood', -1, 2, 0.2, 0.2), box('heavy', 'wood', 1, 2, 0.2, 0.4)], [{ id: 'j', type: 'pulley', a: 'b', b: 'heavy', anchor: [-1, 2.2], anchorB: [1, 2.4], params: { wheel: [0, 40] } }]);
    expect(full(doc, 0.5, 'little').all).toContain('Its rope goes over a wheel to the wooden block: when one goes up, the other comes down.');
    expect(full(doc, 0.5, 'explorer').all).toMatch(/the rope pulls on both with the same 1\.[23] N\. The wooden block is heavier/);
    const formulas = full(doc, 0.5, 'master').all;
    const pulls = [...formulas.matchAll(/T = [^=]*?=? ?(\d+\.\d) N/g)].map((x) => Number(x[1]));
    expect(formulas).toMatch(/a = g × m₂ − m₁ \/ m₁ \+ m₂ = 9\.8 × 0\.10 \/ 0\.29 = 3\.3 m\/s²/);
    expect(pulls[0]).toBeCloseTo(1.3, 0);
    expect(formulas).toMatch(/T = 2 × m₁ × m₂ × g \/ m₁ \+ m₂ = 1\.3 N/);
  });

  it('the whole page: the world in words, then everything that moves taken together', () => {
    const doc = scene([ground, box('a', 'stone', 0, 20, 0.2, 0.2), ball('c', 'wood', 3, 0.2)], [], { wind: 1 });
    const sim = new Simulation(doc, createPlanckWorld);
    for (let i = 0; i < 30; i++) sim.stepOnce();
    const say = (level: Level, live = true) => summarize({ bodies: doc.bodies, stateOf: (id) => sim.state(id), gravity: [0, -9.8], wind: 1.5, temperature: 66, live }, level).map((l) => `${l.text} ${l.formula ?? ''}`).join('\n');
    expect(say('little')).toContain('Gravity pulls everything down.');
    expect(say('little')).toContain('The wind is blowing to the right.');
    expect(say('little')).toContain('It is warm enough for ice to melt.');
    expect(say('little')).toMatch(/The stone block is the fastest\.|The stone block is moving\./);
    expect(say('explorer')).toContain('Gravity: 9.8 m/s² (like Earth’s). Every second of falling adds 9.8 m/s of speed, whatever the thing weighs.');
    expect(say('explorer')).toMatch(/2 things can move, weighing 0\.49 kg in all; \d (is|are) moving now, the fastest the stone block at 4\.\d m\/s/);
    expect(say('master')).toContain('g = 9.8 m/s²   v = g × t   d = ½ g t²');
    expect(say('master')).toContain('T = 66.0 °F = 18.9 °C');
    expect(say('master')).toMatch(/Σm = 0\.49 kg {3}Σp = \(\d\.\d+, −2\.\d+\) kg·m\/s {3}ΣKE = /);
    // Before Play there is only the world to describe.
    expect(say('explorer', false)).not.toContain('can move');
    expect(summarize({ bodies: [], stateOf: () => undefined, gravity: [0, 0], wind: 0, temperature: 20, live: true }, 'little').map((l) => l.text)).toEqual(['There is no gravity here: things float.', 'It is freezing: ice stays frozen.']);
  });

  it('a knock is measured along its own line: a glancing rubber ball still shows its bounce', () => {
    const hit: Moment = { kind: 'hit', time: 1, who: 'the ground', before: 6, after: 5.5, mass: 0.5, change: 5, back: false, closing: 3, parting: 2.4 };
    expect(tell(hit, 'master').formula).toContain('e = u_after / u_before = 2.4 / 3.0 = 0.80');
    expect(tell(hit, 'master').text).toContain('along the line of the knock');
    expect(tell({ ...hit, closing: undefined, parting: undefined }, 'master').formula).toContain('v_after / v_before');
  });
});

describe('motors, levers, sliders and things at rest', () => {
  const run2 = (doc: SceneDoc, seconds: number, id: string, awake = false) => {
    const sim = new Simulation(doc, createPlanckWorld);
    sim.watch(id, awake);
    for (let i = 0; i < Math.round(seconds / STEP); i++) sim.stepOnce();
    return sim;
  };
  const say = (doc: SceneDoc, sim: Simulation, id: string, level: Level) =>
    explain({ body: doc.bodies.find((b) => b.id === id)!, state: sim.state(id)!, forces: sim.forces(), gravity: doc.world.gravity as [number, number], other: (o) => doc.bodies.find((b) => b.id === o), scene: doc, stateOf: (o) => sim.state(o) }, level)
      .lines.map((l) => `${l.text} ${l.formula ?? ''}`)
      .join('\n');

  it('a motor’s turning force is listed, and on a driven gear it is matched by the load from the gear it turns', () => {
    const gear = (id: string, x: number, r: number, material = 'wood'): BodyDef => ({ id, kind: 'dynamic', material, shapes: [{ type: 'circle', r }], pose: { x, y: 3, angle: 0 }, props: { role: 'gear' } });
    // The big gear has to lift a weight glued to its rim, so the motor has real work to do.
    const doc = scene([gear('b', 0, 0.5), gear('big', 1.5, 1), box('load', 'stone', 2.3, 3, 0.2, 0.2)], [
      { id: 'j1', type: 'revolute', a: 'b', b: null, anchor: [0, 3], params: { motor: true, motorSpeed: 1, maxTorque: 60 } },
      { id: 'j2', type: 'revolute', a: 'big', b: null, anchor: [1.5, 3] },
      { id: 'j3', type: 'weld', a: 'load', b: 'big', anchor: [2.3, 3] },
    ]);
    const sim = run2(doc, 0.5, 'b');
    const motor = sim.forces().find((f) => f.kind === 'motor')!;
    const teeth = sim.forces().find((f) => f.kind === 'gear')!;
    expect(Math.abs(motor.torque!)).toBeGreaterThan(0.5);
    expect(motor.fx).toBe(0);
    // Turning steadily: the two cancel.
    expect(motor.torque! + teeth.torque!).toBeCloseTo(0, 1);
    const text = say(doc, sim, 'b', 'explorer');
    expect(text).toMatch(/the motor turns it clockwise \(1\.5\d N·m\)/);
    expect(text).toMatch(/the other gear turns it anticlockwise \(1\.5\d N·m\)/);
    expect(text).toContain('The turning effects cancel');
  });

  it('a lever is named as one: force × distance on each side, and the advantage', () => {
    const doc = scene([box('b', 'wood', 0, 1, 3, 0.05), box('l', 'stone', -1, 1.25, 0.2, 0.2), box('r', 'stone', 2, 1.15, 0.2, 0.1)], [{ id: 'j', type: 'revolute', a: 'b', b: null, anchor: [0, 1] }]);
    const sim = run2(doc, 3, 'b');
    expect(say(doc, sim, 'b', 'little')).toContain('It is a lever');
    expect(say(doc, sim, 'b', 'explorer')).toMatch(/Lever: the stone block on its right pushes with 2\.0 N at 2\.0\d m from the middle, and the stone block on its left with 4\.1 N at 1\.0\d m\. Force × distance is 4\.\d+ against 4\.\d+, so they balance\. Being 2\.0 times as far out/);
    const formulas = say(doc, sim, 'b', 'master');
    expect(formulas).toContain('F₁ × d₁ = F₂ × d₂');
    expect(formulas).toMatch(/advantage = d₁ \/ d₂ = 2\.0\d \/ 1\.0\d = 2\.0\d/);
  });

  it('a slider is explained: held to its track sideways, free along it', () => {
    const doc = scene([box('b', 'wood', 0, 3, 0.3, 0.2)], [{ id: 'j', type: 'slider', a: 'b', b: null, anchor: [0, 3], anchorB: [4, 1] }]);
    const sim = run2(doc, 0.4, 'b');
    expect(say(doc, sim, 'b', 'little')).toContain('It rides on a track, so it can only slide one way or the other.');
    expect(say(doc, sim, 'b', 'explorer')).toMatch(/Slider: its track lets it move only along one line\. The track pushes sideways with \d\.\d N to keep it there\. It is moving along the track at \d\.\d m\/s\./);
    expect(say(doc, sim, 'b', 'master')).toMatch(/R_⊥ = \d\.\d N {3}v_∥ = \d\.\d m\/s/);
  });

  it('a thing being explained is kept awake, so what holds it up is measured afresh at every step', () => {
    const doc = scene([ground, box('b', 'stone', 0, 0.2, 0.2, 0.2)]);
    const asleep = run2(doc, 6, 'b');
    expect(asleep.state('b')!.awake).toBe(false);
    const awake = run2(doc, 6, 'b', true);
    expect(awake.state('b')!.awake).toBe(true);
    expect(awake.forces().find((f) => f.kind === 'press')!.fy).toBeCloseTo(2.6 * 0.16 * 9.8, 1);
    // It has not moved for being kept awake.
    expect(awake.state('b')!.y).toBeCloseTo(asleep.state('b')!.y, 2);
  });
});
