import { describe, expect, it } from 'vitest';
import { roleProps, withRole } from '../src/core/settings';
import { Store } from '../src/core/store';
import { BLUEPRINTS, insertBuild } from '../src/levels/blueprints';
import { addStar, addZone, defaultSetup, describeGoals, levelFromDoc, mendGoals, readSetup, setChain, writeSetup } from '../src/levels/custom';
import { attempt } from '../src/levels/play';
import { ChainLog } from '../src/objectives/chain';
import type { BodyState } from '../src/physics/adapter';
import { createPlanckWorld } from '../src/physics/planck';
import { freshName, loadMachines, machineFrom, saveMachines } from '../src/save/machines';
import { Storage } from '../src/save/storage';
import { emptyScene, MINE, parseScene, serializeScene, validateScene, type BodyDef, type JointDef, type SceneDoc } from '../src/scene/schema';

const box = (id: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ball = (id: string, x: number, y: number): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.3 }], pose: { x, y, angle: 0 } });
const ground = box('ground', 0, -0.5, 14, 0.5, { kind: 'fixed', material: 'earth' });
const doc = (bodies: BodyDef[], joints: JointDef[] = []): SceneDoc => ({ ...emptyScene(), bodies, joints });
function memory(): Storage {
  const data = new Map<string, string>();
  return new Storage({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 });
}

describe('special behaviours on drawings', () => {
  it('each keeps only the options it uses', () => {
    const o = { signal: 2, dir: 3, seconds: 5 };
    expect(roleProps(null, o)).toEqual({});
    expect(roleProps('trampoline', o)).toEqual({ role: 'trampoline' });
    expect(roleProps('launcher', o)).toEqual({ role: 'launcher', dir: 3 });
    // A belt only runs one way or the other.
    expect(roleProps('conveyor', o)).toEqual({ role: 'conveyor', dir: 0 });
    expect(roleProps('conveyor', { ...o, dir: 2 })).toEqual({ role: 'conveyor', dir: 2 });
    expect(roleProps('timer', o)).toEqual({ role: 'timer', signal: 2, seconds: 5 });
    expect(roleProps('trapdoor', o)).toEqual({ role: 'trapdoor', signal: 2 });
  });
  it('changing or removing one leaves the body\'s other properties alone', () => {
    const o = { signal: 1, dir: 0, seconds: 2 };
    expect(withRole({ density: 3, role: 'timer', signal: 3, seconds: 5 }, 'switch', o)).toEqual({ density: 3, role: 'switch', signal: 1 });
    expect(withRole({ density: 3, role: 'timer', signal: 3, seconds: 5 }, null, o)).toEqual({ density: 3 });
    expect(withRole({ role: 'launcher', dir: 1 }, null, o)).toBeUndefined();
  });
  it('are checked when a scene is read, and survive saving', () => {
    const good = doc([box('a', 0, 0, 1, 1, { props: { role: 'timer', signal: 3, seconds: 5 } })], []);
    expect(parseScene(serializeScene(good)).bodies[0]!.props).toEqual({ role: 'timer', signal: 3, seconds: 5 });
    expect(() => validateScene(doc([box('a', 0, 0, 1, 1, { props: { role: 'teleporter' as never } })]))).toThrow(/role/);
    expect(() => validateScene(doc([box('a', 0, 0, 1, 1, { props: { role: 'switch', signal: 4 } })]))).toThrow(/signal/);
    const motor: JointDef = { id: 'j', type: 'revolute', a: 'a', b: null, anchor: [0, 0], params: { motor: true, waitFor: 9 } };
    expect(() => validateScene(doc([box('a', 0, 0, 1, 1)], [motor]))).toThrow(/signal/);
  });
});

