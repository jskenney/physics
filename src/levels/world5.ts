import { DRAW_TOOLS, type ToolId } from '../core/settings';
import type { BodyDef, Role } from '../scene/schema';
import { ball, BALL, box, cargo, glue, land, onSlope, pieces, plank, pulley, scene, special, star, zone, type LevelDef } from './kit';

const rules = (parts: ToolId[], materials: string[], more: { roles?: Role[]; fixed?: boolean } = {}) => ({ tools: [...DRAW_TOOLS, ...parts], materials, ...more });

/** A pool: the water fills this box. */
const water = (id: string, x0: number, x1: number, bottom: number, top: number): BodyDef => ({ id, kind: 'fixed', material: 'ice', locked: true, shapes: [{ type: 'box', hw: (x1 - x0) / 2, hh: (top - bottom) / 2 }], pose: { x: (x0 + x1) / 2, y: (bottom + top) / 2, angle: 0 }, props: { role: 'water' } });

/**
 * World 5: Splashwater Islands. What floats, what sinks, and how to cross water.
 */
export const WORLD5: LevelDef[] = [
  {
    id: 'w5-01',
    world: 5,
    number: 30,
    title: 'Log Bridge',
    goal: 'Get the ball across the pond to the star.',
    scene: () =>
      scene(
        [
          land('west', [[-14, -3], [-3, -3], [-3, 0], [-6, 0], [-14, 4]]),
          land('bed', [[-3, -3], [3, -3], [3, -2.6], [-3, -2.6]]),
          land('east', [[3, -3], [14, -3], [14, 0], [3, 0]]),
          water('pond', -3, 3, -2.6, -0.14),
          onSlope(-12, -14, -6, 4, 0),
        ],
        [star('star', 5, 0.4)],
      ),
    rules: rules([], ['wood', 'foam', 'stone']),
    hint: 'Wood floats. A log lying in the pond is a bridge that needs nothing to hold it up.',
    solutions: [
      { name: 'a floating log', build: pieces(() => [box([-2.9, -0.32], [2.9, 0], 'wood')]) },
      { name: 'a beam resting on both banks', build: pieces(() => [plank([-3.6, 0.06], [3.6, 0.06], 'wood', 0.1)]) },
    ],
  },
  {
    id: 'w5-02',
    world: 5,
    number: 31,
    title: 'Overloaded',
    goal: 'The raft is too small for the stone crate. Keep the crate above the water for three seconds.',
    scene: () =>
      scene(
        [
          land('west', [[-14, -4], [-3, -4], [-3, 0], [-14, 0]]),
          land('bed', [[-3, -4], [3, -4], [3, -3.6], [-3, -3.6]]),
          land('east', [[3, -4], [14, -4], [14, 0], [3, 0]]),
          water('pool', -3, 3, -3.6, -0.2),
          cargo('raft', 0, -0.26, 0.8, 0.15),
          cargo('crate', 0, 0.25, 0.35, 0.35, 0, 'stone'),
        ],
        [zone('afloat', 'crate', -3, -0.15, 3, 2.5, { seconds: 3, maxSpeed: 0.6 })],
      ),
    rules: rules(['weld'], ['wood', 'foam']),
    hint: 'The more water a raft pushes aside, the more it can carry. Make this one bigger: glue on something very light, or float something wide underneath it.',
    solutions: [
      {
        name: 'a wide foam float glued underneath',
        build: pieces(() => {
          const float = box([-1.7, -0.95], [1.7, -0.45], 'foam');
          glue(float, 'raft', [0, -0.43]);
          return [float];
        }),
      },
      { name: 'a big wooden pontoon under the raft', build: pieces(() => [box([-2.3, -1.5], [2.3, -0.45], 'wood')]) },
    ],
  },
  {
    id: 'w5-03',
    world: 5,
    number: 32,
    title: 'Sunken Star',
    goal: 'The star is at the bottom of the well, and the ball floats. Get it down there.',
    scene: () =>
      scene(
        [
          land('west', [[-14, -5], [-1, -5], [-1, 0], [-14, 0]]),
          land('bed', [[-1, -5], [1, -5], [1, -4.6], [-1, -4.6]]),
          land('east', [[1, -5], [14, -5], [14, 0], [1, 0]]),
          water('well', -1, 1, -4.6, -0.3),
          ball(0, -0.34),
        ],
        [star('star', 0, -3.9)],
      ),
    rules: rules(['weld'], ['wood', 'stone', 'steel']),
    hint: 'The ball floats because it is lighter than water. It would not if something heavy were stuck to it, or sitting on it.',
    solutions: [
      {
        name: 'a stone glued to the ball',
        build: pieces(() => {
          const weight = box([-0.3, -0.1], [0.3, 0.5], 'stone');
          glue(weight, BALL, [0, -0.1]);
          return [weight];
        }),
      },
      { name: 'a steel slab that pushes it down', build: pieces(() => [box([-0.8, 0.6], [0.8, 1], 'steel')]) },
    ],
  },
  {
    id: 'w5-04',
    world: 5,
    number: 33,
    title: 'Speedboat',
    goal: 'Take the ball across the lake in its boat.',
    scene: () =>
      scene(
        [
          land('west', [[-14, -3], [-4, -3], [-4, 0], [-14, 0]]),
          land('bed', [[-4, -3], [4, -3], [4, -2.6], [-4, -2.6]]),
          land('east', [[4, -3], [14, -3], [14, 0], [4, 0]]),
          water('lake', -4, 4, -2.6, -0.2),
          {
            id: 'boat',
            kind: 'dynamic',
            material: 'wood',
            color: '#c9803d',
            locked: true,
            shapes: [
              { type: 'box', hw: 1.3, hh: 0.14 },
              { type: 'box', hw: 0.12, hh: 0.4, c: [-1.18, 0.4] },
              { type: 'box', hw: 0.12, hh: 0.4, c: [1.18, 0.4] },
            ],
            pose: { x: -2.6, y: -0.25, angle: 0 },
          },
          ball(-2.6, 0.2),
        ],
        [zone('far-side', BALL, 1.2, -0.8, 9, 3)],
      ),
    rules: rules(['weld'], ['wood', 'foam'], { roles: ['thruster', 'fan'] }),
    hint: 'The boat has no engine. A thruster glued to it would push it along; so would a fan standing on the shore behind it.',
    solutions: [
      {
        name: 'a thruster glued to the stern',
        build: pieces(() => {
          const engine = special(box([-4.4, -0.1], [-3.8, 0.3], 'wood'), 'thruster', { dir: 0 });
          glue(engine, 'boat', [-3.8, 0.1]);
          return [engine];
        }),
      },
      { name: 'a fan on the shore', build: pieces(() => [special(box([-5.4, 0.02], [-4.6, 1.3], 'wood'), 'fan', { dir: 0 })]) },
    ],
  },
  {
    id: 'w5-05',
    world: 5,
    number: 34,
    title: 'Under the Lid',
    goal: 'A stone lid holds the ball down in the tank. Lift it and let the ball float up to the star.',
    scene: () =>
      scene(
        [
          land('west', [[-14, -5], [-1.2, -5], [-1.2, 0], [-14, 0]]),
          land('bed', [[-1.2, -5], [1.2, -5], [1.2, -4.6], [-1.2, -4.6]]),
          land('east', [[1.2, -5], [14, -5], [14, 0], [1.2, 0]]),
          water('tank', -1.2, 1.2, -4.6, -0.2),
          ball(0, -4.28),
          cargo('lid', 0, -3.8, 1.05, 0.16, 0, 'stone'),
        ],
        [star('star', 0, -1.7)],
      ),
    rules: rules(['weld', 'pulley'], ['wood', 'foam', 'steel']),
    hint: 'The lid is too heavy to float. Something very light glued to it would float it up; something very heavy on a pulley rope would pull it up.',
    solutions: [
      {
        name: 'a foam float glued to the lid',
        build: pieces(() => {
          const float = box([-0.9, -3.6], [0.9, -1.4], 'foam');
          glue(float, 'lid', [0, -3.62]);
          return [float];
        }),
      },
      {
        name: 'a pulley and a steel weight',
        build: pieces(() => {
          const weight = box([3, 4], [3.8, 4.8], 'steel');
          pulley('lid', [0, -3.66], [1.7, 6.5], weight, [3.4, 4.7]);
          return [weight];
        }),
      },
    ],
  },
];
