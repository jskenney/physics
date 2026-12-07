import { describe, expect, it } from 'vitest';
import { CONVEYOR_SPEED, createPlanckWorld, LAUNCH_SPEED } from '../src/physics/planck';
import { emptyScene, validateScene, type BodyDef, type JointDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';
import type { PartEvent } from '../src/physics/adapter';

const box = (id: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ball = (id: string, x: number, y: number, r = 0.3): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 } });
const ground = box('ground', 0, -0.5, 30, 0.5, { kind: 'fixed', material: 'earth' });
const scene = (bodies: BodyDef[], joints: JointDef[] = []): SceneDoc => validateScene({ ...emptyScene(), bodies, joints });

function run(doc: SceneDoc, seconds: number, each?: (sim: Simulation) => void) {
  const sim = new Simulation(doc, createPlanckWorld);
  const events: PartEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    sim.stepOnce();
    events.push(...sim.events);
    each?.(sim);
  }
  return { sim, events, kinds: [...new Set(events.map((e) => e.kind))] };
}

describe('trampoline', () => {
  it('sends a dropped ball most of the way back up, where plain ground barely bounces it', () => {
    const top = (role?: 'trampoline') => {
      let best = 0;
      let landed = false;
      run(scene([ground, box('pad', 0, 0.15, 2, 0.15, { kind: 'fixed', ...(role ? { props: { role } } : {}) }), ball('b', 0, 4)]), 3, (sim) => {
        const s = sim.state('b')!;
        if (s.y < 0.8) landed = true;
        if (landed) best = Math.max(best, s.y);
      });
      return best;
    };
    expect(top('trampoline')).toBeGreaterThan(3);
    expect(top()).toBeLessThan(1.5);
  });
  it('reports the bounce', () => {
    const out = run(scene([ground, box('pad', 0, 0.15, 2, 0.15, { kind: 'fixed', props: { role: 'trampoline' } }), ball('b', 0, 4)]), 2);
    expect(out.events.find((e) => e.kind === 'bounce')).toEqual({ kind: 'bounce', body: 'pad', other: 'b' });
  });
});

describe('conveyor', () => {
  const belt = (dir: number) => box('belt', 0, 0.15, 6, 0.15, { kind: 'fixed', props: { role: 'conveyor', dir } });
  it('carries a crate the way its arrow points, at about the belt speed', () => {
    const right = run(scene([ground, belt(0), box('c', 0, 0.71, 0.4, 0.4)]), 1.5);
    expect(right.sim.state('c')!.x).toBeGreaterThan(2);
    expect(right.sim.state('c')!.vx).toBeCloseTo(CONVEYOR_SPEED, 0);
    expect(right.kinds).toContain('conveyor');
    const left = run(scene([ground, belt(2), box('c', 0, 0.71, 0.4, 0.4)]), 1.5);
    expect(left.sim.state('c')!.x).toBeLessThan(-2);
  });
  it('a belt drawn upside down or tilted still carries along its own arrow', () => {
    const tilted = { ...belt(0), pose: { x: 0, y: 0.15, angle: Math.PI } };
    expect(run(scene([ground, tilted, box('c', 0, 0.71, 0.4, 0.4)]), 1.5).sim.state('c')!.x).toBeLessThan(-2);
  });
});

describe('one-way gate', () => {
  // A thin wall standing on the ground; its arrow points right.
  const gate = (dir: number) => box('gate', 0, 1, 0.1, 1, { kind: 'fixed', props: { role: 'oneway', dir } });
  const roll = (from: number, dir: number) => {
    const doc = scene([ground, gate(dir), ball('b', from, 0.3)]);
    const sim = new Simulation(doc, createPlanckWorld);
    sim.stepOnce();
    return { sim, doc };
  };
  const shove = (from: number, dir: number, vx: number) => {
    // Give the ball its speed with a launcher behind it, so the test uses only the game's own parts.
    const kicker = box('kick', from - Math.sign(vx) * 0.39, 0.3, 0.1, 0.3, { kind: 'fixed', props: { role: 'launcher', dir: vx > 0 ? 0 : 2 } });
    return run(scene([ground, gate(dir), kicker, ball('b', from, 0.3)]), 2);
  };
  it('lets through what moves the way of the arrow and reports it', () => {
    const out = shove(-3, 0, 1);
    expect(out.sim.state('b')!.x).toBeGreaterThan(1);
    expect(out.events.find((e) => e.kind === 'gate')).toEqual({ kind: 'gate', body: 'gate', other: 'b' });
  });
  it('stops what comes the other way', () => {
    const out = shove(3, 0, -1);
    expect(out.sim.state('b')!.x).toBeGreaterThan(0.3);
    expect(out.kinds).not.toContain('gate');
    expect(roll(3, 0).sim.state('b')).toBeDefined();
  });
  it('turning the arrow round swaps the two', () => {
    expect(shove(3, 2, -1).sim.state('b')!.x).toBeLessThan(-1);
    expect(shove(-3, 2, 1).sim.state('b')!.x).toBeLessThan(-0.3);
  });
});