describe('chain log', () => {
  const state = (angle: number) => () => ({ x: 0, y: 0, angle, vx: 0, vy: 0, omega: 0, awake: true, knock: 0 }) as BodyState;
  it('counts each kind once, in the order it first happened, and forgets on reset', () => {
    const log = new ChainLog(doc([]));
    expect(log.step([{ kind: 'timer', body: 't' }, { kind: 'trapdoor', body: 'd' }], state(0))).toEqual(['timer', 'trapdoor']);
    expect(log.step([{ kind: 'timer', body: 't2' }, { kind: 'bounce', body: 'p', other: 'b' }], state(0))).toEqual(['bounce']);
    expect(log.note('break')).toBe(true);
    expect(log.note('break')).toBe(false);
    expect(log.kinds).toEqual(['timer', 'trapdoor', 'bounce', 'break']);
    log.reset();
    expect(log.kinds).toEqual([]);
  });
  it('a hazard being touched is not part of a chain', () => {
    expect(new ChainLog(doc([])).step([{ kind: 'hazard', body: 'h', other: 'b' }], state(0))).toEqual([]);
  });
  it('something toppling counts only for loose, unjoined, non-round ordinary things', () => {
    const domino = box('d', 0, 0.75, 0.1, 0.75);
    expect(new ChainLog(doc([domino])).step([], state(0.5))).toEqual([]);
    expect(new ChainLog(doc([domino])).step([], state(1.3))).toEqual(['topple']);
    expect(new ChainLog(doc([ball('d', 0, 0)])).step([], state(9))).toEqual([]);
    expect(new ChainLog(doc([{ ...domino, kind: 'fixed' }])).step([], state(9))).toEqual([]);
    expect(new ChainLog(doc([{ ...domino, props: { role: 'trapdoor' } }])).step([], state(9))).toEqual([]);
    const arm: JointDef = { id: 'j', type: 'revolute', a: 'd', b: null, anchor: [0, 0] };
    expect(new ChainLog(doc([domino], [arm])).step([], state(9))).toEqual([]);
  });
  it('a real row of dominoes topples', () => {
    // The first domino is built leaning, past the point where it can stand.
    const row = [0, 1, 2].map((i) => box(`d${i}`, i * 0.9, 0.78, 0.1, 0.75, i === 0 ? { pose: { x: 0.1, y: 0.78, angle: -0.35 } } : {}));
    const level = levelFromDoc(setChain(doc([ground, ...row]), 1));
    expect(attempt(level, { bodies: [], joints: [] }, createPlanckWorld, 6).chain).toContain('topple');
  });
});

