import { DRAW_TOOLS, type ToolId } from '../core/settings';
import type { BodyDef } from '../scene/schema';
import { ball, box, cargo, glue, land, motor, onSlope, pieces, pin, plank, scene, slab, rope, star, wheel, zone, type LevelDef } from './kit';

const rules = (parts: ToolId[], materials: string[] = ['wood', 'stone']) => ({ tools: [...DRAW_TOOLS, ...parts], materials });
const ground = (x0 = -14, x1 = 14) => slab('ground', x0, x1, 0);
/** A scenery beam that moves: the player cannot erase or reshape it, but can attach things to it. */
const beam = (id: string, x: number, y: number, hw: number, angle = 0, extra: BodyDef['shapes'] = []): BodyDef => ({
  id,
  kind: 'dynamic',
  material: 'wood',
  color: '#c9803d',
  locked: true,
  shapes: [{ type: 'box', hw, hh: 0.09 }, ...extra],
  pose: { x, y, angle },
});

const SLOPE = Math.atan2(3.4, 19);
const ARM_TILT = Math.asin(1.08 / 3);

/**
 * World 2: Tinker Town. Wheels, pins, glue, motors and springs.
 * Parts can be attached to anything, including the ball and the crate.
 */
export const WORLD2: LevelDef[] = [
  {
    id: 'w2-01',
    world: 2,
    number: 11,
    title: 'Wheels On',
    goal: 'Get the crate down the road to the loading bay.',
    scene: () =>
      scene(
        [ground(), land('road', [[-13, 0], [6, 0], [-13, 3.4]]), cargo('crate', -9 + Math.sin(SLOPE) * 0.42, 3.4 - (4 / 19) * 3.4 + Math.cos(SLOPE) * 0.42, 0.7, 0.4, -SLOPE, 'wood', { friction: 0.9 })],
        [zone('bay', 'crate', 7.5, 0, 11.5, 2.2)],
      ),
    rules: rules(['wheel', 'pin']),
    hint: 'The crate grips the road and will not slide. What do carts have that crates do not?',
    solutions: [
      { name: 'put wheels on the crate', build: pieces(() => [wheel([-9.48, 2.86], 0.32, 'crate'), wheel([-8.49, 2.68], 0.32, 'crate')]) },
      {
        name: 'push it with a heavy cart',
        build: pieces(() => {
          const body = box([-12.4, 3.4], [-9.9, 4.6], 'stone');
          return [body, wheel([-12.1, 3.62], 0.34, body), wheel([-10.9, 3.4], 0.34, body)];
        }),
      },
    ],
  },
  {
    id: 'w2-02',
    world: 2,
    number: 12,
    title: 'Seesaw',
    goal: 'Flip the ball up through the hoop.',
    scene: () =>
      scene(
        [
          ground(),
          land('rock', [[-0.45, 0], [0.45, 0], [0, 0.55]]),
          beam('lever', 0, 0.62, 3, 0.18, [{ type: 'box', hw: 0.07, hh: 0.22, c: [-2.93, 0.3] }, { type: 'box', hw: 0.07, hh: 0.22, c: [-2.1, 0.3] }]),
          ball(-2.5, 0.62),
        ],
        [zone('hoop', 'ball', -2.4, 3.2, 0.6, 4.6)],
        [{ id: 'pivot', type: 'revolute', a: 'lever', b: null, anchor: [0, 0.62], locked: true }],
      ),
    rules: rules(['wheel', 'pin', 'weld']),
    hint: 'The ball sits on one end of a seesaw. What happens to that end if something heavy lands on the other?',
    solutions: [
      { name: 'drop a stone block on the high end', build: pieces(() => [box([2.0, 3.6], [3.0, 4.6], 'stone')]) },
      {
        name: 'a hinged hammer',
        build: pieces(() => {
          const arm = plank([5.6, 1.6], [2.8, 3.5]);
          const head = box([2.3, 3.0], [3.3, 4.0], 'stone');
          pin(arm, null, [5.5, 1.67]);
          glue(head, arm, [2.9, 3.43]);
          return [arm, head];
        }),
      },
    ],
  },
  {
    id: 'w2-03',
    world: 2,
    number: 13,
    title: 'Swing',
    goal: 'Knock the ball all the way to the star.',
    scene: () =>
      scene(
        [ground(), land('perch', [[-1.0, 0], [0, 0], [0, 3], [-1.0, 3]]), ball(-0.5, 3.31)],
        [star('star', 6, 0.5)],
      ),
    rules: rules(['wheel', 'pin', 'weld']),
    hint: 'A little nudge will not carry the ball that far. A hammer swinging on a pin hits hard.',
    solutions: [
      {
        name: 'a pendulum hammer',
        build: pieces(() => {
          const arm = plank([-3.4, 6.4], [-0.45, 6.4]);
          const head = box([-3.7, 6.05], [-3.0, 6.75], 'stone');
          pin(arm, null, [-0.5, 6.4]);
          glue(head, arm, [-3.3, 6.4]);
          return [arm, head];
        }),
      },
      { name: 'a nudge and a long slide', build: pieces(() => [box([-1.45, 4.5], [-0.62, 5.3], 'stone'), plank([0.12, 2.86], [4.6, 0.1])]) },
    ],
  },
  {
    id: 'w2-04',
    world: 2,
    number: 14,
    title: 'Overhang',
    goal: 'Get the ball to the star out over the drop.',
    scene: () =>
      scene([ground(-14, -2), land('cliff', [[-13, 0], [-2, 0], [-2, 4], [-13, 6.2]]), onSlope(-11.5, -13, -2, 6.2, 4)], [star('star', 1.8, 3.65)]),
    rules: rules(['wheel', 'pin', 'weld']),
    hint: 'Anything you rest out there will tip into the drop. Glue holds a drawing to the cliff.',
    solutions: [
      {
        name: 'a plank glued to the cliff',
        build: pieces(() => {
          const shelf = plank([-3.6, 4.36], [2.0, 3.24]);
          glue(shelf, 'cliff', [-3.3, 4.28]);
          glue(shelf, 'cliff', [-2.3, 4.08]);
          return [shelf];
        }),
      },
      {
        name: 'a plank pinned in two places',
        build: pieces(() => {
          const shelf = plank([-4.6, 4.56], [2.0, 3.24], 'wood', 0.26);
          pin(shelf, 'cliff', [-4.3, 4.48]);
          pin(shelf, 'cliff', [-2.4, 4.1]);
          return [shelf];
        }),
      },
    ],
  },
  {
    id: 'w2-05',
    world: 2,
    number: 15,
    title: 'Hill Climber',
    goal: 'Push the ball over the bump to the star.',
    scene: () => scene([ground(), land('bump', [[1.5, 0], [5.5, 0], [3.5, 0.8]]), ball(-7, 0.31)], [star('star', 8.5, 0.5)]),
    rules: rules(['wheel', 'pin', 'weld', 'motor']),
    hint: 'The ball has nowhere to roll from. A motor turns a wheel by itself.',
    solutions: [
      {
        name: 'a motor car',
        build: pieces(() => {
          const body = box([-10.4, 0.45], [-8.2, 0.85]);
          return [body, wheel([-10.0, 0.42], 0.4, body, 'wood', -5), wheel([-8.6, 0.42], 0.4, body, 'wood', -5)];
        }),
      },
      {
        name: 'a spinning bat',
        build: pieces(() => {
          const bat = plank([-7.7, 1.75], [-7.7, 0.35]);
          motor(bat, null, [-7.7, 1.7], 5);
          return [bat];
        }),
      },
    ],
  },
  {
    id: 'w2-06',
    world: 2,
    number: 16,
    title: 'Flinger',
    goal: 'Fling the ball over the tall wall.',
    scene: () =>
      scene(
        [
          ground(),
          land('wall', [[0, 0], [0.6, 0], [0.6, 3.6], [0, 3.6]]),
          land('stand', [[-3.35, 0], [-2.65, 0], [-3, 1.15]]),
          {
            id: 'arm',
            kind: 'dynamic',
            material: 'wood',
            color: '#c9803d',
            locked: true,
            shapes: [{ type: 'box', hw: 2, hh: 0.09, c: [-1, 0] }, { type: 'box', hw: 0.07, hh: 0.22, c: [-2.93, 0.3] }, { type: 'box', hw: 0.07, hh: 0.22, c: [-2.1, 0.3] }],
            pose: { x: -3, y: 1.2, angle: ARM_TILT },
          },
          ball(-3 - 2.5 * Math.cos(ARM_TILT) - 0.4 * Math.sin(ARM_TILT), 1.2 - 2.5 * Math.sin(ARM_TILT) + 0.4 * Math.cos(ARM_TILT)),
        ],
        [zone('far', 'ball', 0.9, 0, 13.5, 9)],
        [{ id: 'pivot', type: 'revolute', a: 'arm', b: null, anchor: [-3, 1.2], locked: true }],
      ),
    rules: rules(['wheel', 'pin', 'weld', 'motor']),
    hint: 'The throwing arm is ready, with the ball in its cup. It only needs something to swing it.',
    solutions: [
      {
        name: 'a motor on the pivot',
        build: pieces(() => {
          motor('arm', null, [-3, 1.2], -10);
          return [];
        }),
      },
      { name: 'a stone block dropped on the short end', build: pieces(() => [box([-2.75, 4.5], [-1.75, 5.5], 'stone')]) },
    ],
  },
  {
    id: 'w2-07',
    world: 2,
    number: 17,
    title: 'Rope Swing',
    goal: 'Get the ball to the star out in the open air.',
    scene: () => scene([ground(-14, -4), land('cliff', [[-13, 0], [-4, 0], [-4, 6], [-13, 7.8]]), onSlope(-6, -13, -4, 7.8, 6)], [star('star', -1.34, 3.8)]),
    rules: rules(['wheel', 'pin', 'weld', 'spring', 'rope']),
    hint: 'There is nothing out there to stand on. A rope can hang from the empty page and hold on to the ball.',
    solutions: [
      {
        name: 'a rope from the ball to the sky',
        build: pieces(() => {
          rope('ball', [-5.94, 6.7], null, [-2.5, 7]);
          return [];
        }),
      },
      {
        name: 'a slide glued to the cliff',
        build: pieces(() => {
          const slide = plank([-4.08, 5.9], [-1.0, 3.3], 'wood', 0.26);
          glue(slide, 'cliff', [-4.03, 5.88]);
          return [slide];
        }),
      },
    ],
  },
  {
    id: 'w2-08',
    world: 2,
    number: 18,
    title: 'Clockwork',
    goal: 'Collect all three stars.',
    scene: () =>
      scene(
        [ground(), land('shelf', [[-3.6, 3.2], [-2.7, 3.2], [-2.7, 3.69], [-3.6, 3.69]]), ball(-3.05, 4.0), { id: 'hub', kind: 'decor', material: 'stone', locked: true, shapes: [{ type: 'circle', r: 0.12 }], pose: { x: 0, y: 4, angle: 0 } }],
        [star('s1', 2.16, 1.84), star('s2', 0, 0.95), star('s3', -2.16, 1.84)],
      ),
    rules: rules(['wheel', 'pin', 'weld', 'motor']),
    hint: 'The three stars lie on a circle around the grey dot. What moves in a circle?',
    solutions: [
      {
        name: 'a motor arm glued to the ball',
        build: pieces(() => {
          const arm = plank([0, 4], [-2.9, 4]);
          motor(arm, null, [0, 4], -2);
          glue(arm, 'ball', [-2.85, 4]);
          return [arm];
        }),
      },
      {
        name: 'a crank pinned to the ball',
        build: pieces(() => {
          const arm = plank([0.6, 4], [-3.05, 4], 'wood', 0.26);
          motor(arm, null, [0, 4], -2);
          pin(arm, 'ball', [-3.05, 4]);
          return [arm];
        }),
      },
    ],
  },
];
