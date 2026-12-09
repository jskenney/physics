import { describe, expect, it } from 'vitest';
import { Store } from '../src/core/store';
import { ground } from '../src/levels/engine-test';
import { createPlanckWorld } from '../src/physics/planck';
import { addBody, bodyBounds, duplicateBodies, hitTest, moveBody, nextId, removeBodies, rotateBody, scaleBody, selectionBounds, updateBodies } from '../src/scene/edit';
import { emptyScene, validateScene, type BodyDef, type SceneDoc } from '../src/scene/schema';
import { Simulation } from '../src/sim/simulation';

const ball = (id: string, x: number, y: number): BodyDef => ({ id, kind: 'dynamic', material: 'rubber', shapes: [{ type: 'circle', r: 0.25 }], pose: { x, y, angle: 0 } });
const plank = (id: string, x: number, y: number): BodyDef => ({
  id,
  kind: 'fixed',
  material: 'wood',
  shapes: [{ type: 'polyline', points: [[-1, 0], [1, 0]], thickness: 0.2 }],
  pose: { x, y, angle: 0 },
});
const base = (): SceneDoc => {
  const d = emptyScene();
  d.bodies.push({ ...ground('ground', -10, 10, 0), locked: true });
  return d;
};

describe('editing history', () => {
  it('undo and redo walk back and forth through edits exactly', () => {
    const store = new Store(base());
    const d0 = store.doc;
    store.commit(addBody(store.doc, ball('b1', 0, 2)));
    const d1 = store.doc;
    store.commit(addBody(store.doc, ball('b2', 1, 2)));
    const d2 = store.doc;
    expect(store.canRedo).toBe(false);
    store.undo();
    expect(store.doc).toBe(d1);
    store.undo();
    expect(store.doc).toBe(d0);
    expect(store.canUndo).toBe(false);
    store.undo();
    expect(store.doc).toBe(d0);
    store.redo();
    store.redo();
    expect(store.doc).toBe(d2);
    // A new edit after undo discards the redo branch.
    store.undo();
    store.commit(addBody(store.doc, ball('b3', 2, 2)));
    expect(store.canRedo).toBe(false);
    expect(store.doc.bodies.map((b) => b.id)).toEqual(['ground', 'b1', 'b3']);
  });

  it('a previewed drag becomes one undo step, or none if cancelled', () => {
    const store = new Store(addBody(base(), ball('b1', 0, 2)));
    const start = store.doc;
    const ids = new Set(['b1']);
    for (let i = 1; i <= 10; i++) store.preview(updateBodies(start, ids, (b) => moveBody(b, i * 0.1, 0)));
    expect(store.canUndo).toBe(false);
    store.commit(store.doc);
    expect(store.doc.bodies[1]!.pose.x).toBeCloseTo(1);
    store.undo();
    expect(store.doc).toBe(start);
    expect(store.canUndo).toBe(false);

    store.preview(updateBodies(start, ids, (b) => moveBody(b, 5, 0)));
    store.cancelPreview();
    expect(store.doc).toBe(start);
    expect(store.canUndo).toBe(false);
  });

  it('selection never points at a body that no longer exists', () => {
    const store = new Store(base());
    store.commit(addBody(store.doc, ball('b1', 0, 2)));
    store.select(['b1']);
    store.undo();
    expect(store.selection.size).toBe(0);
  });
});

