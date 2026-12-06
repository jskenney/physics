import { DRAW_TOOLS, type ToolId } from '../core/settings';
import { MINE, type BodyDef } from '../scene/schema';
import { box, cargo, creature, glue, land, pieces, plank, scene, slab, solid, spring, wheel, zone, type LevelDef } from './kit';
import { cart } from './world3';

const tools = (...parts: ToolId[]): ToolId[] => [...DRAW_TOOLS, ...parts];
const ALL_PARTS: ToolId[] = ['wheel', 'pin', 'weld', 'motor', 'spring', 'rope'];
const still = { seconds: 1.5, maxSpeed: 0.4 };
/** The hardest bump (a sudden change of speed, m/s) an animal or an egg takes without harm. */
const TENDER = 5;

/**
 * Engineering Challenges: build to a specification, with a limit on how many
 * pieces may be used. One recorded build each; there are many others.
 */
export const ENGINEERING: LevelDef[] = [
  {
    id: 'eng-01',
    world: 0,
    number: 1,
    title: 'Tall Tower',
    goal: 'Build a tower whose top stands still inside the marked space for three seconds.',
    scene: () => scene([slab('ground', -14, 14, 0)], [zone('top', MINE, -4, 6, 4, 10, { seconds: 3, maxSpeed: 0.15 })]),
    rules: { tools: tools('weld'), materials: ['wood', 'stone', 'cardboard'], maxPieces: 4 },
    hint: 'Wide, heavy pieces at the bottom and lighter ones on top make a tower that stays up.',
    solutions: [{ name: 'three stacked blocks', build: pieces(() => [box([-1.5, 0], [1.5, 2.4], 'stone'), box([-1.2, 2.4], [1.2, 4.8], 'wood'), box([-0.9, 4.8], [0.9, 7.6], 'wood')]) }],
  },
  {
    id: 'eng-02',
    world: 0,
    number: 2,
    title: 'Egg Drop',
    goal: 'The box of eggs is about to fall. Catch it so that nothing cracks, and hold it still.',
    scene: () =>
      scene(
        [slab('ground', -14, 14, 0), { ...cargo('eggs', 0, 7.5, 0.5, 0.3, 0, 'wood', { strength: TENDER }), look: 'eggs', color: '#f4ead2' }],
        [zone('safe', 'eggs', -6, 0, 6, 5, { seconds: 2, maxSpeed: 0.3 })],
      ),
    rules: { tools: tools('weld', 'pin', 'spring', 'rope'), materials: ['wood', 'rubber', 'foam', 'cardboard'], maxPieces: 4 },
    hint: 'Anything stiff stops the box in an instant, and that is what cracks eggs. Something light hung on springs gives way and stops it slowly.',
    solutions: [
      {
        name: 'a light tray hung on two springs',
        build: pieces(() => {
          const tray = plank([-1.6, 3.6], [1.6, 3.6], 'foam', 0.26);
          spring(tray, [-1.4, 3.6], null, [-2.4, 6.6], 1.5);
          spring(tray, [1.4, 3.6], null, [2.4, 6.6], 1.5);
          return [tray];
        }),
      },
    ],
  },
  {
    id: 'eng-03',
    world: 0,
    number: 3,
    title: 'Cargo Run',
    goal: 'Get the crate over the bump to the depot, using no more than five pieces.',
    scene: () => scene([slab('ground', -14, 14, 0), land('bump', [[-1, 0], [3, 0], [1, 0.7]]), cargo('crate', -8, 0.41, 0.7, 0.4, 0, 'wood', { friction: 0.9 })], [zone('depot', 'crate', 7, 0, 11, 2.2)]),
    rules: { tools: tools(...ALL_PARTS), materials: ['wood', 'stone', 'rubber'], maxPieces: 5 },
    hint: 'A wheel with a motor counts as two pieces. Does the crate need a car, or only wheels of its own?',
    solutions: [{ name: 'motor wheels on the crate itself', build: pieces(() => [wheel([-8.45, 0.3], 0.36, 'crate', 'rubber', -5), wheel([-7.55, 0.3], 0.36, 'crate', 'rubber', -5)]) }],
  },
  {
    id: 'eng-04',
    world: 0,
    number: 4,
    title: 'Long Drive',
    goal: 'Build a machine in the workshop that drives itself all the way to the finish.',
    scene: () => scene([slab('ground', -22, 22, 0), land('bump1', [[-6, 0], [-2, 0], [-4, 0.5]]), land('bump2', [[5, 0], [9, 0], [7, 0.6]])], [zone('finish', MINE, 15, 0, 20, 3)], [], { minX: -24, minY: -6, maxX: 24, maxY: 14 }),
    rules: { tools: tools(...ALL_PARTS), materials: ['wood', 'stone', 'rubber'], maxPieces: 6, area: { minX: -20, minY: 0, maxX: -11, maxY: 6 } },
    hint: 'Big wheels climb bumps that small wheels get stuck on. Two motors push harder than one.',
    solutions: [
      {
        name: 'a motor car with big wheels',
        build: pieces(() => {
          const body = box([-17, 0.6], [-14, 1.2]);
          return [body, wheel([-16.5, 0.6], 0.6, body, 'rubber', -5), wheel([-14.5, 0.6], 0.6, body, 'rubber', -5)];
        }),
      },
    ],
  },
];

const HEDGEHOG = '#8a6a4a';
const TURTLE = '#5f9a5a';
/** The turtle's bank slopes gently down to the stream. */
const TILT = Math.atan2(1.2, 12);
/** A point a given height above the sloping bank. */
const onBank = (x: number, up: number): [number, number] => [x + Math.sin(TILT) * up, 2 + ((-2 - x) / 12) * 1.2 + Math.cos(TILT) * up];