describe('launcher', () => {
  it('kicks what touches it along its arrow, once, and reports it', () => {
    let top = 0;
    const out = run(scene([ground, box('pad', 0, 0.1, 0.6, 0.1, { kind: 'fixed', props: { role: 'launcher', dir: 1 } }), ball('b', 0, 0.55)]), 1.2, (sim) => (top = Math.max(top, sim.state('b')!.y)));
    // Thrown straight up at the launch speed, a ball rises v²/2g.
    const rise = (LAUNCH_SPEED * LAUNCH_SPEED) / (2 * 9.8);
    expect(top).toBeGreaterThan(rise * 0.8);
    expect(top).toBeLessThan(rise * 1.1 + 0.6);
    expect(out.events.filter((e) => e.kind === 'launch')).toEqual([{ kind: 'launch', body: 'pad', other: 'b' }]);
  });
});

describe('signals', () => {
  const door = (signal: number) => box('door', 0, 3, 1, 0.1, { props: { role: 'trapdoor', signal } });
  it('a trapdoor holds what is on it until its signal comes on, then falls', () => {
    const held = run(scene([ground, door(0), ball('b', 0, 3.41)]), 2);
    expect(held.sim.state('door')!.y).toBeCloseTo(3, 5);
    expect(held.sim.state('b')!.y).toBeGreaterThan(3.3);
    expect(held.sim.signals()).toEqual([false, false, false, false]);
  });
  it('a timer turns its signal on at its time, and only its own trapdoor opens', () => {
    const timer = box('clock', 8, 0.3, 0.3, 0.3, { kind: 'fixed', props: { role: 'timer', signal: 1, seconds: 1 } });
    const other = box('door2', 5, 3, 1, 0.1, { props: { role: 'trapdoor', signal: 2 } });
    let openedAt = -1;
    const out = run(scene([ground, door(1), other, timer, ball('b', 0, 3.41)]), 3, (sim) => {
      if (openedAt < 0 && sim.signals()[1]) openedAt = sim.time;
    });
    expect(openedAt).toBeCloseTo(1, 1);
    expect(out.sim.signals()).toEqual([false, true, false, false]);
    expect(out.sim.state('door')!.y).toBeLessThan(0.5);
    expect(out.sim.state('b')!.y).toBeLessThan(1);
    expect(out.sim.state('door2')!.y).toBeCloseTo(3, 5);
    expect(out.events.map((e) => e.kind)).toEqual(['timer', 'trapdoor']);
  });
  it('a switch is pressed by a moving thing that touches it, not by the ground it sits on', () => {
    const plate = box('plate', 4, 0.1, 0.5, 0.1, { kind: 'fixed', props: { role: 'switch', signal: 0 } });
    const quiet = run(scene([ground, plate, door(0)]), 1);
    expect(quiet.sim.signals()[0]).toBe(false);
    const pressed = run(scene([ground, plate, door(0), ball('w', 4, 2)]), 2);
    expect(pressed.sim.signals()[0]).toBe(true);
    expect(pressed.events[0]).toEqual({ kind: 'switch', body: 'plate', other: 'w' });
    expect(pressed.sim.state('door')!.y).toBeLessThan(0.5);
  });
  it('a sensor is not solid: a ball falls through it and trips it, even when the sensor is only decoration', () => {
    for (const kind of ['fixed', 'decor'] as const) {
      const eye = box('eye', 0, 2, 1, 0.5, { kind, props: { role: 'sensor', signal: 3 } });
      const out = run(scene([ground, eye, ball('b', 0, 5)]), 2);
      expect(out.sim.state('b')!.y).toBeLessThan(0.5);
      expect(out.sim.signals()).toEqual([false, false, false, true]);
      expect(out.kinds).toEqual(['sensor']);
    }
  });
  it('a motor told to wait holds still until its signal, then turns', () => {
    const arm = box('arm', 0, 3, 1.5, 0.1);
    const joint: JointDef = { id: 'j', type: 'revolute', a: 'arm', b: null, anchor: [0, 3], params: { motor: true, motorSpeed: 2, maxTorque: 200, waitFor: 0 } };
    const timer = box('clock', 8, 0.3, 0.3, 0.3, { kind: 'fixed', props: { role: 'timer', signal: 0, seconds: 1 } });
    let before = 0;
    const out = run(scene([ground, arm, timer], [joint]), 2, (sim) => {
      if (sim.time < 0.95) before = Math.max(before, Math.abs(sim.state('arm')!.angle));
    });
    expect(before).toBeLessThan(0.02);
    expect(out.sim.state('arm')!.angle).toBeGreaterThan(1.5);
  });
  it('reset turns every signal off and the same run plays out again', () => {
    const timer = box('clock', 8, 0.3, 0.3, 0.3, { kind: 'fixed', props: { role: 'timer', signal: 0, seconds: 0.5 } });
    const sim = new Simulation(scene([ground, door(0), timer, ball('b', 0, 3.41)]), createPlanckWorld);
    const play = () => {
      for (let i = 0; i < 120; i++) sim.stepOnce();
      return sim.state('b');
    };
    const first = play();
    sim.reset();
    expect(sim.signals()).toEqual([false, false, false, false]);
    expect(play()).toEqual(first);
  });
  it('a hazard reports what touched it', () => {
    const out = run(scene([ground, box('spikes', 0, 0.1, 1, 0.1, { kind: 'fixed', props: { role: 'hazard' } }), ball('b', 0, 2)]), 1.5);
    expect(out.events[0]).toEqual({ kind: 'hazard', body: 'spikes', other: 'b' });
  });
});
