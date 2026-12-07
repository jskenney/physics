import { DRAW_TOOLS, PART_TOOLS, ROLE_INFO } from '../core/settings';
import type { BodyDef, JointDef } from '../scene/schema';
import { ball, BALL, box, chainGoal, fixed, land, pieces, plank, scene, slab, special, zone, type LevelDef } from './kit';

const rules = {
  tools: [...DRAW_TOOLS, ...PART_TOOLS],
  materials: ['wood', 'stone', 'rubber', 'ice', 'foam', 'steel', 'cardboard', 'glass'],
  roles: ROLE_INFO.map((r) => r.id).filter((r) => r !== 'hazard'),
  fixed: true,
};
const still = { seconds: 1.5, maxSpeed: 0.4 };
/** Where the ball has to end up: a stretch of ground with a wall behind it. */
const home = (x1: number): BodyDef[] => [slab('ground', -14, 14, 0), land('backstop', [[x1, 0], [x1 + 0.5, 0], [x1 + 0.5, 3], [x1, 3]])];
const homeGoal = (x0: number, x1: number) => zone('home', BALL, x0, 0, x1, 2.5, still);

/** A hinged flap, part of the scenery, that holds the ball until signal A comes on. */
function flap(x0: number, x1: number, y: number): { body: BodyDef; pin: JointDef } {
  const body: BodyDef = { id: 'flap', kind: 'dynamic', material: 'wood', locked: true, shapes: [{ type: 'box', hw: (x1 - x0) / 2, hh: 0.08 }], pose: { x: (x0 + x1) / 2, y, angle: 0 }, props: { role: 'trapdoor', signal: 0 } };
  return { body, pin: { id: 'hinge', type: 'revolute', a: 'flap', b: null, anchor: [x0, y], locked: true } };
}

/**
 * Chain Reaction Workshop: the ball must get home, and on the way a number
 * of different kinds of thing must happen. Everything is on offer, including
 * fixed pieces, so there are any number of answers; one is recorded for each.
 */
export const CHAINS: LevelDef[] = [
  {
    id: 'chain-01',
    world: 0,
    number: 1,
    title: 'Open Sesame',
    goal: 'Get the ball home, with at least two different kinds of thing happening on the way.',
    scene: () => {
      const f = flap(-8, -6, 5);
      return scene([...home(9), slab('shelf', -12, -8, 5.08, 0.5), f.body, ball(-7, 5.39)], [homeGoal(5, 9), chainGoal(2)], [f.pin]);
    },
    rules,
    hint: 'The flap under the ball is a trapdoor waiting for signal A. A timer set to A opens it. Then the ball needs a way down to the right.',
    solutions: [
      {
        name: 'a timer opens the flap and a ramp does the rest',
        build: pieces(() => [special(fixed(box([-11, 0.2], [-10.2, 1])), 'timer', { signal: 0, seconds: 1 }), fixed(plank([-9.5, 3.4], [3.5, 0.5], 'wood', 0.2))]),
      },
    ],
  },
  {
    id: 'chain-02',
    world: 0,
    number: 2,
    title: 'Kick-Off',
    goal: 'Get the ball home, with at least three different kinds of thing happening on the way.',
    scene: () => scene([...home(6), ball(-8, 0.31)], [homeGoal(2, 6), chainGoal(3)]),
    rules,
    hint: 'A launcher behind the ball sets it off. A one-way gate in front of home lets it in and keeps it there. Put one more thing in its path.',
    solutions: [
      {
        name: 'a launcher, a cardboard domino and a one-way gate',
        build: pieces(() => [
          special(fixed(box([-8.6, 0], [-8.28, 0.7])), 'launcher', { dir: 0 }),
          box([-5, 0], [-4.8, 1.2], 'cardboard'),
          special(fixed(box([1.6, 0], [1.8, 1.6])), 'oneway', { dir: 0 }),
        ]),
      },
    ],
  },
  {
    id: 'chain-03',
    world: 0,
    number: 3,
    title: 'The Long Way Round',
    goal: 'Get the ball home, with at least five different kinds of thing happening on the way.',
    scene: () => {
      const f = flap(-10, -8, 6);
      return scene([...home(11), slab('shelf', -13, -10, 6.08, 0.5), f.body, ball(-9, 6.39)], [homeGoal(7, 11), chainGoal(5)], [f.pin]);
    },
    rules,
    hint: 'Timer, trapdoor, then a long ramp. On the way down the ball can pass through a sensor, ride a conveyor and go through a one-way gate.',
    solutions: [
      {
        name: 'timer, trapdoor, sensor, conveyor and gate',
        build: pieces(() => [
          special(fixed(box([-13, 0.2], [-12.2, 1])), 'timer', { signal: 0, seconds: 1 }),
          fixed(plank([-11.5, 4.2], [-3, 0.6], 'wood', 0.2)),
          special({ ...box([-7, 2], [-6, 3.6]), kind: 'decor' }, 'sensor', { signal: 1 }),
          special(fixed(box([-2.5, 0], [1.5, 0.25])), 'conveyor', { dir: 0 }),
          special(fixed(box([6.6, 0], [6.8, 1.6])), 'oneway', { dir: 0 }),
        ]),
      },
    ],
  },
];
