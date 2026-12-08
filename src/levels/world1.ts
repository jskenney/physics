import type { Vec } from '../scene/schema';
import { ALL_DRAW_TOOLS, ball, box, disc, hillWithShelf, land, onSlope, pieces, plank, scene, slab, solid, star, type Build, type LevelDef } from './kit';

const rules = (materials: string[] = ['wood']) => ({ tools: ALL_DRAW_TOOLS, materials });
const ground = (x0 = -14, x1 = 14) => slab('ground', x0, x1, 0);

/**
 * World 1: Doodle Meadows. Drawing, gravity and ramps.
 * Everything the player draws here is a moving object, so shapes must be
 * propped, leaned or dropped: nothing floats.
 */
export const WORLD1: LevelDef[] = [
  {
    id: 'w1-01',
    world: 1,
    number: 1,
    title: 'First Mark',
    goal: 'Get the ball to the star.',
    scene: () => scene([ground(), land('ledge', [[-10, 0], [-3, 0], [-3, 3.5], [-10, 3.5]]), ball(-3.5, 3.8)], [star('star', -2.1, 1.3)]),
    rules: rules(),
    hint: 'The ball will not move by itself. What could give it a nudge?',
    solutions: [
      { name: 'drop a ball beside it', build: pieces(() => [disc([-4.15, 5.6], 0.45)]) },
      { name: 'drop a block on its shoulder', build: pieces(() => [box([-4.45, 4.5], [-3.62, 5.3])]) },
    ],
  },
  {
    id: 'w1-02',
    world: 1,
    number: 2,
    title: 'Downhill',
    goal: 'Get the ball to the star.',
    scene: () =>
      scene(
        [ground(), hillWithShelf('hill', -12, -6, 5.4, 4), land('wall', [[-1.2, 0], [-0.6, 0], [-0.6, 1.2], [-1.2, 1.2]]), onSlope(-10.5, -12, -6, 5.4, 4)],
        [star('star', 4, 0.5)],
      ),
    rules: rules(),
    hint: 'The ball rolls off the hill and gets stuck behind the little wall. Can you give it a road over the top?',
    solutions: [
      { name: 'one long ramp', build: pieces(() => [plank([-5.85, 3.5], [2.2, 0.15])]) },
      { name: 'a wedge that fills the dip', build: pieces(() => [solid([[-5.05, 0.03], [-1.25, 0.03], [-1.25, 1.25], [-5.05, 3.3]])]) },
    ],
  },
  {
    id: 'w1-03',
    world: 1,
    number: 3,
    title: 'Mind the Gap',
    goal: 'Get the ball across to the star.',
    scene: () =>
      scene(
        [slab('floor', -14, 14, -3), land('left', [[-12, -3], [-1.2, -3], [-1.2, 0], [-12, 2.4]]), land('right', [[1.2, -3], [12, -3], [12, 0], [1.2, 0]]), ball(-9, 2.07)],
        [star('star', 4, 0.5)],
      ),
    rules: rules(),
    hint: 'The ball falls into the gap. What could it roll across?',
    solutions: [
      { name: 'a bridge', build: pieces(() => [plank([-2.2, 0.35], [2.2, 0.2])]) },
      { name: 'fill the gap', build: pieces(() => [box([-1.15, -2.95], [1.15, -0.02])]) },
    ],
  },
  {
    id: 'w1-04',
    world: 1,
    number: 4,
    title: 'Up and Over',
    goal: 'Get the ball over the wall to the star.',
    scene: () =>
      scene(
        [ground(), land('hill', [[-13, 0], [-3, 0], [-4.5, 0.3], [-6, 0.95], [-13, 5.4]]), land('wall', [[1.5, 0], [2.2, 0], [2.2, 1.0], [1.5, 1.0]]), onSlope(-12, -13, -6, 5.4, 0.95)],
        [star('star', 5, 0.5)],
      ),
    rules: rules(),
    hint: 'The wall stops the ball. Could the ball roll over the top on something?',
    solutions: [
      { name: 'a bridge from the hill to the wall', build: pieces(() => [plank([-7.6, 2.0], [1.9, 1.12])]) },
      { name: 'a solid wedge', build: pieces(() => [solid([[-2.1, 0.03], [1.47, 0.03], [1.47, 1.02]])]) },
    ],
  },
  {
    id: 'w1-05',
    world: 1,
    number: 5,
    title: 'Heavy Drawing',
    goal: 'Knock the ball up the slope to the star.',
    scene: () =>
      scene(
        [ground(), land('slide', [[-13, 0], [-3, 0], [-13, 5]]), land('rise', [[0.5, 0], [8, 0], [8, 0.5], [4, 0.5]]), ball(-1, 0.3)],
        [star('star', 5.5, 1.0)],
      ),
    rules: rules(['wood', 'stone']),
    hint: 'The ball needs a good shove. Big stone shapes are heavy.',
    solutions: [
      { name: 'roll a stone ball down the slope', build: pieces(() => [disc([-9, 3.5], 0.45, 'stone')]) },
      { name: 'roll two wooden balls', build: pieces(() => [disc([-7, 2.8], 0.75), disc([-10, 4.4], 0.85)]) },
    ],
  },
  {
    id: 'w1-06',
    world: 1,
    number: 6,
    title: 'Curveball',
    goal: 'Get the ball to the star under the ledge.',
    scene: () =>
      scene(
        [
          land('floor', [[-14, -1.6], [14, -1.6], [14, -1.2], [1, 0], [-0.5, 0], [-9, -1], [-14, -1]]),
          land('ledge', [[-13, 3], [-2, 3], [-2, 3.4], [-13, 5.4]]),
          land('post', [[-13, -1], [-12.3, -1], [-12.3, 3], [-13, 3]]),
          ball(-11, 5.36),
        ],
        [star('star', -6, -0.2)],
      ),
    rules: rules(['wood', 'stone']),
    hint: 'The ball lands on the wrong side of the ridge and rolls away. What could turn it back?',
    solutions: [
      { name: 'a tall stone tower on the ridge', build: pieces(() => [box([-0.3, 0.02], [0.5, 3.9], 'stone')]) },
      { name: 'a wedge that tips it back', build: pieces(() => [solid([[-0.4, 0.02], [0.9, 0.02], [3.2, -0.18], [3.2, 2.4], [-0.4, 0.4]])]) },
    ],
  },
  {
    id: 'w1-07',
    world: 1,
    number: 7,
    title: 'Catch!',
    goal: 'Land the ball in the cup and keep it there.',
    scene: () =>
      scene(
        [
          ground(),
          hillWithShelf('ledge', -13, -5, 5.4, 3.6),
          land('cupL', [[1, 0], [1.3, 0], [1.3, 1.2], [1, 1.2]]),
          land('cupR', [[2.7, 0], [3, 0], [3, 2.6], [2.7, 2.6]]),
          onSlope(-11, -13, -5, 5.4, 3.6),
        ],
        [{ id: 'cup', type: 'stay', body: 'ball', zone: { shape: 'box', minX: 1.3, minY: 0, maxX: 2.7, maxY: 1.2 }, seconds: 1, maxSpeed: 0.5 }],
      ),
    rules: rules(),
    hint: 'The ball falls short of the cup. Can you make a slide that ends at the rim?',
    solutions: [
      { name: 'a slide to the rim', build: pieces(() => [plank([-4.85, 3.12], [1.2, 1.36])]) },
      { name: 'a solid ramp', build: pieces(() => [solid([[-4.05, 0.03], [0.97, 0.03], [0.97, 1.25], [-4.05, 2.9]])]) },
    ],
  },
  {
    id: 'w1-08',
    world: 1,
    number: 8,
    title: 'Two Stars',
    goal: 'Collect both stars in one go.',
    scene: () =>
      scene(
        [ground(), hillWithShelf('ledge', -13, -5, 5.8, 4), land('bump', [[2.6, 0], [3.4, 0], [3, 0.35]]), onSlope(-11, -13, -5, 5.8, 4)],
        [star('high', -1.5, 2.9), star('low', 6.5, 0.5)],
      ),
    rules: rules(),
    hint: 'One star is in the air and one is on the ground. Could one long slide pass both?',
    solutions: [
      { name: 'one long slide', build: pieces(() => [plank([-4.85, 3.52], [4.4, 0.15])]) },
      { name: 'a short slide on a tower', build: pieces(() => [box([-1.9, 0.02], [-0.9, 2.2]), plank([-4.85, 3.52], [-0.95, 2.35])]) },
    ],
  },
  {
    id: 'w1-09',
    world: 1,
    number: 9,
    title: 'Slippery',
    goal: 'Stop the ball on the ice patch.',
    scene: () =>
      scene(
        [
          slab('base', -14, 7, 0),
          land('hill', [[-13.5, 0], [-6, 0], [-6, 0.12], [-13.5, 3.6]]),
          slab('ice', -6, 7, 0.12, 0.12, 'ice'),
          onSlope(-11.5, -13.5, -6, 3.6, 0.12),
        ],
        [{ id: 'patch', type: 'stay', body: 'ball', zone: { shape: 'box', minX: 2, minY: 0.1, maxX: 7, maxY: 1.6 }, seconds: 1.5, maxSpeed: 0.7 }],
      ),
    rules: rules(['wood', 'stone']),
    hint: 'Ice has no grip, so the ball slides right off the end. What could stand in its way?',
    solutions: [
      { name: 'a heavy stone block', build: pieces(() => [box([5.6, 0.14], [6.8, 1.3], 'stone')]) },
      { name: 'a big stone boulder', build: pieces(() => [disc([6.0, 0.95], 0.8, 'stone')]) },
    ],
  },
  {
    id: 'w1-10',
    world: 1,
    number: 10,
    title: 'Bounce House',
    goal: 'Get the ball up to the star.',
    scene: () =>
      scene([ground(), hillWithShelf('cliff', -13, -5, 6.8, 5), onSlope(-11, -13, -5, 6.8, 5)], [star('star', -0.6, 3.2)]),
    rules: rules(['wood', 'rubber']),
    hint: 'Rubber is bouncy. What happens if the ball lands on some?',
    solutions: [
      { name: 'a rubber pad', build: pieces(() => [box([-4.6, 0.02], [-1.8, 0.4], 'rubber')]) },
      { name: 'a slide on a tower', build: pieces(() => [box([-0.9, 0.02], [0.3, 2.5]), plank([-4.85, 4.52], [0.1, 2.66])]) },
    ],
  },
];