/**
 * Rescue Missions: an animal has to get somewhere safely. Nothing is scripted:
 * the animal is a physical body, and a bump harder than it can take loses the attempt.
 */
export const RESCUE: LevelDef[] = [
  {
    id: 'res-01',
    world: 0,
    number: 1,
    title: 'Hedgehog Home',
    goal: 'Bring the hedgehog down from the cliff to its burrow, gently.',
    scene: () =>
      scene(
        [slab('ground', -14, 14, 0), land('cliff', [[-14, 0], [-5, 0], [-5, 6], [-14, 7.4]]), creature('hedgehog', 'hedgehog', -6.5, 6.65, 0.35, HEDGEHOG, { friction: 0.6, drag: 1.5 })],
        [{ ...zone('burrow', 'hedgehog', 1, 0, 8, 1.4, still), gentle: TENDER }],
      ),
    rules: { tools: tools('weld', 'pin', 'rope'), materials: ['wood', 'stone'] },
    hint: 'The hedgehog curls up and rolls. It can roll a long way down, but it must not fall a long way down.',
    solutions: [
      {
        name: 'a long slide glued to the cliff',
        build: pieces(() => {
          const slide = plank([-5.08, 5.75], [1.2, 0.35], 'wood', 0.24);
          glue(slide, 'cliff', [-5.03, 5.72]);
          return [slide];
        }),
      },
      { name: 'a stone ramp built against the cliff', build: pieces(() => [solid([[-4.95, 0], [1.5, 0], [-4.95, 5.85]], 'stone')]) },
    ],
  },
  {
    id: 'res-02',
    world: 0,
    number: 2,
    title: 'Turtle Crossing',
    goal: 'Help the turtle over the stream to the pond. Turtles do not roll.',
    scene: () => {
      const turtle: BodyDef = { id: 'turtle', kind: 'dynamic', material: 'wood', color: TURTLE, locked: true, look: 'turtle', shapes: [{ type: 'box', hw: 0.6, hh: 0.3 }], pose: { x: -8 + Math.sin(TILT) * 0.31, y: 2.6 + Math.cos(TILT) * 0.31, angle: -TILT }, props: { friction: 0.9 } };
      return scene(
        [land('west', [[-14, -5], [-2, -5], [-2, 2], [-14, 3.2]]), land('east', [[2, -5], [14, -5], [14, 2.6], [12, 1.4], [2, 1.4]]), turtle],
        [{ ...zone('pond', 'turtle', 7.5, 1.4, 11, 3), gentle: TENDER }],
      );
    },
    rules: { tools: tools(...ALL_PARTS), materials: ['wood', 'stone', 'rubber'] },
    hint: 'The turtle will not move by itself. Wheels can go on anything, and a motor turns them.',
    solutions: [
      {
        name: 'wheels on the turtle and a bridge',
        build: pieces(() => {
          const bridge = plank([-2.1, 1.86], [2.6, 1.5], 'wood', 0.24);
          glue(bridge, 'west', [-2.05, 1.86]);
          return [bridge, wheel(onBank(-8.42, 0.22), 0.34, 'turtle', 'rubber'), wheel(onBank(-7.58, 0.22), 0.34, 'turtle', 'rubber')];
        }),
      },
      {
        name: 'slow motor wheels and a stone deck',
        build: pieces(() => {
          const deck = box([-2.3, 1.62], [2.6, 1.86], 'stone');
          glue(deck, 'east', [2.3, 1.7]);
          return [deck, wheel(onBank(-8.42, 0.22), 0.34, 'turtle', 'rubber', -2.5), wheel(onBank(-7.58, 0.22), 0.34, 'turtle', 'rubber', -2.5)];
        }),
      },
    ],
  },
  {
    id: 'res-03',
    world: 0,
    number: 3,
    title: 'Fox Ferry',
    goal: 'The fox is driving home. Get its cart over both streams without a hard bump.',
    scene: () => {
      const c = cart(-10, 3);
      const fox = creature('fox', 'fox', -10, 3.95, 0.3, '#d9772e');
      return scene(
        [land('west', [[-14, -5], [-6, -5], [-6, 3], [-14, 3]]), land('island', [[-2.5, -5], [1.5, -5], [1.5, 2.2], [-2.5, 2.2]]), land('east', [[5, -5], [14, -5], [14, 2.8], [5, 2.8]]), ...c.bodies, fox],
        [{ ...zone('home', 'fox', 9, 2.8, 13, 5.5), gentle: TENDER }],
        [...c.joints, { id: 'seat', type: 'weld', a: 'fox', b: 'cart', anchor: [-10, 3.7], locked: true }],
      );
    },
    rules: { tools: tools('weld', 'pin', 'rope'), materials: ['wood', 'stone'] },
    hint: 'Two streams need two bridges. The first slopes down to the island and the second slopes up from it.',
    solutions: [
      {
        name: 'two glued decks',
        build: pieces(() => {
          const down = plank([-6.1, 2.9], [-2.4, 2.12], 'wood', 0.24);
          const up = plank([1.4, 2.12], [5.1, 2.7], 'wood', 0.24);
          glue(down, 'west', [-6.05, 2.9]);
          glue(down, 'island', [-2.45, 2.12]);
          glue(up, 'island', [1.45, 2.12]);
          glue(up, 'east', [5.05, 2.7]);
          return [down, up];
        }),
      },
      {
        name: 'one long deck resting on all three banks',
        build: pieces(() => {
          const deck = plank([-6.6, 3.12], [5.6, 2.92], 'stone', 0.24);
          glue(deck, 'west', [-6.3, 3.1]);
          return [deck];
        }),
      },
    ],
  },
];
