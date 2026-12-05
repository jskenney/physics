import { DRAW_TOOLS, PART_TOOLS } from '../core/settings';
import { allMaterials } from '../materials/registry';
import { ball, box, cargo, disc, glue, land, motor, pieces, plank, rope, scene, slab, star, wheel, zone, type LevelDef } from './kit';

const rules = () => ({ tools: [...DRAW_TOOLS, ...PART_TOOLS], materials: allMaterials().map((m) => m.id) });

/**
 * Inventor Workshop challenges: short build prompts with every tool, every
 * material and the ready-made machines on offer. Each has one recorded build
 * that works, used by the tests and by the hints; there are many others.
 */
export const PROMPTS: LevelDef[] = [
  {
    id: 'inv-01',
    world: 0,
    number: 1,
    title: 'Hill Climb',
    goal: 'Build a car that pushes the ball up the hill to the star.',
    scene: () => scene([slab('ground', -14, 14, 0), land('hill', [[0, 0], [14, 0], [14, 2.5], [8, 2.5]]), ball(-5, 0.31)], [star('star', 11, 3)]),
    rules: rules(),
    hint: 'A motor on each wheel drives a car by itself. Something flat on the front keeps the ball from slipping underneath.',
    solutions: [
      {
        name: 'a motor car with a bumper',
        build: pieces(() => {
          const body = box([-9.4, 0.5], [-6.8, 1.0]);
          const bumper = plank([-6.7, 0.25], [-6.7, 1.0], 'wood', 0.16);
          glue(bumper, body, [-6.75, 0.8]);
          return [body, bumper, wheel([-8.95, 0.45], 0.45, body, 'rubber', -5), wheel([-7.45, 0.45], 0.45, body, 'rubber', -5)];
        }),
      },
    ],
  },
  {
    id: 'inv-02',
    world: 0,
    number: 2,
    title: 'Clear the Table',
    goal: 'Knock the ball off the table and into the yard on the right.',
    scene: () => scene([slab('ground', -14, 14, 0), land('table', [[-1, 0], [1, 0], [1, 2], [-1, 2]]), ball(0, 2.31)], [zone('yard', 'ball', 1.8, 0, 13.5, 1.4)]),
    rules: rules(),
    hint: 'Nothing can drive up onto the table. A motor can be pinned to the empty page, and a plank on it sweeps round like a bat.',
    solutions: [
      {
        name: 'a spinning bat',
        build: pieces(() => {
          const bat = plank([-0.9, 3.9], [-0.9, 2.35], 'wood', 0.2);
          motor(bat, null, [-0.9, 3.8], 5);
          return [bat];
        }),
      },
    ],
  },
  {
    id: 'inv-03',
    world: 0,
    number: 3,
    title: 'Ring the Bell',
    goal: 'Swing the bell far enough to reach the marked space.',
    scene: () =>
      scene(
        [slab('ground', -14, 14, 0), cargo('bell', 4, 3.4, 0.4, 0.4, 0, 'stone')],
        [zone('ring', 'bell', 6.2, 3.2, 8.5, 6.5)],
        [{ id: 'bell-rope', type: 'rope', a: 'bell', b: null, anchor: [4, 3.7], anchorB: [4, 6.5], locked: true }],
      ),
    rules: rules(),
    hint: 'The bell is heavy and hangs still. A weight on a rope of its own, let go from high up, hits hard at the bottom of its swing.',
    solutions: [
      {
        name: 'a stone pendulum',
        build: pieces(() => {
          const weight = disc([-2.6, 5.2], 0.7, 'stone');
          rope(weight, [-2.6, 5.2], null, [1.6, 7.2]);
          return [weight];
        }),
      },
    ],
  },
];
