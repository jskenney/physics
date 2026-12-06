import { DRAW_TOOLS, type ToolId } from '../core/settings';
import type { BodyDef, JointDef } from '../scene/schema';
import { box, cargo, disc, glue, land, onSlope, pieces, pin, plank, rope, scene, slab, star, zone, type LevelDef } from './kit';

const rules = (parts: ToolId[], materials: string[] = ['wood', 'stone']) => ({ tools: [...DRAW_TOOLS, ...parts], materials });
const SCENERY = '#c9803d';

/** A little delivery cart that drives itself to the right as soon as time starts. */
export function cart(x: number, y: number): { bodies: BodyDef[]; joints: JointDef[] } {
  const r = 0.34;
  const wheelAt = (id: string, wx: number): BodyDef => ({ id, kind: 'dynamic', material: 'rubber', color: '#5b5550', locked: true, shapes: [{ type: 'circle', r }], pose: { x: wx, y: y + r, angle: 0 } });
  const drive = (id: string, wheel: string, wx: number): JointDef => ({ id, type: 'revolute', a: wheel, b: 'cart', anchor: [wx, y + r], locked: true, params: { motor: true, motorSpeed: -5, maxTorque: 40 } });
  return {
    bodies: [cargo('cart', x, y + r + 0.16, 0.75, 0.22), wheelAt('cart-back', x - 0.5), wheelAt('cart-front', x + 0.5)],
    joints: [drive('cart-drive-back', 'cart-back', x - 0.5), drive('cart-drive-front', 'cart-front', x + 0.5)],
  };
}

/**
 * World 3: Bridgewood Valley. Bridges, ropes that hang and swing, and weights that lift.
 */
