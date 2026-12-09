import { describe, expect, it } from 'vitest';
import { OBJECT_TOOLS, roleInfo } from '../src/core/settings';
import { createPlanckWorld } from '../src/physics/planck';
import { isObject, makeObject, OBJECTS } from '../src/scene/objects';
import { emptyScene, validateScene, type BodyDef, type SceneDoc } from '../src/scene/schema';
import { Simulation } from '../src/sim/simulation';

const floor: BodyDef = { id: 'ground', kind: 'fixed', material: 'earth', shapes: [{ type: 'box', hw: 30, hh: 0.5 }], pose: { x: 0, y: -0.5, angle: 0 } };
const ground = () => floor;

const scene = (bodies: BodyDef[]): SceneDoc => ({ ...emptyScene(), bodies });
const ball = (id: string, x: number, y: number, material = 'wood', r = 0.25): BodyDef => ({ id, kind: 'dynamic', material, shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 } });
function run(doc: SceneDoc, seconds: number): Simulation {
  const sim = new Simulation(validateScene(doc), createPlanckWorld);
  for (let i = 0; i < seconds * 60; i++) sim.stepOnce();
  return sim;
}

describe('ready-made objects', () => {
  it('there is one for every tool, each a valid scene object of its own shape and a known special kind', () => {
    for (const what of OBJECT_TOOLS) {
      const b = makeObject('o', what, [1, 2]);
      expect(() => validateScene(scene([b]))).not.toThrow();
      expect(b.props?.role).toBe(what);
      expect(roleInfo(what).label).toBeTruthy();
      expect(b.material).toBe(OBJECTS[what].material);
      expect(isObject(b)).toBe(true);
    }
    // A drawing given a behaviour is not one: it keeps the look of what was drawn.
    expect(isObject({ ...ball('b', 0, 0), props: { role: 'fan' }, stroke: { points: [[0, 0], [1, 1]], width: 0.1 } } as BodyDef)).toBe(false);
    expect(isObject(ball('b', 0, 0))).toBe(false);
  });

  it('a click puts one down as it comes: a fan pointing right, a launcher up, a tap down', () => {
    expect(makeObject('o', 'fan', [0, 0]).pose.angle).toBe(0);
    expect(makeObject('o', 'launcher', [0, 0]).pose.angle).toBeCloseTo(Math.PI / 2, 9);
    expect(makeObject('o', 'thruster', [0, 0]).pose.angle).toBeCloseTo(Math.PI / 2, 9);
    expect(makeObject('o', 'tap', [0, 0]).pose.angle).toBeCloseTo(-Math.PI / 2, 9);
    expect(makeObject('o', 'trampoline', [3, 1]).shapes).toEqual([{ type: 'box', hw: 1, hh: 0.15 }]);
    expect(makeObject('o', 'planet', [0, 0]).shapes).toEqual([{ type: 'circle', r: 0.6 }]);
    // A twitch of the hand is still a click.
    expect(makeObject('o', 'fan', [0, 0], [0.1, 0.1]).pose.angle).toBe(0);
  });

  it('dragging aims, stretches or sizes it', () => {
    const fan = makeObject('o', 'fan', [0, 0], [-1, 1]);
    expect(fan.pose.angle).toBeCloseTo((3 * Math.PI) / 4, 9);
    expect([fan.pose.x, fan.pose.y]).toEqual([0, 0]);
    const belt = makeObject('o', 'conveyor', [0, 0], [4, 0]);
    expect(belt.shapes).toEqual([{ type: 'box', hw: 2, hh: 0.18 }]);
    expect(belt.pose).toMatchObject({ x: 2, y: 0 });
    expect(belt.props?.dir).toBe(0);
    // Right to left, it runs to the left, and stays the right way up.
    const back = makeObject('o', 'conveyor', [4, 0], [0, 0]);
    expect(back.pose.x).toBeCloseTo(2, 9);
    expect(Math.abs(back.pose.angle)).toBeLessThan(1e-9);
    expect(back.props?.dir).toBe(2);
    // No shorter or longer than is sensible.
    expect((makeObject('o', 'trampoline', [0, 0], [0.3, 0]).shapes[0] as { hw: number }).hw).toBeCloseTo(0.4, 9);
    expect((makeObject('o', 'trampoline', [0, 0], [30, 0]).shapes[0] as { hw: number }).hw).toBeCloseTo(3, 9);
    expect(makeObject('o', 'planet', [0, 0], [1.5, 0]).shapes).toEqual([{ type: 'circle', r: 1.5 }]);
    // A thing with no aim or size simply goes where the pointer was let go.
    expect(makeObject('o', 'magnet', [0, 0], [2, 1]).pose).toMatchObject({ x: 2, y: 1 });
  });

  it('they do their jobs: a launcher throws up, a fan aimed up holds foam aloft, a thruster lifts off, a belt carries', () => {
    const up = run(scene([ground(), makeObject('l', 'launcher', [0, 0.3]), ball('b', 0, 1.2)]), 1.2);
    expect(up.state('b')!.y).toBeGreaterThan(3);

    const held = run(scene([ground(), makeObject('f', 'fan', [0, 0.35], [0, 1.35]), ball('b', 0, 2, 'foam', 0.3)]), 6);
    expect(held.state('b')!.y).toBeGreaterThan(1.5);
    const dropped = run(scene([ground(), ball('b', 0, 2, 'foam', 0.3)]), 6);
    expect(dropped.state('b')!.y).toBeLessThan(0.5);

    const rocket = run(scene([ground(), makeObject('t', 'thruster', [0, 0.46])]), 2);
    expect(rocket.state('t')!.y).toBeGreaterThan(3);

    const carried = run(scene([ground(), makeObject('c', 'conveyor', [-2, 1], [2, 1]), { id: 'x', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 0.2, hh: 0.2 }], pose: { x: -1, y: 1.4, angle: 0 } }]), 1);
    expect(carried.state('x')!.x).toBeGreaterThan(0);
    const other = run(scene([ground(), makeObject('c', 'conveyor', [2, 1], [-2, 1]), { id: 'x', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 0.2, hh: 0.2 }], pose: { x: 1, y: 1.4, angle: 0 } }]), 1);
    expect(other.state('x')!.x).toBeLessThan(0);
  });

  it('a switch sets off a trapdoor, and a sensor sees a ball fall through it without stopping it', () => {
    const sim = run(scene([ground(), makeObject('s', 'switch', [0, 0.15], [0, 0.15], { props: { signal: 1 } }), makeObject('d', 'trapdoor', [4, 3], [6, 3], { props: { signal: 1 } }), ball('b', 0, 1.5)]), 2);
    expect(sim.signals()[1]).toBe(true);
    expect(sim.state('d')!.y).toBeLessThan(2.5);

    // A sensor lying across the ball's fall.
    const seen = run(scene([ground(), makeObject('e', 'sensor', [-0.75, 3], [0.75, 3], { props: { signal: 2 } }), ball('b', 0, 5)]), 2.5);
    expect(seen.signals()[2]).toBe(true);
    expect(seen.state('b')!.y).toBeLessThan(0.5);
  });

  it('they are neither burnt by a heater nor melted', () => {
    const sim = run(scene([ground(), makeObject('h', 'heater', [0, 0.4]), makeObject('d', 'trapdoor', [0.8, 0.1], [2.8, 0.1], { kind: 'fixed' })]), 8);
    expect(sim.burning()).toEqual([]);
    expect(sim.melted.size).toBe(0);
  });
});