describe('scene edits', () => {
  it('ids stay unique through adds, deletes and duplicates', () => {
    let doc = base();
    doc = addBody(doc, ball(nextId(doc), 0, 1));
    doc = addBody(doc, ball(nextId(doc), 1, 1));
    doc = removeBodies(doc, new Set(['b1']));
    doc = addBody(doc, ball(nextId(doc), 2, 1));
    const dup = duplicateBodies(doc, new Set(['b2', 'b3', 'ground']), 0.5, 0.5);
    expect(dup.ids.length).toBe(2);
    validateScene(dup.doc);
    expect(dup.doc.bodies.find((b) => b.id === dup.ids[0])!.pose).toMatchObject({ x: 1.5, y: 1.5 });
  });

  it('removing a body removes joints attached to it', () => {
    let doc = base();
    doc = addBody(addBody(doc, ball('b1', 0, 1)), ball('b2', 1, 1));
    doc = { ...doc, joints: [{ id: 'j1', type: 'revolute', a: 'b1', b: 'b2', anchor: [0.5, 1] }] };
    validateScene(removeBodies(doc, new Set(['b2'])));
    expect(removeBodies(doc, new Set(['b2'])).joints).toEqual([]);
  });

  it('hit testing follows the real shape, respects rotation and skips scenery', () => {
    let doc = base();
    doc = addBody(doc, rotateBody(plank('p', 3, 3), [3, 3], Math.PI / 2));
    doc = addBody(doc, ball('b', 0, 2));
    expect(hitTest(doc, [3, 3.9], 0)?.id).toBe('p');
    expect(hitTest(doc, [3.9, 3], 0)).toBeUndefined();
    expect(hitTest(doc, [0.2, 2.1], 0)?.id).toBe('b');
    expect(hitTest(doc, [0.3, 2.3], 0)).toBeUndefined();
    expect(hitTest(doc, [0.3, 2.3], 0.2)?.id).toBe('b');
    expect(hitTest(doc, [0, -0.2], 0)).toBeUndefined();
    expect(hitTest(doc, [0, -0.2], 0, undefined, () => true)?.id).toBe('ground');
  });

  it('move, rotate and scale transform bounds as expected', () => {
    const p = plank('p', 0, 0);
    expect(bodyBounds(p, p.pose)).toMatchObject({ minX: -1.1, maxX: 1.1, minY: -0.1, maxY: 0.1 });
    const r = rotateBody(p, [1, 0], Math.PI / 2);
    expect(r.pose.x).toBeCloseTo(1);
    expect(r.pose.y).toBeCloseTo(-1);
    const s = scaleBody(p, [0, 0], 2);
    expect(bodyBounds(s, s.pose).maxX).toBeCloseTo(2.2);
    // Shrinking stops before the body becomes an unstable speck.
    const tiny = scaleBody(ball('b', 0, 0), [0, 0], 0.0001);
    expect((tiny.shapes[0] as { r: number }).r).toBeGreaterThan(0.03);
    const doc = addBody(addBody(base(), ball('a', -2, 1)), ball('b', 2, 3));
    expect(selectionBounds(doc, new Set(['a', 'b']))).toMatchObject({ minX: -2.25, maxX: 2.25, minY: 0.75, maxY: 3.25 });
  });
});

