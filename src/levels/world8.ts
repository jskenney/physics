import { DRAW_TOOLS, type ToolId } from '../core/settings';
import type { BodyDef, JointDef, Role } from '../scene/schema';
import { ball, box, cargo, fixed, land, pieces, rule, scene, slab, special, star, zone, type LevelDef } from './kit';

const rules = (parts: ToolId[], materials: string[], more: { roles?: Role[]; fixed?: boolean; auto?: boolean } = {}) => ({ tools: [...DRAW_TOOLS, ...parts], materials, ...more });
const SCENERY = '#c9803d';
const GOLD = '#e3c43d';

const part = (id: string, shape: BodyDef['shapes'][number], x: number, y: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'wood', color: SCENERY, locked: true, shapes: [shape], pose: { x, y, angle: 0 }, ...rest });
const clock = (id: string, x: number, y: number, signal: number, seconds: number): BodyDef => ({ id, kind: 'decor', material: 'wood', locked: true, shapes: [{ type: 'box', hw: 0.3, hh: 0.3 }], pose: { x, y, angle: 0 }, props: { role: 'timer', signal, seconds } });
const hatch = (id: string, x: number, y: number, hw: number, signal: number): BodyDef => part(id, { type: 'box', hw, hh: 0.1 }, x, y, { props: { role: 'trapdoor', signal } });
const belt = (id: string, x0: number, x1: number, top: number, dir: 0 | 2): BodyDef => ({ id, kind: 'fixed', material: 'rubber', locked: true, shapes: [{ type: 'box', hw: (x1 - x0) / 2, hh: 0.14 }], pose: { x: (x0 + x1) / 2, y: top - 0.14, angle: 0 }, props: { role: 'conveyor', dir } });
const eye = (id: string, x0: number, y0: number, x1: number, y1: number, signal: number): BodyDef => ({ id, kind: 'decor', material: 'glass', locked: true, shapes: [{ type: 'box', hw: (x1 - x0) / 2, hh: (y1 - y0) / 2 }], pose: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, angle: 0 }, props: { role: 'sensor', signal } });
const button = (id: string, x: number, signal: number): BodyDef => ({ id, kind: 'fixed', material: 'steel', locked: true, shapes: [{ type: 'box', hw: 0.6, hh: 0.1 }], pose: { x, y: 0.1, angle: 0 }, props: { role: 'switch', signal } });
/** A track for a part of the machine, driven while its signal is on. */
const driven = (id: string, a: string, from: [number, number], to: [number, number], speed: number, signal: number): JointDef => ({ id, type: 'slider', a, b: null, anchor: from, anchorB: to, locked: true, params: { motor: true, motorSpeed: speed, waitFor: signal } });

/**
 * World 8: Grand Inventor's Laboratory. The machines are built; what they lack is someone to say when.
 */