describe('electromagnet', () => {
  const bolt = (x: number, material = 'steel'): BodyDef => ({ id: 'bolt', kind: 'dynamic', material, shapes: [{ type: 'circle', r: 0.15 }], pose: { x, y: 0.15, angle: 0 } });
  // A timer, off to one side, that turns signal B on a second after Play.
  const timer = makeObject('t', 'timer', [-8, 4], [-8, 4], { props: { signal: 1, seconds: 1 } });

  it('pulls steel only while its signal is on', () => {
    const em = makeObject('m', 'electromagnet', [0, 0.3], [0, 0.3], { props: { signal: 1 } });
    expect(em.props).toEqual({ role: 'electromagnet', signal: 1 });
    // Nothing turns the signal on: the bolt stays where it is.
    expect(run(scene([ground(), em, bolt(2)]), 3).state('bolt')!.x).toBeCloseTo(2, 1);
    // Switched on after a second: the bolt is drawn in.
    const sim = new Simulation(validateScene(scene([ground(), em, timer, bolt(2)])), createPlanckWorld);
    for (let i = 0; i < 50; i++) sim.stepOnce();
    expect(sim.state('bolt')!.x).toBeCloseTo(2, 1);
    for (let i = 0; i < 180; i++) sim.stepOnce();
    expect(sim.state('bolt')!.x).toBeLessThan(1.2);
    // Wood feels nothing either way.
    expect(run(scene([ground(), em, timer, bolt(2, 'wood')]), 4).state('bolt')!.x).toBeCloseTo(2, 1);
  });

  it('holds a bolt up while it is on and drops it when a rule switches it off', () => {
    const em = makeObject('m', 'electromagnet', [0, 2], [0, 2], { props: { signal: 1 } });
    // The bolt starts just under the magnet, inside a sensor that turns the magnet on as soon as it stirs.
    const eye = makeObject('e', 'sensor', [-0.75, 1.5], [0.75, 1.5], { props: { signal: 1 } });
    const hung: BodyDef = { ...bolt(0), pose: { x: 0, y: 1.53, angle: 0 } };
    const doc = { ...scene([ground(), em, eye, hung]), automation: [{ id: 'r1', when: { on: 1 }, wait: 2, then: 'off' as const, signal: 1 }] };
    const sim = new Simulation(validateScene(doc), createPlanckWorld);
    for (let i = 0; i < 90; i++) sim.stepOnce();
    expect(sim.signals()[1]).toBe(true);
    expect(sim.state('bolt')!.y).toBeGreaterThan(1.4);
    for (let i = 0; i < 120; i++) sim.stepOnce();
    expect(sim.signals()[1]).toBe(false);
    expect(sim.state('bolt')!.y).toBeLessThan(0.3);
    // With no magnet it would simply have fallen.
    expect(run(scene([ground(), eye, hung]), 1.5).state('bolt')!.y).toBeLessThan(0.3);
  });
});
