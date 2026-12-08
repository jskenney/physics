import { describe, expect, it } from 'vitest';
import { createPlanckWorld } from '../src/physics/planck';
import { duplicateBodies, hitJoint, jointEnds, moveBody, transformBodies } from '../src/scene/edit';
import { emptyScene, parseScene, serializeScene, validateScene, type AutoRule, type BodyDef, type JointDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';
import type { PartEvent } from '../src/physics/adapter';

const box = (id: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ball = (id: string, x: number, y: number, r = 0.3, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 }, ...rest });
const gear = (id: string, x: number, y: number, r: number): BodyDef => ball(id, x, y, r, { props: { role: 'gear' } });
const pin = (id: string, a: string, at: [number, number], params?: JointDef['params']): JointDef => ({ id, type: 'revolute', a, b: null, anchor: at, ...(params ? { params } : {}) });
const motor = (speed: number, waitFor?: number) => ({ motor: true, motorSpeed: speed, maxTorque: 60, ...(waitFor === undefined ? {} : { waitFor }) });
const ground = box('ground', 0, -0.5, 40, 0.5, { kind: 'fixed', material: 'earth' });
const scene = (bodies: BodyDef[], joints: JointDef[] = [], automation?: AutoRule[], world: Partial<SceneDoc['world']> = {}): SceneDoc => {
  const doc = emptyScene();
  return validateScene({ ...doc, world: { ...doc.world, ...world }, bodies, joints, ...(automation ? { automation } : {}) });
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

describe('gears', () => {
  it('a driven gear turns the one it touches the other way, slower by the ratio of their sizes', () => {
    const { sim } = run(scene([gear('small', 0, 5, 0.5), gear('big', 1.5, 5, 1)], [pin('j1', 'small', [0, 5], motor(2)), pin('j2', 'big', [1.5, 5])], undefined, { gravity: [0, 0] }), 2);
    expect(sim.state('small')!.omega).toBeCloseTo(2, 1);
    expect(sim.state('big')!.omega).toBeCloseTo(-1, 1);
    expect(sim.state('big')!.angle / sim.state('small')!.angle).toBeCloseTo(-0.5, 2);
  });
  it('a train of three: the last turns the same way as the first', () => {
    const { sim } = run(scene([gear('a', 0, 5, 0.5), gear('b', 1, 5, 0.5), gear('c', 2, 5, 0.5)], [pin('j1', 'a', [0, 5], motor(3)), pin('j2', 'b', [1, 5]), pin('j3', 'c', [2, 5])], undefined, { gravity: [0, 0] }), 2);
    expect(sim.state('b')!.omega).toBeCloseTo(-3, 1);
    expect(sim.state('c')!.omega).toBeCloseTo(3, 1);
  });
  it('gears that are apart, plain wheels that touch, and a gear with no pin are not geared together', () => {
    const apart = run(scene([gear('a', 0, 5, 0.5), gear('b', 2, 5, 0.5)], [pin('j1', 'a', [0, 5], motor(3)), pin('j2', 'b', [2, 5])], undefined, { gravity: [0, 0] }), 1);
    expect(apart.sim.state('b')!.omega).toBeCloseTo(0, 5);
    const plain = run(scene([ball('a', 0, 5, 0.5, { material: 'ice' }), ball('b', 1.02, 5, 0.5, { material: 'ice' })], [pin('j1', 'a', [0, 5], motor(3)), pin('j2', 'b', [1.02, 5])], undefined, { gravity: [0, 0] }), 1);
    expect(Math.abs(plain.sim.state('b')!.omega)).toBeLessThan(0.1);
    const loose = run(scene([gear('a', 0, 5, 0.5), gear('b', 1, 5, 0.5)], [pin('j1', 'a', [0, 5], motor(3))], undefined, { gravity: [0, 0] }), 1);
    expect(loose.sim.state('b')!.omega).toBeCloseTo(0, 3);
  });
  it('a small gear driving a big one lifts a load the motor could not lift directly', () => {
    // The load hangs from the rim of a drum; the motor is too weak to turn that drum itself.
    const lift = (geared: boolean) => {
      const weak = { motor: true, motorSpeed: 2, maxTorque: 8 };
      const bodies = [gear('drum', 0, 6, 1), box('load', 1, 3, 0.3, 0.3, { material: 'stone' }), ...(geared ? [gear('pinion', -1.25, 6, 0.25)] : [])];
      const joints: JointDef[] = [pin('axle', 'drum', [0, 6], geared ? undefined : weak), { id: 'r', type: 'rope', a: 'load', b: 'drum', anchor: [1, 3.3], anchorB: [1, 6] }, ...(geared ? [pin('drive', 'pinion', [-1.25, 6], { ...weak, motorSpeed: -8 })] : [])];
      let top = 0;
      run(scene(bodies, joints), 1.2, (sim) => (top = Math.max(top, sim.state('load')!.y)));
      return top;
    };
    expect(lift(false)).toBeLessThan(3.1);
    expect(lift(true)).toBeGreaterThan(3.9);
  });
});

describe('pulley', () => {
  const pulley = (a: string, pa: [number, number], b: string, pb: [number, number], wheel: [number, number]): JointDef => ({ id: 'p', type: 'pulley', a, b, anchor: pa, anchorB: pb, params: { wheel } });
  it('the heavy side goes down and the light side comes up by the same amount', () => {
    const doc = scene([ground, box('heavy', -1, 3, 0.4, 0.4, { material: 'stone' }), box('light', 1, 3, 0.4, 0.4)], [pulley('heavy', [-1, 3.4], 'light', [1, 3.4], [0, 8])]);
    const { sim } = run(doc, 1.2);
    const down = 3 - sim.state('heavy')!.y;
    const up = sim.state('light')!.y - 3;
    expect(down).toBeGreaterThan(1.5);
    // Each rope end is measured to the wheel, so the two changes in rope length match.
    const len = (id: string) => Math.hypot(sim.state(id)!.x, 8 - (sim.state(id)!.y + 0.4));
    expect(len('heavy') + len('light')).toBeCloseTo(2 * Math.hypot(1, 4.6), 1);
    expect(up).toBeGreaterThan(1.2);
  });
  it('equal weights hang still', () => {
    const { sim } = run(scene([box('a', -1, 3, 0.4, 0.4), box('b', 1, 3, 0.4, 0.4)], [pulley('a', [-1, 3.4], 'b', [1, 3.4], [0, 8])]), 3);
    expect(sim.state('a')!.y).toBeCloseTo(sim.state('b')!.y, 1);
    expect(sim.state('a')!.y).toBeGreaterThan(2.5);
  });
  it('needs two things and a wheel, and survives saving', () => {
    const doc = scene([box('a', -1, 3, 0.4, 0.4), box('b', 1, 3, 0.4, 0.4)], [pulley('a', [-1, 3.4], 'b', [1, 3.4], [0, 8])]);
    expect(parseScene(serializeScene(doc))).toEqual(doc);
    expect(() => scene([box('a', -1, 3, 0.4, 0.4)], [{ id: 'p', type: 'pulley', a: 'a', b: null, anchor: [-1, 3], anchorB: [1, 3], params: { wheel: [0, 8] } }])).toThrow();
    expect(() => scene([box('a', -1, 3, 0.4, 0.4), box('b', 1, 3, 0.4, 0.4)], [{ id: 'p', type: 'pulley', a: 'a', b: 'b', anchor: [-1, 3], anchorB: [1, 3] }])).toThrow();
  });
  it('its wheel stays put when one end is moved and comes along when both are', () => {
    const doc = scene([box('a', -1, 3, 0.4, 0.4), box('b', 1, 3, 0.4, 0.4)], [pulley('a', [-1, 3.4], 'b', [1, 3.4], [0, 8])]);
    const shift = (ids: string[]) => transformBodies(doc, new Set(ids), (b) => moveBody(b, 2, 1), (p) => [p[0] + 2, p[1] + 1]).joints[0]!;
    expect(shift(['a']).params!.wheel).toEqual([0, 8]);
    expect(shift(['a']).anchor).toEqual([1, 4.4]);
    expect(shift(['a', 'b']).params!.wheel).toEqual([2, 9]);
    const copy = duplicateBodies(doc, new Set(['a', 'b']), 3, 0).doc.joints[1]!;
    expect(copy.params!.wheel).toEqual([3, 8]);
    // It is picked by clicking anywhere along the rope, over the wheel included.
    expect(hitJoint(doc, [-0.5, 5.7], 0.15)?.id).toBe('p');
    expect(hitJoint(doc, [0, 3.4], 0.15)).toBeUndefined();
  });
});

describe('slider', () => {
  const slider = (a: string, from: [number, number], to: [number, number], params?: JointDef['params'], b: string | null = null): JointDef => ({ id: 's', type: 'slider', a, b, anchor: from, anchorB: to, ...(params ? { params } : {}) });
  it('lets a thing move along its track only, and stops it at the end', () => {
    // A sloping track: the block slides down it under gravity, without turning, and stops at the far end.
    const { sim } = run(scene([box('b', 0, 5, 0.4, 0.2, { material: 'ice' })], [slider('b', [0, 5], [3, 2])]), 4);
    const s = sim.state('b')!;
    expect(s.x).toBeCloseTo(3, 1);
    expect(s.y).toBeCloseTo(2, 1);
    expect(s.angle).toBeCloseTo(0, 2);
    const mid = run(scene([box('b', 0, 5, 0.4, 0.2, { material: 'ice' })], [slider('b', [0, 5], [3, 2])]), 0.6).sim.state('b')!;
    // Always on the line from (0,5) to (3,2): x + y = 5.
    expect(mid.x + mid.y).toBeCloseTo(5, 2);
    expect(mid.x).toBeGreaterThan(0.2);
  });
  it('cannot be pushed backwards past its start', () => {
    const { sim } = run(scene([box('b', 0, 5, 0.4, 0.2)], [slider('b', [0, 5], [0, 8])]), 2);
    expect(sim.state('b')!.y).toBeCloseTo(5, 1);
  });
  it('a driven slider pushes a load up and holds it there', () => {
    const { sim } = run(scene([ground, box('lift', 0, 0.2, 1, 0.2), box('load', 0, 0.7, 0.3, 0.3, { material: 'stone' })], [slider('lift', [0, 0.2], [0, 3.2], { motor: true, motorSpeed: 1.5 })]), 4);
    expect(sim.state('lift')!.y).toBeCloseTo(3.2, 1);
    expect(sim.state('load')!.y).toBeGreaterThan(3.5);
  });
  it('a piston goes to the end and comes back, over and over', () => {
    const ys: number[] = [];
    run(scene([box('p', 0, 2, 0.3, 0.3)], [slider('p', [0, 2], [0, 4], { motor: true, motorSpeed: 2, piston: true })], undefined, { gravity: [0, 0] }), 6, (sim) => ys.push(sim.state('p')!.y));
    expect(Math.max(...ys)).toBeCloseTo(4, 1);
    expect(Math.min(...ys.slice(120))).toBeCloseTo(2, 1);
    // About a second each way, so three round trips in six seconds: count the turns at the top.
    let tops = 0;
    for (let i = 1; i < ys.length - 1; i++) if (ys[i]! > 3.9 && ys[i]! >= ys[i - 1]! && ys[i]! > ys[i + 1]!) tops++;
    expect(tops).toBeGreaterThanOrEqual(2);
    expect(tops).toBeLessThanOrEqual(4);
  });
  it('rides on the thing its track is laid on', () => {
    const doc = scene([box('cart', 0, 5, 2, 0.2, { kind: 'fixed', pose: { x: 0, y: 5, angle: 0 } }), box('b', -1, 5.5, 0.3, 0.3)], [slider('b', [-1, 5.5], [1, 5.5], { motor: true, motorSpeed: 1 }, 'cart')]);
    expect(run(doc, 3).sim.state('b')!.x).toBeCloseTo(1, 1);
    // Drawn where its track has been carried to.
    const moved = jointEnds(doc, doc.joints[0]!, (b) => (b.id === 'cart' ? { x: 4, y: 5, angle: 0 } : b.pose));
    expect(moved).toEqual({ a: [3, 5.5], b: [5, 5.5] });
  });
  it('refuses a track with no length', () => {
    expect(() => scene([box('b', 0, 5, 0.4, 0.2)], [slider('b', [0, 5], [0, 5.01])])).toThrow();
  });
});

describe('signals that can go off again', () => {
  const pad = (signal: number, x: number) => box(`pad${signal}`, x, 0.1, 0.5, 0.1, { kind: 'fixed', props: { role: 'switch', signal } });
  const rule = (id: string, when: AutoRule['when'], then: AutoRule['then'], signal: number, wait = 0, rest: Partial<AutoRule> = {}): AutoRule => ({ id, when, wait, then, signal, ...rest });
  const spinner = (waitFor: number): [BodyDef, JointDef] => [box('arm', 6, 5, 0.6, 0.1), pin('m', 'arm', [6, 5], motor(3, waitFor))];

  it('WHEN a ball lands on a switch THEN wait two seconds THEN start a motor', () => {
    const [arm, m] = spinner(1);
    const seen: { t: number; b: boolean; omega: number }[] = [];
    const { events } = run(scene([ground, pad(0, 0), ball('ball', 0, 2), arm], [m], [rule('r1', { on: 0 }, 'on', 1, 2)]), 4, (sim) => seen.push({ t: sim.time, b: sim.signals()[1]!, omega: sim.state('arm')!.omega }));
    const pressed = seen.find((_s, i) => i > 0 && events.some((e) => e.kind === 'switch'))!.t;
    const started = seen.find((s) => s.b)!.t;
    expect(started).toBeGreaterThan(2);
    expect(started).toBeLessThan(2.9);
    expect(pressed).toBeLessThan(1);
    expect(seen[Math.round(1.5 / STEP)]!.omega).toBeCloseTo(0, 3);
    expect(seen[seen.length - 1]!.omega).toBeCloseTo(3, 1);
    expect(events.filter((e) => e.kind === 'rule')).toEqual([{ kind: 'rule', body: 'r1' }]);
  });
  it('a motor that works on a signal stops when a rule turns the signal off, and a toggle starts it again', () => {
    const [arm, m] = spinner(0);
    const at: Record<string, number> = {};
    // Timer turns A on at once; rule 1 turns it off 1 s later; rule 2 toggles it back on 1 s after that.
    const timer = box('t', -5, 5, 0.2, 0.2, { kind: 'fixed', props: { role: 'timer', signal: 0, seconds: 0 } });
    run(scene([timer, arm], [m], [rule('off', { on: 0 }, 'off', 0, 1), rule('again', { off: 0 }, 'toggle', 0, 1)], { gravity: [0, 0] }), 3.5, (sim) => {
      for (const t of [0.5, 1.5, 2.5]) if (Math.abs(sim.time - t) < STEP / 2) at[t] = sim.state('arm')!.omega;
    });
    expect(at[0.5]).toBeCloseTo(3, 1);
    expect(at[1.5]).toBeCloseTo(0, 1);
    expect(at[2.5]).toBeCloseTo(3, 1);
  });
  it('"reverse" turns round the motors that work on the signal, and only those', () => {
    const [arm, m] = spinner(0);
    const other: [BodyDef, JointDef] = [box('free', -6, 5, 0.6, 0.1), pin('m2', 'free', [-6, 5], motor(3))];
    const timer = box('t', 0, 5, 0.2, 0.2, { kind: 'fixed', props: { role: 'timer', signal: 0, seconds: 0 } });
    const { sim } = run(scene([timer, arm, other[0]], [m, other[1]], [rule('r', { on: 0 }, 'reverse', 0, 1)], { gravity: [0, 0] }), 2.5);
    expect(sim.state('arm')!.omega).toBeCloseTo(-3, 1);
    expect(sim.state('free')!.omega).toBeCloseTo(3, 1);
  });
  it('counts visits: the third ball to cross a sensor opens the trapdoor, and one ball lying on it counts once', () => {
    const sensor = box('eye', 0, 2, 1, 0.1, { kind: 'decor', props: { role: 'sensor', signal: 0 } });
    const door = box('door', 8, 3, 1, 0.1, { props: { role: 'trapdoor', signal: 1 } });
    const balls = [0, 1, 2].map((i) => ball(`b${i}`, 0, 3 + i * 2, 0.25));
    const rules = [rule('third', { count: 0, times: 3 }, 'on', 1)];
    const three = run(scene([ground, sensor, door, ...balls], [], rules), 6);
    expect(three.sim.signals()[1]).toBe(true);
    expect(three.sim.state('door')!.y).toBeLessThan(1);
    const two = run(scene([ground, sensor, door, ...balls.slice(0, 2)], [], rules), 6);
    expect(two.sim.signals()[1]).toBe(false);
    expect(two.sim.state('door')!.y).toBeCloseTo(3, 2);
    // A ball resting inside the sensor is still one visit.
    const resting = run(scene([ground, { ...sensor, pose: { x: 0, y: 0.3, angle: 0 } }, door, ball('b', 0, 0.25, 0.25)], [], [rule('r', { count: 0, times: 2 }, 'on', 1)]), 3);
    expect(resting.sim.signals()).toEqual([true, false, false, false]);
  });
  it('AND waits for both, OR acts on either', () => {
    const make = (join: 'and' | 'or', drop: number[]) =>
      run(scene([ground, pad(0, -3), pad(1, 3), ...drop.map((s) => ball(`b${s}`, s ? 3 : -3, 2))], [], [rule('r', { on: 0 }, 'on', 2, 0, { join, also: { on: 1 } })]), 2).sim.signals()[2];
    expect(make('and', [0])).toBe(false);
    expect(make('and', [0, 1])).toBe(true);
    expect(make('or', [1])).toBe(true);
    expect(make('or', [])).toBe(false);
  });
  it('two rules make a blinker that sends a piston back and forth only while its signal is on', () => {
    const rules = [rule('up', { off: 0 }, 'on', 0, 1), rule('down', { on: 0 }, 'off', 0, 1)];
    const lit: boolean[] = [];
    const xs: number[] = [];
    const piston: JointDef = { id: 's', type: 'slider', a: 'p', b: null, anchor: [0, 2], anchorB: [6, 2], params: { motor: true, motorSpeed: 1, piston: true, waitFor: 0 } };
    run(scene([box('p', 0, 2, 0.3, 0.3)], [piston], rules, { gravity: [0, 0] }), 4.4, (sim) => {
      lit.push(sim.signals()[0]!);
      xs.push(sim.state('p')!.x);
    });
    const at = (t: number) => Math.round(t / STEP) - 1;
    expect([lit[at(0.5)], lit[at(1.5)], lit[at(2.5)], lit[at(3.5)]]).toEqual([false, true, false, true]);
    // It moves during the lit seconds and rests in the dark ones.
    expect(xs[at(1)]).toBeCloseTo(0, 1);
    expect(xs[at(2)]! - xs[at(1)]!).toBeGreaterThan(0.8);
    expect(xs[at(3)]! - xs[at(2)]!).toBeCloseTo(0, 1);
    expect(xs[at(4)]! - xs[at(3)]!).toBeGreaterThan(0.8);
  });
  it('a fan, a thruster and a magnet told to work on a signal do nothing until it is on', () => {
    const timer = box('t', -9, 9, 0.2, 0.2, { kind: 'fixed', props: { role: 'timer', signal: 2, seconds: 1 } });
    const fan = box('fan', 0, 0.3, 0.5, 0.3, { kind: 'fixed', props: { role: 'fan', dir: 1, signal: 2 } });
    const rocket = box('rocket', 5, 0.5, 0.3, 0.5, { props: { role: 'thruster', dir: 1, signal: 2 } });
    const magnet = box('mag', -5, 0.3, 0.3, 0.3, { kind: 'fixed', material: 'steel', props: { role: 'magnet', signal: 2 } });
    const where: Record<string, { foam: number; rocket: number; steel: number }> = {};
    run(scene([ground, timer, fan, rocket, magnet, ball('foam', 0, 1, 0.3, { material: 'foam' }), ball('steel', -7, 0.2, 0.2, { material: 'steel' })]), 3, (sim) => {
      for (const t of [0.9, 3]) if (Math.abs(sim.time - t) < STEP / 2) where[t] = { foam: sim.state('foam')!.y, rocket: sim.state('rocket')!.y, steel: sim.state('steel')!.x };
    });
    expect(where[0.9]!.foam).toBeLessThan(1.1);
    expect(where[0.9]!.rocket).toBeCloseTo(0.5, 1);
    expect(where[0.9]!.steel).toBeCloseTo(-7, 1);
    expect(where[3]!.foam).toBeGreaterThan(3);
    expect(where[3]!.rocket).toBeGreaterThan(5);
    expect(where[3]!.steel).toBeGreaterThan(-6.5);
  });
  it('rules are part of a saved scene, and bad ones are refused', () => {
    const good = [rule('r', { count: 1, times: 3 }, 'toggle', 2, 5, { join: 'or', also: { off: 3 } })];
    const doc = scene([ground], [], good);
    expect(parseScene(serializeScene(doc)).automation).toEqual(good);
    expect(() => scene([ground], [], [rule('r', { on: 7 }, 'on', 0)])).toThrow();
    expect(() => scene([ground], [], [rule('r', { on: 0 }, 'on', 0), rule('r', { on: 1 }, 'on', 0)])).toThrow();
    expect(() => scene([ground], [], [rule('r', { on: 0 }, 'on', 0, 0, { join: 'and' })])).toThrow();
    expect(() => scene([ground], [], [{ ...rule('r', { on: 0 }, 'on', 0), then: 'explode' as 'on' }])).toThrow();
    expect(() => scene([ground], [], Array.from({ length: 9 }, (_x, i) => rule(`r${i}`, { on: 0 }, 'on', 1)))).toThrow();
  });
});
