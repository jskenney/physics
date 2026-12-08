import { DRAW_TOOLS, type ToolId } from '../core/settings';
import type { BodyDef, Role, SceneDoc } from '../scene/schema';
import { ball, BALL, box, cargo, disc, fixed, glue, land, onSlope, pieces, pin, plank, pulley, rope, scene, solid, special, star, zone, type LevelDef } from './kit';

const rules = (parts: ToolId[], materials: string[], more: { roles?: Role[]; fixed?: boolean } = {}) => ({ tools: [...DRAW_TOOLS, ...parts], materials, ...more });
const gravity = (doc: SceneDoc, g: number): SceneDoc => ({ ...doc, world: { ...doc.world, gravity: [0, g === 0 ? 0 : -g] } });
const SCENERY = '#c9803d';

/** A planet: a rock that pulls everything towards it. */
const world = (id: string, x: number, y: number, r: number): BodyDef => ({ id, kind: 'fixed', material: 'stone', color: '#4a8fc7', locked: true, shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 }, props: { role: 'planet' } });
/** Tuned by trying: see the tests, which check that each really works and that near misses do not. */
export const FAN_AT = 3.2;
export const STAR: [number, number] = [9, -2.4];
export const BIG = { c: [-1.4, -3] as [number, number], r: 2.5 };
export const SMALL = { c: [-4, 0] as [number, number], r: 1.5 };

/** A lump of rock hanging in space. */
const rock = (id: string, x: number, y: number, r: number): BodyDef => ({ id, kind: 'fixed', material: 'stone', locked: true, shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 } });
const basket = (id: string, x: number, y: number): BodyDef => ({
  id,
  kind: 'dynamic',
  material: 'wood',
  color: SCENERY,
  locked: true,
  shapes: [
    { type: 'box', hw: 0.6, hh: 0.08 },
    { type: 'box', hw: 0.08, hh: 0.4, c: [-0.52, 0.4] },
    { type: 'box', hw: 0.08, hh: 0.4, c: [0.52, 0.4] },
  ],
  pose: { x, y, angle: 0 },
});

/** The ski-jump at the foot of the Moon's hill: a quarter-pipe that turns the ball from running downhill to flying up and out. */
const LIP: [number, number][] = Array.from({ length: 13 }, (_p, k) => {
  const a = ((-150 + (90 * k) / 12) * Math.PI) / 180;
  return [-5.5 + 3.2 * Math.cos(a), 4 + 3.2 * Math.sin(a)] as [number, number];
});

/**
 * World 7: Cosmic Sketchbook. The Moon, a giant planet, and empty space where nothing falls at all.
 */