export const WORLD8: LevelDef[] = [
  {
    id: 'w8-01',
    world: 8,
    number: 47,
    title: 'Missing Link',
    goal: 'The weight presses switch A, but the hatch opens on B. Join them up so the ball drops onto the star.',
    scene: () =>
      scene(
        [
          slab('floor', -14, 14, 0),
          land('slope', [[-13, 0], [-8, 0], [-13, 2.5]]),
          part('weight', { type: 'circle', r: 0.35 }, -11.8, 2.3, { material: 'steel', color: '#7d8894' }),
          button('switch', -3.5, 0),
          land('shelf-left', [[3, 4.4], [4.9, 4.4], [4.9, 4.6], [3, 4.6]]),
          land('shelf-right', [[7.1, 4.4], [9, 4.4], [9, 4.6], [7.1, 4.6]]),
          hatch('hatch', 6, 4.5, 1.05, 1),
          ball(6, 4.92),
        ],
        [star('star', 6, 1.6)],
      ),
    rules: rules([], ['wood', 'stone'], { roles: ['switch'], auto: true }),
    hint: 'Open Rules in the panel on the right and add one: When A is on, then turn on B. Or give the weight a switch of your own to hit, set to B.',
    solutions: [
      {
        name: 'a rule: when A is on, turn on B',
        build: pieces(() => {
          rule({ on: 0 }, 'on', 1);
          return [];
        }),
      },
      { name: 'a switch of your own for B, in the path of the weight', build: pieces(() => [special(box([-6.6, 0.02], [-6, 0.7], 'wood'), 'switch', { signal: 1 })]) },
    ],
  },
  {
    id: 'w8-02',
    world: 8,
    number: 48,
    title: 'Wait For It',
    goal: 'The lift goes up when B comes on. Send it up once the crate is aboard, not before.',
    scene: () =>
      scene(
        [
          slab('floor', -14, 14, 0),
          land('dock', [[2, 0], [14, 0], [14, 3], [2, 3]]),
          belt('belt', -11, -1.3, 0.6, 0),
          clock('clock', -9, 4, 0, 0),
          part('lift', { type: 'box', hw: 1.5, hh: 0.12 }, 0.35, 0.34, { material: 'ice', color: '#9ccfe3', pose: { x: 0.35, y: 0.34, angle: -0.07 } }),
          cargo('crate', -8, 1.05, 0.4, 0.4),
        ],
        [zone('dock-top', 'crate', 2.1, 3, 8, 5, { seconds: 1, maxSpeed: 0.3 })],
        [driven('track', 'lift', [0.35, 0.34], [0.35, 3.45], 1, 1)],
      ),
    rules: rules([], ['wood', 'glass'], { roles: ['sensor'], fixed: true, auto: true }),
    hint: 'The clock turns A on at the start, and the crate takes about three seconds to arrive. A rule can wait. Or a sensor of your own above the lift can turn B on when the crate gets there.',
    solutions: [
      {
        name: 'a rule that waits three seconds',
        build: pieces(() => {
          rule({ on: 0 }, 'on', 1, 3);
          return [];
        }),
      },
      { name: 'a sensor over the lift, set to B', build: pieces(() => [special({ ...fixed(box([0.7, 0.75], [1.9, 1.7], 'glass')), kind: 'decor' }, 'sensor', { signal: 1 })]) },
    ],
  },
  {
    id: 'w8-03',
    world: 8,
    number: 49,
    title: 'Third Time Lucky',
    goal: 'Only the gold crate belongs in the bin. The bridge lifts out of the way when B comes on: let two crates cross first.',
    scene: () =>
      scene(
        [
          slab('floor', -20, 14, 0),
          belt('belt-in', -20, -1, 3, 0),
          belt('belt-out', 1, 6, 2.92, 0),
          // Each surface is a little lower than the one before, so a crate never catches on a join.
          part('bridge', { type: 'box', hw: 0.94, hh: 0.12 }, 0, 2.84, { material: 'ice', color: '#9ccfe3' }),
          eye('eye', 2.6, 2.98, 3.4, 4.3, 0),
          clock('clock', -12, 6, 2, 0),
          // A funnel under the gap, and a bin just big enough for one crate.
          land('bin-left', [[-2.4, 0], [-0.62, 0], [-0.62, 0.9], [-2.4, 2.3]]),
          land('bin-right', [[0.62, 0], [2.4, 0], [2.4, 2.3], [0.62, 0.9]]),
          cargo('junk1', -4, 3.45, 0.4, 0.4),
          cargo('junk2', -9, 3.45, 0.4, 0.4),
          { ...cargo('crate', -19, 3.45, 0.4, 0.4), color: GOLD },
        ],
        [zone('bin', 'crate', -0.62, 0, 0.62, 0.9, { seconds: 1, maxSpeed: 0.3 })],
        [driven('lifter', 'bridge', [0, 2.84], [0, 5.4], 4, 1)],
        { minX: -22, minY: -6, maxX: 16, maxY: 14 },
      ),
    rules: rules([], ['wood'], { auto: true }),
    hint: 'The glass sensor past the bridge is A: every crate that crosses sets it off once more. A rule can wait for A to have been set off two times. (The clock is C, if you would rather count seconds.)',
    solutions: [
      {
        name: 'a rule that counts two crates past the sensor',
        build: pieces(() => {
          rule({ count: 0, times: 2 }, 'on', 1);
          return [];
        }),
      },
      {
        name: 'a rule that waits five seconds from the start',
        build: pieces(() => {
          rule({ on: 2 }, 'on', 1, 5);
          return [];
        }),
      },
    ],
  },
  {
    id: 'w8-04',
    world: 8,
    number: 50,
    title: 'Safe Passage',
    goal: 'The lift rises on C. The red beam sweeps while D is on. Raise the crate without touching the beam.',
    scene: () => ({
      ...scene(
        [
          slab('floor', -14, 14, 0),
          belt('belt', -11, -1.8, 0.6, 0),
          part('lift', { type: 'box', hw: 1.7, hh: 0.12 }, 0, 0.48),
          eye('eye', -1.6, 0.66, 0.6, 1.5, 0),
          part('beam', { type: 'box', hw: 1.3, hh: 0.14 }, -3.3, 2.1, { material: 'steel', color: '#d2553f', props: { role: 'hazard' } }),
          cargo('crate', -8.7, 1.05, 0.4, 0.4),
        ],
        [zone('up', 'crate', -2, 3.4, 2, 5.6, { seconds: 1, maxSpeed: 0.3 })],
        [driven('track', 'lift', [0, 0.48], [0, 3.6], 1, 2), { id: 'sweep', type: 'slider', a: 'beam', b: null, anchor: [-3.3, 2.1], anchorB: [-1.3, 2.1], locked: true, params: { motor: true, motorSpeed: 2, piston: true, waitFor: 3 } }],
      ),
      // The level's own rules: D is off for two seconds, then on for two, over and over. The beam sweeps in and out while it is on.
      automation: [
        { id: 'k1', when: { off: 3 }, wait: 2, then: 'on', signal: 3, locked: true },
        { id: 'k2', when: { on: 3 }, wait: 2, then: 'off', signal: 3, locked: true },
      ],
    }),
    rules: rules([], ['wood'], { auto: true }),
    hint: 'The sensor on the lift is A. Going up the moment the crate arrives runs into the beam, and D is off at the very start, before the crate is there. A rule can ask for both: When A is on and D is off.',
    solutions: [
      {
        name: 'a rule that asks for A on and D off',
        build: pieces(() => {
          rule({ on: 0 }, 'on', 2, 0, { join: 'and', also: { off: 3 } });
          return [];
        }),
      },
      {
        name: 'a rule that waits two seconds after the crate arrives',
        build: pieces(() => {
          rule({ on: 0 }, 'on', 2, 2);
          return [];
        }),
      },
    ],
  },
  {
    id: 'w8-05',
    world: 8,
    number: 51,
    title: 'The Grand Machine',
    goal: 'The hatch opens on B, the lift rises on C and the gate lifts on D. Set them all off, in an order that works.',
    scene: () =>
      scene(
        [
          slab('floor', -14, 14, 0),
          land('ramp', [[-10, 0], [-1.2, 0], [-1.2, 0.62], [-10, 2.4]]),
          land('dock', [[2, 0], [14, 0], [14, 2.6], [2, 3.6]]),
          land('shelf-left', [[-8, 5], [-6.1, 5], [-6.1, 5.2], [-8, 5.2]]),
          land('shelf-right', [[-3.9, 5], [-2.9, 5], [-2.9, 5.2], [-3.9, 5.2]]),
          hatch('hatch', -5, 5.1, 1.05, 1),
          ball(-5, 5.52),
          clock('clock', -11, 7, 0, 0),
          // The lift leans a little towards the dock, so the ball rolls off at the top.
          part('lift', { type: 'box', hw: 1.5, hh: 0.12 }, 0.35, 0.34, { material: 'ice', color: '#9ccfe3', pose: { x: 0.35, y: 0.34, angle: -0.07 } }),
          part('gate', { type: 'box', hw: 0.12, hh: 0.7 }, 5, 4.1, { material: 'steel', color: '#7d8894' }),
        ],
        [star('star', 9, 3.4)],
        [driven('track', 'lift', [0.35, 0.34], [0.35, 4.05], 2, 2), driven('gate-track', 'gate', [5, 4.1], [5, 6.2], 2, 3)],
      ),
    rules: rules([], ['wood'], { auto: true }),
    hint: 'The clock turns A on at the start. Write one rule for each step: open the hatch, raise the lift once the ball has had time to roll onto it, and lift the gate.',
    solutions: [
      {
        name: 'three rules, each setting off the next',
        build: pieces(() => {
          rule({ on: 0 }, 'on', 1);
          rule({ on: 1 }, 'on', 2, 3);
          rule({ on: 2 }, 'on', 3);
          return [];
        }),
      },
      {
        name: 'three rules timed from the start',
        build: pieces(() => {
          rule({ on: 0 }, 'on', 1);
          rule({ on: 0 }, 'on', 2, 3);
          rule({ on: 0 }, 'on', 3, 5);
          return [];
        }),
      },
    ],
  },
];