describe('Level Creator', () => {
  const page = () => doc([ground, ball('b', -5, 0.3), box('crate', 3, 0.5, 0.5, 0.5)]);

  it('a new level has sensible settings, and anything odd in a file falls back to them', () => {
    expect(readSetup(page())).toEqual(defaultSetup());
    const odd = { ...page(), rules: { title: '   ', target: 'nobody', parts: ['wheel', 'teleport', 'rope'], materials: ['wood', 'unobtainium'], special: 'yes', maxPieces: -3, area: { minX: 2, minY: 0, maxX: 1, maxY: 4 }, difficulty: 'Impossible' } };
    expect(readSetup(odd)).toEqual({ ...defaultSetup(), parts: ['wheel', 'rope'], materials: ['wood'] });
    expect(readSetup({ ...page(), rules: { materials: [] } }).materials).toEqual(['wood']);
  });

  it('goals are about the chosen object, follow a change of choice, and fall back to "anything built" if it is erased', () => {
    let d = addStar(addZone(writeSetup(page(), { target: 'b' }), [6, 0], [9, 2]), [0, 3]);
    expect(d.goals.map((g) => [g.type, g.body])).toEqual([['stay', 'b'], ['reach', 'b']]);
    expect(new Set(d.goals.map((g) => g.id)).size).toBe(2);
    d = writeSetup(setChain(d, 2), { target: 'crate' });
    expect(d.goals.map((g) => g.body)).toEqual(['crate', 'crate', MINE]);
    expect(() => validateScene(d)).not.toThrow();
    const erased = mendGoals({ ...d, bodies: d.bodies.filter((b) => b.id !== 'crate') });
    expect(erased.goals.map((g) => g.body)).toEqual([MINE, MINE, MINE]);
    expect(readSetup(erased).target).toBeNull();
    expect(() => validateScene(erased)).not.toThrow();
    // Nothing to mend returns the very same document.
    expect(mendGoals(d)).toBe(d);
    expect(setChain(d, 0).goals).toHaveLength(2);
  });

  it('the store mends goals on every edit, so an erased target can never leave a broken level', () => {
    const start = addStar(writeSetup(page(), { target: 'b' }), [0, 3]);
    const store = new Store(start);
    store.mend = mendGoals;
    store.commit({ ...start, bodies: start.bodies.filter((b) => b.id !== 'b') });
    expect(store.doc.goals[0]!.body).toBe(MINE);
    store.undo();
    expect(store.doc.goals[0]!.body).toBe('b');
  });

  it('says what the player must do in words', () => {
    expect(describeGoals(page())).toBe('This level has no goal yet.');
    expect(describeGoals(addStar(page(), [0, 3]))).toBe('Make something you build touch the star.');
    const both = setChain(addStar(addStar(addZone(writeSetup(page(), { target: 'b' }), [6, 0], [9, 2]), [0, 3]), [1, 3]), 3);
    expect(describeGoals(both)).toBe('Make the marked object touch all 2 stars and come to rest in the marked place, with at least 3 different kinds of thing happening.');
    expect(describeGoals(setChain(page(), 1))).toBe('Make at least 1 different kind of thing happen.');
  });

  it('playing a level turns everything on the page into scenery and applies the author\'s limits', () => {
    const authored = writeSetup(addZone(writeSetup(page(), { target: 'b' }), [6, 0], [9, 2]), { title: 'Roll home', parts: ['wheel'], materials: ['stone'], maxPieces: 3, special: true, area: { minX: -8, minY: 0, maxX: 0, maxY: 5 } });
    const level = levelFromDoc(authored);
    expect(level.title).toBe('Roll home');
    const scene = level.scene();
    expect(scene.bodies.every((b) => b.locked)).toBe(true);
    expect(scene.rules).toEqual({});
    expect(level.rules.tools).toEqual(['crayon', 'line', 'rect', 'circle', 'polygon', 'select', 'eraser', 'wheel']);
    expect(level.rules.materials).toEqual(['stone']);
    expect(level.rules.maxPieces).toBe(3);
    expect(level.rules.area).toEqual({ minX: -8, minY: 0, maxX: 0, maxY: 5 });
    expect(level.rules.roles).toContain('launcher');
    expect(level.rules.roles).not.toContain('hazard');
    expect(level.rules.fixed).toBeUndefined();
    // The authored page itself is untouched.
    expect(authored.bodies.some((b) => b.locked)).toBe(false);
  });

  it('a made level is judged by the same physics: unsolved as it stands, solved by a ramp, lost on a hazard', () => {
    const authored = addZone(writeSetup(doc([ground, { ...ball('b', -6, 3.31), props: { bullet: true } }, box('ledge', -6, 2.5, 1, 0.5, { kind: 'fixed' }), box('wall', 9.3, 1, 0.3, 1, { kind: 'fixed' })]), { target: 'b' }), [5, 0], [9, 2]);
    const level = levelFromDoc(authored);
    expect(attempt(level, { bodies: [], joints: [] }, createPlanckWorld, 10).solved).toBe(false);
    const pusher: BodyDef = box('s1', -7.2, 3.6, 0.2, 0.6, { props: { role: 'launcher', dir: 0 }, kind: 'dynamic' });
    const fixedPusher = levelFromDoc(writeSetup(authored, { special: true }));
    const won = attempt(fixedPusher, { bodies: [{ ...pusher, pose: { x: -6.45, y: 3.4, angle: 0 } }], joints: [] }, createPlanckWorld, 20);
    expect(won.chain).toContain('launch');
    expect(won.solved).toBe(true);
    const spikes = box('spikes', 2, 0.1, 1.5, 0.1, { kind: 'fixed', props: { role: 'hazard' } });
    const deadly = levelFromDoc({ ...authored, bodies: [...authored.bodies, spikes] });
    const lost = attempt(deadly, { bodies: [{ ...pusher, pose: { x: -6.45, y: 3.4, angle: 0 } }], joints: [] }, createPlanckWorld, 20);
    expect(lost.failed).toBe('hurt');
    expect(lost.solved).toBe(false);
  });

  it('a level is one file: goals and settings survive saving and opening', () => {
    const authored = setChain(addStar(writeSetup(page(), { target: 'b', title: 'Keeper', difficulty: 'Hard' }), [0, 3]), 2);
    const back = parseScene(serializeScene(authored));
    expect(readSetup(back)).toEqual(readSetup(authored));
    expect(back.goals).toEqual(authored.goals);
  });
});