export const WORLD3: LevelDef[] = [
  {
    id: 'w3-01',
    world: 3,
    number: 19,
    title: 'Plank Bridge',
    goal: 'Get the delivery cart across the ravine to the far side.',
    scene: () => {
      const c = cart(-8, 3);
      return scene(
        [
          // Each bank keeps a notch from the old bridge: a beam laid in the notches sits level with the road.
          land('west', [[-14, -5], [-1.6, -5], [-1.6, 2.76], [-2.3, 2.76], [-2.3, 3], [-14, 3]]),
          land('east', [[1.6, -5], [14, -5], [14, 3], [2.3, 3], [2.3, 2.76], [1.6, 2.76]]),
          ...c.bodies,
        ],
        [zone('far', 'cart', 6, 3, 10, 5)],
        c.joints,
      );
    },
    rules: rules(['weld']),
    hint: 'The old bridge left a notch in each bank. Something long and strong could lie in them.',
    solutions: [
      { name: 'a beam laid in the notches', build: pieces(() => [plank([-2.1, 2.95], [2.1, 2.95], 'wood', 0.24)]) },
      {
        name: 'a deck glued to the bank',
        build: pieces(() => {
          const deck = box([-2.25, 2.78], [2.25, 3.0], 'stone');
          glue(deck, 'west', [-2.0, 2.88]);
          return [deck];
        }),
      },
    ],
  },
  {
    id: 'w3-02',
    world: 3,
    number: 20,
    title: 'Hang On',
    goal: 'Get the ball across the wide gap to the star.',
    scene: () =>
      scene(
        [land('west', [[-14, -5], [-3, -5], [-3, 4], [-14, 5.8]]), land('east', [[3, -5], [14, -5], [14, 2.2], [3, 2.2]]), onSlope(-7, -14, -3, 5.8, 4)],
        [star('star', 8, 2.7)],
      ),
    rules: rules(['rope', 'pin']),
    hint: 'Nothing reaches up from the bottom of the gap. A rope can hang a bridge from the empty page above.',
    solutions: [
      {
        name: 'a deck hung on two ropes',
        build: pieces(() => {
          const deck = plank([-2.85, 3.6], [2.9, 2.75], 'wood', 0.24);
          rope(deck, [-2.6, 3.56], null, [-2.6, 7.5]);
          rope(deck, [2.6, 2.8], null, [2.6, 7]);
          return [deck];
        }),
      },
      {
        name: 'a plank pinned to the cliff, resting on the far bank',
        build: pieces(() => {
          const deck = plank([-3.15, 3.8], [3.6, 2.45], 'wood', 0.24);
          pin(deck, 'west', [-3.1, 3.79]);
          return [deck];
        }),
      },
    ],
  },
  {
    id: 'w3-03',
    world: 3,
    number: 21,
    title: 'Counterweight',
    goal: 'Lift the crate off the ground, up to the marked height.',
    scene: () =>
      scene(
        [
          slab('ground', -14, 14, 0),
          land('tower', [[-0.4, 0], [0.4, 0], [0, 5]]),
          { id: 'jib', kind: 'dynamic', material: 'wood', color: SCENERY, locked: true, shapes: [{ type: 'box', hw: 3.5, hh: 0.1 }], pose: { x: -1.5, y: 5.12, angle: 0 } },
          cargo('crate', -4.6, 0.41, 0.6, 0.4),
        ],
        [zone('up', 'crate', -7, 2, -2.2, 4)],
        [
          { id: 'pivot', type: 'revolute', a: 'jib', b: null, anchor: [0, 5.12], locked: true },
          { id: 'sling', type: 'rope', a: 'crate', b: 'jib', anchor: [-4.6, 0.7], anchorB: [-4.6, 5.12], locked: true },
        ],
      ),
    rules: rules(['rope', 'weld', 'pin']),
    hint: 'The crane turns on its tower. The crate pulls one end down, so what should the other end carry?',
    solutions: [
      {
        name: 'a stone hung from the short end',
        build: pieces(() => {
          const weight = box([0.9, 2.6], [2.1, 3.8], 'stone');
          rope(weight, [1.5, 3.7], 'jib', [1.8, 5.12]);
          return [weight];
        }),
      },
      {
        name: 'a stone glued on top of the short end',
        build: pieces(() => {
          const weight = box([0.7, 5.24], [2.0, 6.6], 'stone');
          glue(weight, 'jib', [1.4, 5.2]);
          return [weight];
        }),
      },
    ],
  },
  {
    id: 'w3-04',
    world: 3,
    number: 22,
    title: 'Tower Time',
    goal: 'Catch the ball and hold it still, high up in the marked space.',
    scene: () =>
      scene(
        [slab('ground', -14, 14, 0), land('cliff', [[-14, 0], [-5, 0], [-5, 6], [-14, 7.8]]), onSlope(-7, -14, -5, 7.8, 6)],
        [zone('nest', 'ball', -4.2, 2.6, 2.5, 4.8, { seconds: 2, maxSpeed: 0.4 })],
      ),
    rules: rules(['weld', 'pin', 'rope']),
    hint: 'The ball will drop off the cliff. Build something tall for it to land on, with a wall so it cannot roll away.',
    solutions: [
      {
        name: 'a stone tower with a wall on top',
        build: pieces(() => {
          const tower = box([-4.6, 0], [0.4, 2.8], 'stone');
          const wall = box([-0.4, 2.8], [0.4, 4.4], 'stone');
          const lip = box([-4.6, 2.8], [-4.2, 3.3], 'stone');
          glue(wall, tower, [0, 2.8]);
          glue(lip, tower, [-4.4, 2.8]);
          return [tower, wall, lip];
        }),
      },
      {
        name: 'a shelf glued to the cliff with a stop at the end',
        build: pieces(() => {
          const shelf = plank([-5.05, 3.7], [-1.2, 3.3], 'wood', 0.24);
          const stop = plank([-1.3, 3.3], [-0.9, 4.3], 'wood', 0.24);
          glue(shelf, 'cliff', [-5.02, 3.7]);
          glue(stop, shelf, [-1.25, 3.32]);
          return [shelf, stop];
        }),
      },
    ],
  },
  {
    id: 'w3-05',
    world: 3,
    number: 23,
    title: 'Wrecking Ball',
    goal: 'Knock the old chimney off its stand and down to the yard.',
    scene: () =>
      scene(
        [slab('ground', -14, 14, 0), land('stand', [[-1, 0], [1, 0], [1, 2.5], [-1, 2.5]]), cargo('chimney', 0, 3.51, 0.35, 1, 0, 'stone')],
        [zone('yard', 'chimney', 1.6, 0, 7, 1.6)],
      ),
    rules: rules(['rope', 'pin', 'weld', 'motor']),
    hint: 'The chimney is heavy and out of reach. A weight on a rope, let go from one side, swings a long way.',
    solutions: [
      {
        name: 'a stone on a rope',
        build: pieces(() => {
          const weight = disc([-5.4, 6.2], 0.6, 'stone');
          rope(weight, [-5.4, 6.2], null, [-0.9, 8.2]);
          return [weight];
        }),
      },
      {
        name: 'a hinged hammer',
        build: pieces(() => {
          const arm = plank([-1.2, 8.2], [-4.6, 7.0]);
          const head = box([-5.4, 6.4], [-4.2, 7.6], 'stone');
          pin(arm, null, [-1.25, 8.18]);
          glue(head, arm, [-4.5, 7.03]);
          return [arm, head];
        }),
      },
    ],
  },
  {
    id: 'w3-06',
    world: 3,
    number: 24,
    title: 'The Crossing',
    goal: 'Get the delivery cart over the gorge and up to the high bank.',
    scene: () => {
      const c = cart(-8, 2);
      return scene(
        [land('west', [[-14, -5], [-2.5, -5], [-2.5, 2], [-14, 2]]), land('east', [[2.5, -5], [14, -5], [14, 3.2], [2.5, 3.2]]), ...c.bodies],
        [zone('home', 'cart', 6.5, 3.2, 10.5, 5.2)],
        c.joints,
      );
    },
    rules: rules(['wheel', 'pin', 'weld', 'motor', 'spring', 'rope']),
    hint: 'The far bank is higher. A bridge can slope: fix one end low and hold the other end high.',
    solutions: [
      {
        name: 'a sloping deck glued at both ends',
        build: pieces(() => {
          const deck = plank([-2.6, 1.9], [2.6, 3.1], 'wood', 0.24);
          glue(deck, 'west', [-2.55, 1.9]);
          glue(deck, 'east', [2.55, 3.1]);
          return [deck];
        }),
      },
      {
        name: 'a deck pinned low and hung high on a rope',
        build: pieces(() => {
          const deck = plank([-2.9, 2.14], [3.1, 3.34], 'wood', 0.24);
          pin(deck, 'west', [-2.7, 2.1]);
          rope(deck, [2.3, 3.2], null, [2.3, 7.5]);
          return [deck];
        }),
      },
    ],
  },
];