describe('build mode and live draw', () => {
  it('edits before play rebuild the world; reset always returns to the construction', () => {
    const store = new Store(base());
    const sim = new Simulation(store.doc, createPlanckWorld);
    store.subscribe((doc) => sim.setScene(doc));
    store.commit(addBody(store.doc, ball('b1', 0, 3)));
    expect(sim.state('b1')).toMatchObject({ x: 0, y: 3 });
    for (let i = 0; i < 120; i++) sim.stepOnce();
    expect(sim.state('b1')!.y).toBeLessThan(1);
    sim.reset();
    expect(sim.state('b1')).toMatchObject({ x: 0, y: 3 });
    expect(store.doc.bodies.length).toBe(2);
  });

  it('a body drawn while running joins the running world without disturbing it', () => {
    const store = new Store(addBody(base(), ball('b1', 0, 3)));
    const sim = new Simulation(store.doc, createPlanckWorld);
    store.subscribe((doc) => sim.setScene(doc));
    for (let i = 0; i < 30; i++) sim.stepOnce();
    const mid = sim.state('b1')!;
    expect(sim.live).toBe(true);

    store.commit(addBody(store.doc, plank('p1', 0, 1)));
    // The falling ball kept its place and speed; time did not restart.
    expect(sim.state('b1')).toEqual(mid);
    expect(sim.steps).toBe(30);
    // Long enough for the rubber ball to stop bouncing and fall asleep on the plank.
    for (let i = 0; i < 900; i++) sim.stepOnce();
    expect(sim.state('b1')!.awake).toBe(false);
    // It landed on the new plank instead of the ground.
    expect(sim.state('b1')!.y).toBeGreaterThan(1.2);

    // Undoing the live addition takes the plank out again and the ball drops.
    store.undo();
    expect(sim.state('p1')).toBeUndefined();
    for (let i = 0; i < 900; i++) sim.stepOnce();
    expect(sim.state('b1')!.y).toBeLessThan(0.4);

    // Redo then reset: the plank is part of the construction, where it was drawn.
    store.redo();
    sim.reset();
    expect(sim.state('p1')).toMatchObject({ x: 0, y: 1 });
    expect(sim.state('b1')).toMatchObject({ x: 0, y: 3 });
  });

  it('bodies that fall out of the world are parked, not simulated forever', () => {
    const doc = emptyScene();
    doc.bodies.push(ball('b1', 0, 0));
    const sim = new Simulation(doc, createPlanckWorld);
    for (let i = 0; i < 60 * 12; i++) sim.stepOnce();
    const y = sim.state('b1')!.y;
    for (let i = 0; i < 60; i++) sim.stepOnce();
    expect(sim.state('b1')!.y).toBe(y);
    expect(y).toBeGreaterThan(-80);
  });
});

describe('materials in play', () => {
  const slide = (material: string) => {
    const doc = emptyScene();
    doc.bodies.push({ ...ground('ground', -5, 60, 0), material });
    doc.bodies.push({ id: 'puck', kind: 'dynamic', material, shapes: [{ type: 'box', hw: 0.3, hh: 0.15 }], pose: { x: 0, y: 0.16, angle: 0 } });
    doc.world.gravity = [3, -9.8];
    const sim = new Simulation(doc, createPlanckWorld);
    for (let i = 0; i < 180; i++) sim.stepOnce();
    return sim.state('puck')!.x;
  };
  const bounce = (material: string) => {
    const doc = emptyScene();
    doc.bodies.push(ground('ground', -5, 5, 0));
    doc.bodies.push({ id: 'ball', kind: 'dynamic', material, shapes: [{ type: 'circle', r: 0.25 }], pose: { x: 0, y: 3, angle: 0 } });
    const sim = new Simulation(doc, createPlanckWorld);
    let hit = false;
    let peak = 0;
    for (let i = 0; i < 240; i++) {
      sim.stepOnce();
      const s = sim.state('ball')!;
      if (s.vy > 0) hit = true;
      if (hit) peak = Math.max(peak, s.y);
    }
    return peak;
  };

  it('ice slides where wood and stone grip', () => {
    expect(slide('ice')).toBeGreaterThan(8);
    expect(slide('wood')).toBeLessThan(0.5);
    expect(slide('stone')).toBeLessThan(0.5);
  });

  it('rubber bounces much higher than wood or stone', () => {
    const rubber = bounce('rubber');
    expect(rubber).toBeGreaterThan(1.5);
    expect(rubber).toBeGreaterThan(bounce('wood') * 2);
    expect(bounce('stone')).toBeLessThan(0.6);
  });

  it('on a balanced plank, steel outweighs foam of the same size', () => {
    const tilt = (left: string, right: string) => {
      const doc = emptyScene();
      doc.bodies.push(ground('ground', -5, 5, 0));
      doc.bodies.push({ id: 'pivot', kind: 'fixed', material: 'stone', shapes: [{ type: 'polygon', points: [[-0.3, 0], [0.3, 0], [0, 0.6]] }], pose: { x: 0, y: 0, angle: 0 } });
      doc.bodies.push({ id: 'plank', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 2, hh: 0.06 }], pose: { x: 0, y: 0.67, angle: 0 } });
      doc.bodies.push({ id: 'l', kind: 'dynamic', material: left, shapes: [{ type: 'box', hw: 0.25, hh: 0.25 }], pose: { x: -1.5, y: 0.99, angle: 0 } });
      doc.bodies.push({ id: 'r', kind: 'dynamic', material: right, shapes: [{ type: 'box', hw: 0.25, hh: 0.25 }], pose: { x: 1.5, y: 0.99, angle: 0 } });
      const sim = new Simulation(doc, createPlanckWorld);
      for (let i = 0; i < 90; i++) sim.stepOnce();
      return sim.state('plank')!.angle;
    };
    // Positive angle is counter-clockwise: the left end goes down.
    expect(tilt('steel', 'foam')).toBeGreaterThan(0.1);
    expect(tilt('foam', 'steel')).toBeLessThan(-0.1);
    expect(Math.abs(tilt('wood', 'wood'))).toBeLessThan(0.03);
  });

  it('a ball rolling on flat ground slows down and stops', () => {
    const doc = emptyScene();
    doc.bodies.push(ground('ground', -5, 200, 0));
    doc.bodies.push({ id: 'ramp', kind: 'fixed', material: 'wood', shapes: [{ type: 'polyline', points: [[-3, 2], [0, 0.1]], thickness: 0.1 }], pose: { x: 0, y: 0, angle: 0 } });
    doc.bodies.push({ id: 'ball', kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.25 }], pose: { x: -2.6, y: 2.2, angle: 0 } });
    const sim = new Simulation(doc, createPlanckWorld);
    let top = 0;
    for (let i = 0; i < 60 * 40; i++) {
      sim.stepOnce();
      top = Math.max(top, sim.state('ball')!.vx);
    }
    const s = sim.state('ball')!;
    expect(top).toBeGreaterThan(3);
    // It coasts a good distance first, then really does stop.
    expect(s.x).toBeGreaterThan(8);
    expect(s.x).toBeLessThan(80);
    expect(s.awake).toBe(false);
  });
});