describe('machine library', () => {
  const car = BLUEPRINTS.find((b) => b.id === 'car')!.build();
  const placed = insertBuild(doc([ground, box('rock', 9, 0.5, 0.5, 0.5, { locked: true })]), car, 4, 2)!;

  it('saving one piece of a machine saves all of it, with its parts, sitting at the origin', () => {
    const m = machineFrom(placed.doc, [placed.ids[1]!])!;
    expect(m.bodies).toHaveLength(car.bodies.length);
    expect(m.joints).toHaveLength(car.joints.length);
    const xs = m.bodies.map((b) => b.pose.x);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.max(...xs)).toBeGreaterThan(0);
    for (const j of m.joints) expect(Math.abs(j.anchor[0])).toBeLessThan(2);
    // Adding it back gives a working copy.
    const again = insertBuild(placed.doc, m, -6, 0)!;
    expect(() => validateScene(again.doc)).not.toThrow();
    expect(again.ids).toHaveLength(car.bodies.length);
  });
  it('scenery and nothing at all cannot be saved', () => {
    expect(machineFrom(placed.doc, ['rock'])).toBeNull();
    expect(machineFrom(placed.doc, [])).toBeNull();
  });
  it('machines are kept in the browser, unreadable ones are skipped, and new names do not clash', () => {
    const storage = memory();
    expect(loadMachines(storage)).toEqual([]);
    const m = machineFrom(placed.doc, placed.ids)!;
    const all = [{ name: 'Machine 1', build: m }, { name: 'Racer', build: m }];
    expect(saveMachines(storage, all)).toBe(true);
    expect(loadMachines(storage)).toEqual(all);
    expect(freshName(all)).toBe('Machine 3');
    expect(freshName([{ name: 'Machine 2', build: m }])).toBe('Machine 3');
    storage.set('machines', JSON.stringify([...all, { name: 'Broken', build: { bodies: [{ id: 'x' }], joints: [] } }, { name: 'Empty', build: { bodies: [], joints: [] } }]));
    expect(loadMachines(storage).map((x) => x.name)).toEqual(['Machine 1', 'Racer']);
    storage.set('machines', 'not json');
    expect(loadMachines(storage)).toEqual([]);
  });
  it('every ready-made machine is a valid scene, and the new ones use the special parts', () => {
    for (const bp of BLUEPRINTS) expect(() => validateScene(doc(bp.build().bodies, bp.build().joints)), bp.id).not.toThrow();
    const roles = BLUEPRINTS.flatMap((b) => b.build().bodies.map((x) => x.props?.role)).filter(Boolean);
    expect(new Set(roles)).toEqual(new Set(['trapdoor', 'switch', 'launcher', 'conveyor']));
  });
});