/** For a hint: the outlines of a solution's pieces, in world coordinates. */
export function sketchOf({ bodies, joints }: Build): { points: Vec[]; closed: boolean }[] {
  const marks = joints.flatMap((j) => {
    const ring = (c: Vec) => ({ points: Array.from({ length: 12 }, (_, i) => [c[0] + Math.cos((i / 12) * Math.PI * 2) * 0.12, c[1] + Math.sin((i / 12) * Math.PI * 2) * 0.12] as Vec), closed: true });
    return j.anchorB ? [{ points: j.params?.wheel ? [j.anchor, j.params.wheel, j.anchorB] : [j.anchor, j.anchorB], closed: false }] : [ring(j.anchor)];
  });
  const outlines = bodies.flatMap((b) => {
    const { x, y, angle } = b.pose;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const place = (pts: Vec[]) => pts.map(([px, py]) => [x + px * c - py * s, y + px * s + py * c] as Vec);
    if (b.stroke) return [{ points: place(b.stroke.points), closed: b.stroke.closed }];
    return b.shapes.flatMap((sh) => {
      if (sh.type === 'circle') return [{ points: place(Array.from({ length: 28 }, (_, i) => [Math.cos((i / 28) * Math.PI * 2) * sh.r, Math.sin((i / 28) * Math.PI * 2) * sh.r] as Vec)), closed: true }];
      if (sh.type === 'polygon') return [{ points: place(sh.points), closed: true }];
      if (sh.type === 'box') {
        const [cx, cy] = sh.c ?? [0, 0];
        const ca = Math.cos(sh.angle ?? 0);
        const sa = Math.sin(sh.angle ?? 0);
        const corners: Vec[] = [[-sh.hw, -sh.hh], [sh.hw, -sh.hh], [sh.hw, sh.hh], [-sh.hw, sh.hh]];
        return [{ points: place(corners.map(([px, py]) => [cx + px * ca - py * sa, cy + px * sa + py * ca] as Vec)), closed: true }];
      }
      return [];
    });
  });
  return [...outlines, ...marks];
}