import { connected, hitJoint, jointEnds, removeJoints, transformBodies } from '../src/scene/edit';
import { BLUEPRINTS, insertBuild } from '../src/levels/blueprints';
import { createPlanckWorld as makeWorld } from '../src/physics/planck';
import { Simulation as Sim } from '../src/sim/simulation';
import { emptyScene as blank, validateScene as check, type BodyDef as B, type JointDef as J, type SceneDoc as Doc } from '../src/scene/schema';

describe('parts', () => {
  const body = (id: string, x: number, y: number, extra: Partial<B> = {}): B => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 1, hh: 0.2 }], pose: { x, y, angle: 0 }, ...extra });
  const scene = (bodies: B[], joints: J[]): Doc => ({ ...blank(), bodies, joints });
  const cart = () =>
    scene(
      [body('chassis', 0, 1), body('w1', -0.8, 0.6), body('w2', 0.8, 0.6), body('loose', 5, 1), body('wall', 9, 1, { kind: 'fixed', locked: true })],
      [
        { id: 'j1', type: 'revolute', a: 'w1', b: 'chassis', anchor: [-0.8, 0.6] },
        { id: 'j2', type: 'revolute', a: 'w2', b: 'chassis', anchor: [0.8, 0.6] },
        { id: 'j3', type: 'rope', a: 'loose', b: null, anchor: [5, 1], anchorB: [5, 4] },
        { id: 'j4', type: 'weld', a: 'loose', b: 'wall', anchor: [8.2, 1] },
      ],
    );

  it('things joined together count as one group, but scenery is never pulled in', () => {
    expect([...connected(cart(), ['w1'])].sort()).toEqual(['chassis', 'w1', 'w2']);
    expect([...connected(cart(), ['loose'])]).toEqual(['loose']);
    expect([...connected(cart(), ['wall'])]).toEqual([]);
  });

  it('moving a group carries its parts, including the far end of a rope to the page', () => {
    const doc = cart();
    const moved = transformBodies(doc, new Set(['chassis', 'w1', 'w2', 'loose']), (b) => ({ ...b, pose: { ...b.pose, x: b.pose.x + 2 } }), (p) => [p[0] + 2, p[1]]);
    expect(moved.joints.map((j) => j.anchor)).toEqual([[1.2, 0.6], [2.8, 0.6], [7, 1], [10.2, 1]]);
    expect(moved.joints[2]!.anchorB).toEqual([7, 4]);
    expect(moved.bodies.find((b) => b.id === 'wall')!.pose.x).toBe(9);
    expect(() => check(moved)).not.toThrow();
  });

  it('erasing a body removes its parts; erasing a part leaves the bodies', () => {
    const doc = cart();
    expect(removeBodies(doc, new Set(['chassis'])).joints.map((j) => j.id)).toEqual(['j3', 'j4']);
    const fewer = removeJoints(doc, new Set(['j1']));
    expect(fewer.joints).toHaveLength(3);
    expect(fewer.bodies).toHaveLength(5);
    expect(removeJoints(doc, new Set(['nope']))).toBe(doc);
  });

  it('duplicating a machine copies the parts that hold it together', () => {
    const doc = cart();
    const out = duplicateBodies(doc, new Set(['chassis', 'w1', 'w2']), 3, 0);
    expect(out.ids).toHaveLength(3);
    expect(out.doc.joints).toHaveLength(6);
    const copies = out.doc.joints.slice(4);
    for (const j of copies) {
      expect(out.ids).toContain(j.a);
      expect(out.ids).toContain(j.b);
    }
    expect(copies[0]!.anchor).toEqual([2.2, 0.6]);
    expect(new Set(out.doc.joints.map((j) => j.id)).size).toBe(6);
    // Copying one wheel alone does not copy a pin to a chassis that was left behind.
    expect(duplicateBodies(doc, new Set(['w1']), 3, 0).doc.joints).toHaveLength(4);
  });

  it('finds the part under a point and follows bodies that have moved', () => {
    const doc = cart();
    expect(hitJoint(doc, [-0.75, 0.62], 0.2)?.id).toBe('j1');
    expect(hitJoint(doc, [5.05, 2.5], 0.2)?.id).toBe('j3');
    expect(hitJoint(doc, [3, 3], 0.2)).toBeUndefined();
    const ends = jointEnds(doc, doc.joints[2]!, (b) => (b.id === 'loose' ? { x: 6, y: 0, angle: 0 } : b.pose));
    expect(ends.a).toEqual([6, 0]);
    expect(ends.b).toEqual([5, 4]);
  });

  it('refuses parts that make no sense', () => {
    const doc = cart();
    expect(() => check({ ...doc, joints: [{ id: 'x', type: 'spring', a: 'loose', b: null, anchor: [0, 0] }] })).toThrow();
    expect(() => check({ ...doc, joints: [{ id: 'x', type: 'weld', a: 'loose', b: 'loose', anchor: [0, 0] }] })).toThrow();
    expect(() => check({ ...doc, joints: [{ id: 'x', type: 'laser' as 'weld', a: 'loose', b: null, anchor: [0, 0] }] })).toThrow();
  });

  const run = (doc: Doc, seconds: number) => {
    const sim = new Sim(doc, makeWorld);
    for (let i = 0; i < seconds * 60; i++) sim.stepOnce();
    return sim;
  };
  const ground: B = { id: 'ground', kind: 'fixed', material: 'stone', locked: true, shapes: [{ type: 'box', hw: 30, hh: 0.5 }], pose: { x: 0, y: -0.5, angle: 0 } };
  const ballAt = (id: string, x: number, y: number): B => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.3 }], pose: { x, y, angle: 0 } });

  it('a pin to the page holds a thing up while letting it swing', () => {
    const sim = run(scene([body('arm', 1, 5)], [{ id: 'j', type: 'revolute', a: 'arm', b: null, anchor: [0, 5] }]), 1.5);
    const s = sim.state('arm')!;
    expect(Math.hypot(s.x, s.y - 5)).toBeCloseTo(1, 1);
    expect(s.y).toBeLessThan(4.8);
  });

  it('glue holds a thing rigidly to the page', () => {
    const s = run(scene([body('shelf', 1, 5)], [{ id: 'j', type: 'weld', a: 'shelf', b: null, anchor: [0, 5] }]), 2).state('shelf')!;
    expect(Math.hypot(s.x - 1, s.y - 5)).toBeLessThan(0.1);
  });

  it('a rope stops a falling thing at its length; a spring lets it bob and then hold', () => {
    const roped = run(scene([ballAt('b', 0, 5)], [{ id: 'j', type: 'rope', a: 'b', b: null, anchor: [0, 5], anchorB: [0, 7] }]), 4).state('b')!;
    expect(roped.y).toBeGreaterThan(4.9);
    const dropped = run(scene([ballAt('b', 1.5, 7)], [{ id: 'j', type: 'rope', a: 'b', b: null, anchor: [1.5, 7], anchorB: [0, 7] }]), 0.6).state('b')!;
    expect(Math.hypot(dropped.x, dropped.y - 7)).toBeLessThanOrEqual(1.56);
    expect(dropped.y).toBeLessThan(6.5);
    const sprung = run(scene([ballAt('b', 0, 5)], [{ id: 'j', type: 'spring', a: 'b', b: null, anchor: [0, 5], anchorB: [0, 7] }]), 8).state('b')!;
    expect(sprung.y).toBeLessThan(5);
    expect(sprung.y).toBeGreaterThan(4.6);
    expect(Math.abs(sprung.vy)).toBeLessThan(0.2);
  });

  it('a long rope is a chain of links that hangs, and never stretches past its length', () => {
    const sim = run(scene([ballAt('b', 3, 7)], [{ id: 'j', type: 'rope', a: 'b', b: null, anchor: [3, 7], anchorB: [0, 7] }]), 0);
    expect(sim.ropePath('j')!.length).toBe(12);
    let farthest = 0;
    for (let i = 0; i < 240; i++) {
      sim.stepOnce();
      const s = sim.state('b')!;
      farthest = Math.max(farthest, Math.hypot(s.x, s.y - 7));
    }
    expect(farthest).toBeLessThan(3.08);
    // The links run from one end to the other without gaps.
    const path = [[sim.state('b')!.x, sim.state('b')!.y], ...sim.ropePath('j')!, [0, 7]] as [number, number][];
    for (let i = 1; i < path.length; i++) expect(Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1])).toBeLessThan(0.4);
    // A very short rope is a plain length limit with no links.
    expect(run(scene([ballAt('b', 0.3, 7)], [{ id: 'j', type: 'rope', a: 'b', b: null, anchor: [0.3, 7], anchorB: [0, 7] }]), 0).ropePath('j')).toBeUndefined();
    expect(sim.ropePath('nothing')).toBeUndefined();
  });

  it('a rope drapes over a fixed peg instead of passing through it, and moving things pass through a rope', () => {
    const peg: B = { id: 'peg', kind: 'fixed', material: 'stone', shapes: [{ type: 'circle', r: 0.4 }], pose: { x: 0, y: 5, angle: 0 } };
    const weight: B = { id: 'w', kind: 'dynamic', material: 'stone', shapes: [{ type: 'box', hw: 0.4, hh: 0.4 }], pose: { x: 3, y: 6, angle: 0 } };
    // Tied to the page on the left, running over the peg to a weight on the right.
    const sim = run(scene([peg, weight], [{ id: 'j', type: 'rope', a: 'w', b: null, anchor: [3, 6], anchorB: [-3, 6] }]), 6);
    const s = sim.state('w')!;
    // Without the peg the weight would hang straight below the left end, at x = -3.
    expect(s.x).toBeGreaterThan(-0.2);
    expect(s.y).toBeLessThan(5);
    for (const [x, y] of sim.ropePath('j')!) expect(Math.hypot(x, y - 5)).toBeGreaterThan(0.33);
    // A ball dropped straight through a slack rope is not caught by it.
    const through = run(scene([ground, ballAt('end', 2, 4), ballAt('faller', 1, 8)], [{ id: 'j', type: 'rope', a: 'end', b: null, anchor: [2, 4], anchorB: [0, 4] }]), 4);
    expect(through.state('faller')!.y).toBeLessThan(0.5);
  });

  it('erasing a roped thing while the simulation runs takes its rope with it', () => {
    const doc = scene([ballAt('b', 2, 7)], [{ id: 'j', type: 'rope', a: 'b', b: null, anchor: [2, 7], anchorB: [0, 7] }]);
    const sim = run(doc, 0.5);
    expect(sim.ropePath('j')).toBeDefined();
    sim.setScene({ ...doc, bodies: [], joints: [] });
    expect(sim.ropePath('j')).toBeUndefined();
    expect(() => sim.stepOnce()).not.toThrow();
  });

  it('a motor turns a wheel and drives a car along the ground', () => {
    const car = BLUEPRINTS.find((b) => b.id === 'car')!.build();
    const placed = insertBuild(scene([ground], []), car, 0, 0)!;
    expect(() => check(placed.doc)).not.toThrow();
    const sim = run(placed.doc, 4);
    expect(sim.state(placed.ids[0]!)!.x).toBeGreaterThan(3);
  });

  it('every ready-made machine is a valid scene fragment, gets fresh names, and runs without blowing up', () => {
    for (const bp of BLUEPRINTS) {
      const once = insertBuild(scene([ground], []), bp.build(), 0, 0)!;
      const twice = insertBuild(once.doc, bp.build(), 8, 0)!;
      expect(() => check(twice.doc)).not.toThrow();
      expect(new Set(twice.doc.bodies.map((b) => b.id)).size).toBe(twice.doc.bodies.length);
      expect(twice.doc.joints.length).toBe(bp.build().joints.length * 2);
      const sim = run(twice.doc, 5);
      for (const id of [...once.ids, ...twice.ids]) {
        const s = sim.state(id)!;
        expect(Number.isFinite(s.x + s.y)).toBe(true);
        expect(Math.abs(s.x) + Math.abs(s.y)).toBeLessThan(200);
      }
    }
  });
});