export const WORLD7: LevelDef[] = [
  {
    id: 'w7-01',
    world: 7,
    number: 40,
    title: 'Moon Hop',
    goal: 'This is the Moon, where a jump goes a very long way: right over the star. Bring the ball down onto it.',
    scene: () =>
      gravity(
        scene(
          [land('west', [[-14, -6], [LIP[LIP.length - 1]![0], -6], ...[...LIP].reverse(), [-14, 12.3]]), land('floor', [[-3.9, -6], [1, -6], [1, -5], [-3.9, -5]]), land('east', [[1, -6], [14, -6], [14, 0], [1, 0]]), onSlope(-13.4, -14, LIP[0]![0], 12.3, LIP[0]![1])],
          [star('star', 2, 0.4)],
        ),
        1.6,
      ),
    rules: rules([], ['wood', 'stone', 'foam']),
    hint: 'The ball sails over the star, lands well past it and rolls away. Something standing in its way would stop it: in the air, or after it lands.',
    solutions: [
      { name: 'a tall post to catch it in the air', build: pieces(() => [box([2.75, 0.02], [3.25, 2.6], 'stone')]) },
      { name: 'a slope past where it lands, to roll it back', build: pieces(() => [solid([[5.2, 0.02], [9.2, 0.02], [9.2, 3.6]], 'stone')]) },
    ],
  },
  {
    id: 'w7-02',
    world: 7,
    number: 41,
    title: 'Drifting',
    goal: 'Out here nothing falls, and nothing moves until it is pushed. Send the ball to the star.',
    scene: () => gravity(scene([rock('rock-a', -2, 6, 1.4), rock('rock-b', 3, -2.5, 1.8), rock('rock-c', -9, -3, 1), ball(-6, 2)], [star('star', 7, 2)]), 0),
    rules: rules(['weld'], ['wood', 'foam'], { roles: ['thruster', 'fan'] }),
    hint: 'Once it is moving it will not stop. A thruster glued to the ball will push it; so will a fan floating behind it.',
    solutions: [
      {
        name: 'a thruster glued behind the ball',
        build: pieces(() => {
          const engine = special(box([-6.9, 1.75], [-6.28, 2.25], 'wood'), 'thruster', { dir: 0 });
          glue(engine, BALL, [-6.28, 2]);
          return [engine];
        }),
      },
      { name: 'a fan floating behind it', build: pieces(() => [special(box([-8.6, 1.5], [-7.8, 2.5], 'wood'), 'fan', { dir: 0 })]) },
    ],
  },
  {
    id: 'w7-03',
    world: 7,
    number: 42,
    title: 'Round the Rock',
    goal: 'The star is on the far side of the rock, and a push only goes in a straight line. Bring the ball round to it.',
    scene: () => gravity(scene([rock('rock', 0, 0, 2.6), ball(-6, 0)], [star('star', 4.24, 4.24)]), 0),
    rules: rules(['weld', 'rope', 'pin'], ['wood', 'foam'], { roles: ['thruster'] }),
    hint: 'Something tied to the rock can only go round it. A rope would do it; so would a long arm pinned at the middle of the rock.',
    solutions: [
      {
        name: 'a thruster, and a rope to the rock',
        build: pieces(() => {
          const engine = special(box([-6.25, -0.9], [-5.75, -0.28], 'foam'), 'thruster', { dir: 1 });
          glue(engine, BALL, [-6, -0.28]);
          rope(BALL, [-6, 0], 'rock', [0, 0]);
          return [engine];
        }),
      },
      {
        name: 'a long arm pinned to the rock',
        build: pieces(() => {
          const arm = plank([0, 0], [-5.7, 0], 'wood', 0.16);
          const engine = special(box([-5.2, -0.7], [-4.6, -0.1], 'foam'), 'thruster', { dir: 1 });
          pin(arm, 'rock', [0, 0]);
          glue(arm, BALL, [-5.75, 0]);
          glue(engine, arm, [-4.9, -0.08]);
          return [arm, engine];
        }),
      },
    ],
  },
  {
    id: 'w7-04',
    world: 7,
    number: 43,
    title: 'Heavy Lifting',
    goal: 'On this giant planet everything weighs more than twice as much. Lift the basket up its track to the star.',
    scene: () =>
      gravity(
        scene(
          [land('ground', [[-14, -2], [14, -2], [14, 0], [-14, 0]]), basket('basket', 0, 0.12), ball(0, 0.52)],
          [star('star', 0, 5.6)],
          [{ id: 'track', type: 'slider', a: 'basket', b: null, anchor: [0, 0.12], anchorB: [0, 5.1], locked: true }],
        ),
        24,
      ),
    rules: rules(['weld', 'pulley'], ['wood', 'foam', 'steel'], { roles: ['thruster'] }),
    hint: 'Heavy things pull harder here, which is just what a pulley wants. A thruster must be lighter than its own push: a wooden one is not, on this planet.',
    solutions: [
      {
        name: 'a pulley and a steel weight',
        build: pieces(() => {
          const weight = box([3.2, 5.6], [3.9, 6.3], 'steel');
          pulley('basket', [0, 0.2], [1.8, 9], weight, [3.55, 6.2]);
          return [weight];
        }),
      },
      {
        name: 'a big foam thruster on top',
        build: pieces(() => {
          const engine = special(box([-0.75, 0.94], [0.75, 1.9], 'foam'), 'thruster', { dir: 1 });
          glue(engine, 'basket', [-0.52, 0.92]);
          return [engine];
        }),
      },
    ],
  },
  {
    id: 'w7-05',
    world: 7,
    number: 44,
    title: 'Docking',
    goal: 'Park the crate in the dock, and have it stay there for a second.',
    scene: () =>
      gravity(
        scene(
          [
            rock('rock-a', -5, 5, 1.2),
            rock('rock-b', 1, -5, 1.6),
            land('dock', [[5, -1.6], [8.6, -1.6], [8.6, 1.6], [5, 1.6], [5, 1.2], [8.2, 1.2], [8.2, -1.2], [5, -1.2]], 'stone'),
            cargo('crate', -2, 0, 0.4, 0.4),
          ],
          [zone('berth', 'crate', 5.2, -1.2, 8.2, 1.2, { seconds: 1, maxSpeed: 0.3 })],
        ),
        0,
      ),
    rules: rules(['weld'], ['wood', 'foam'], { roles: ['thruster', 'fan'] }),
    hint: 'A hard push and the crate bounces straight back out. Push it gently from far away, or keep pushing so it cannot leave.',
    solutions: [
      { name: 'a fan a long way behind, for a gentle push', build: pieces(() => [special(box([-7.3, -0.6], [-6.6, 0.6], 'wood'), 'fan', { dir: 0 })]) },
      {
        name: 'a small thruster that keeps pushing',
        build: pieces(() => {
          const engine = special(box([-2.8, -0.2], [-2.4, 0.2], 'wood'), 'thruster', { dir: 0 });
          glue(engine, 'crate', [-2.4, 0]);
          return [engine];
        }),
      },
    ],
  },
  {
    id: 'w7-06',
    world: 7,
    number: 45,
    title: 'Into Orbit',
    goal: 'The planet pulls everything in. Send the ball round to the far side of it without landing.',
    scene: () => gravity(scene([world('planet', 0, 0, 2), ball(0, 4.4)], [zone('far-side', BALL, -2.6, -7, 2.6, -2.7)]), 0),
    rules: rules([], ['wood', 'foam'], { roles: ['launcher', 'fan'] }),
    hint: 'It must be moving sideways, and not too fast, or it will fly off. A launcher touching the ball can be set to Gentle. A fan beside it gives a softer push still.',
    solutions: [
      { name: 'a gentle launcher beside the ball', build: pieces(() => [special(box([0.28, 4.25], [0.58, 4.55], 'foam'), 'launcher', { dir: 2, kick: 3 })]) },
      { name: 'a fan beside the ball', build: pieces(() => [special(box([FAN_AT, 3.9], [FAN_AT + 0.6, 4.9], 'wood'), 'fan', { dir: 2 })]) },
    ],
  },
  {
    id: 'w7-07',
    world: 7,
    number: 46,
    title: 'Slingshot',
    goal: 'The launcher throws the ball in a straight line, and the star is not on it. Draw a planet to bend its path.',
    scene: () =>
      gravity(
        scene(
          [ball(-12, 3), { id: 'thrower', kind: 'fixed', material: 'steel', locked: true, shapes: [{ type: 'box', hw: 0.15, hh: 0.4 }], pose: { x: -12.43, y: 3, angle: 0 }, props: { role: 'launcher', dir: 0, kick: 6 } }, rock('rock-a', -6, 9, 1), rock('rock-b', 13, -9, 1.3)],
          [star('star', STAR[0], STAR[1])],
          [],
          { minX: -20, minY: -16, maxX: 20, maxY: 16 },
        ),
        0,
      ),
    rules: rules([], ['stone', 'ice'], { roles: ['planet'], fixed: true }),
    hint: 'A fixed drawing can be a planet: look under Special. The ball curves towards it as it passes. A big one far off and a small one close by bend the path in different ways. Turn on Trail under Measure to see the path.',
    solutions: [
      { name: 'a big planet well below the path', build: pieces(() => [special(fixed(disc(BIG.c, BIG.r, 'stone')), 'planet')]) },
      { name: 'a smaller planet close under the path', build: pieces(() => [special(fixed(disc(SMALL.c, SMALL.r, 'ice')), 'planet')]) },
    ],
  },
];