describe('turning a drawing into a gear', () => {
  it('makes it one round wheel on an axle, keeping its place and material', async () => {
    const { asGear } = await import('../src/scene/edit');
    const block: BodyDef = { id: 'b', kind: 'fixed', material: 'steel', shapes: [{ type: 'box', hw: 0.8, hh: 0.3 }], pose: { x: 2, y: 3, angle: 0 }, props: { role: 'fan', dir: 1, signal: 2 } };
    const doc = asGear({ ...emptyScene(), bodies: [block] }, 'b');
    const g = doc.bodies[0]!;
    expect(g.kind).toBe('dynamic');
    expect(g.material).toBe('steel');
    expect(g.shapes).toHaveLength(1);
    expect(g.shapes[0]).toMatchObject({ type: 'circle' });
    expect((g.shapes[0] as { r: number }).r).toBeCloseTo(0.8, 6);
    expect([g.pose.x, g.pose.y]).toEqual([2, 3]);
    expect(g.props).toEqual({ role: 'gear' });
    expect(doc.joints).toHaveLength(1);
    expect(doc.joints[0]).toMatchObject({ type: 'revolute', a: 'b', b: null, anchor: [2, 3] });
    expect(() => validateScene(doc)).not.toThrow();
    // Doing it twice adds no second axle.
    expect(asGear(doc, 'b').joints).toHaveLength(1);
  });

  it('pins it to whatever is underneath, and leaves a round wheel its size', async () => {
    const { asGear } = await import('../src/scene/edit');
    const doc = asGear({ ...emptyScene(), bodies: [ball('w', 1, 1)] }, 'w', () => 'board');
    expect(doc.bodies[0]!.shapes).toEqual(ball('w', 1, 1).shapes);
    expect(doc.joints[0]!.b).toBe('board');
  });
});
