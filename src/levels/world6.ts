import { DRAW_TOOLS, type ToolId } from '../core/settings';
import type { BodyDef, JointDef, Role, SceneDoc } from '../scene/schema';
import { ball, BALL, box, cargo, fixed, glue, land, onSlope, pieces, pin, scene, slider, special, star, zone, type LevelDef } from './kit';

const rules = (parts: ToolId[], materials: string[], more: { roles?: Role[]; fixed?: boolean } = {}) => ({ tools: [...DRAW_TOOLS, ...parts], materials, ...more });
const windy = (doc: SceneDoc, wind: number): SceneDoc => ({ ...doc, world: { ...doc.world, wind } });
const SCENERY = '#c9803d';

/** A wagon with no engine: a deck on two free wheels. */
function wagon(x: number, y: number, angle = 0): { bodies: BodyDef[]; joints: JointDef[] } {
  const r = 0.3;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const at = (dx: number, dy: number): [number, number] => [x + dx * c - dy * s, y + dx * s + dy * c];
  const wheel = (id: string, dx: number): BodyDef => ({ id, kind: 'dynamic', material: 'rubber', color: '#5b5550', locked: true, shapes: [{ type: 'circle', r }], pose: { x: at(dx, r)[0], y: at(dx, r)[1], angle: 0 } });
  const deck = at(0, r + 0.16);
  return {
    bodies: [{ ...cargo('wagon', deck[0], deck[1], 0.9, 0.16, angle), color: SCENERY }, wheel('wagon-back', -0.6), wheel('wagon-front', 0.6)],
    joints: [
      { id: 'wagon-axle-back', type: 'revolute', a: 'wagon-back', b: 'wagon', anchor: at(-0.6, r), locked: true },
      { id: 'wagon-axle-front', type: 'revolute', a: 'wagon-front', b: 'wagon', anchor: at(0.6, r), locked: true },
    ],
  };
}

/** A basket for the ball: a floor and two sides, one body. */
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

/**
 * World 6: Skybound Kingdom. Islands in the sky: wind, thrust, updraughts and balance.
 */
export const WORLD6: LevelDef[] = [
  {
    id: 'w6-01',
    world: 6,
    number: 35,
    title: 'Set Sail',
    goal: 'A steady wind blows up the hill, but the wagon is too heavy for it. Get the wagon to the top.',
    scene: () => {
      const w = wagon(-9, 0);
      return windy(
        scene(
          [land('island', [[-14, -2], [14, -2], [14, 5], [12.6, 5], [12.6, 3], [6, 3], [-4, 0], [-14, 0]]), ...w.bodies],
          [zone('top', 'wagon', 7, 3, 12.6, 5.5, { seconds: 1, maxSpeed: 0.5 })],
          w.joints,
        ),
        2,
      );
    },
    rules: rules(['weld'], ['wood', 'foam'], { roles: ['thruster'] }),
    hint: 'Wind pushes on how big a thing is, not on how heavy it is. A big sail of something light, glued to the wagon, catches a lot of wind.',
    solutions: [
      {
        name: 'a big foam sail',
        build: pieces(() => {
          const sail = box([-9.4, 0.62], [-8.6, 4.6], 'foam');
          glue(sail, 'wagon', [-9, 0.62]);
          return [sail];
        }),
      },
      {
        name: 'a thruster glued on the back',
        build: pieces(() => {
          const engine = special(box([-10.6, 0.5], [-9.9, 1], 'foam'), 'thruster', { dir: 0 });
          glue(engine, 'wagon', [-9.9, 0.55]);
          return [engine];
        }),
      },
    ],
  },
  {
    id: 'w6-02',
    world: 6,
    number: 36,
    title: 'Updraught',
    goal: 'The ball will fall short of the far island. Help it over from inside the dashed box.',
    scene: () =>
      scene(
        [
          land('west', [[-14, -2], [-3, -2], [-3, 4], [-6, 4], [-14, 5.4]]),
          land('low', [[-3, -2], [3, -2], [3, 0], [-3, 0]]),
          land('east', [[3, -2], [14, -2], [14, 2], [3, 2]]),
          onSlope(-10, -14, -6, 5.4, 4),
        ],
        [star('star', 7, 2.4)],
      ),
    rules: { ...rules([], ['wood', 'rubber'], { roles: ['fan', 'trampoline'], fixed: true }), area: { minX: -2.9, minY: 0, maxX: 2.9, maxY: 2.6 } },
    hint: 'A fan that blows upwards will hold a light ball up as it crosses. A trampoline at the bottom would throw it back up instead.',
    solutions: [
      { name: 'two fans blowing upwards', build: pieces(() => [special(fixed(box([-2.6, 0.02], [-0.2, 0.5], 'wood')), 'fan', { dir: 1 }), special(fixed(box([0.2, 0.02], [2.6, 0.5], 'wood')), 'fan', { dir: 1 })]) },
      { name: 'a trampoline in the gap', build: pieces(() => [special(fixed(box([-2.6, 0.02], [2.6, 0.3], 'rubber')), 'trampoline')]) },
    ],
  },
  {
    id: 'w6-03',
    world: 6,
    number: 37,
    title: 'Steady Now',
    goal: 'The beam tips as soon as the ball rolls onto it. Make it hold still so the ball can cross.',
    scene: () =>
      scene(
        [
          land('west', [[-14, -2], [-4, -2], [-4, 3], [-7, 3], [-14, 6]]),
          land('pillar', [[-0.5, -2], [0.5, -2], [0.5, 2.6], [-0.5, 2.6]]),
          land('east', [[4, -2], [14, -2], [14, 3], [4, 3]]),
          { ...cargo('beam', 0, 2.92, 3.85, 0.1), color: SCENERY },
          onSlope(-11, -14, -7, 6, 3),
        ],
        [star('star', 8, 3.4)],
        [{ id: 'pivot', type: 'revolute', a: 'beam', b: 'pillar', anchor: [0, 2.7], locked: true }],
      ),
    rules: rules(['weld', 'pin'], ['wood', 'stone']),
    hint: 'One pin lets a thing turn. Glue does not; nor do two pins in different places.',
    solutions: [
      {
        name: 'glue the beam to its pillar',
        build: pieces(() => {
          glue('beam', 'pillar', [0.3, 2.7]);
          return [];
        }),
      },
      {
        name: 'a second pin, on the page',
        build: pieces(() => {
          pin('beam', null, [-3, 2.92]);
          return [];
        }),
      },
    ],
  },
  {
    id: 'w6-04',
    world: 6,
    number: 38,
    title: 'Thermal',
    goal: 'Lift the ball up to the star.',
    scene: () =>
      scene(
        [land('island', [[-6, -2], [6, -2], [6, 0], [-6, 0]]), land('cup-left', [[-0.9, 0], [-0.6, 0], [-0.6, 0.5], [-0.9, 0.5]]), land('cup-right', [[0.6, 0], [0.9, 0], [0.9, 0.5], [0.6, 0.5]]), ball(0, 0.31)],
        [star('star', 0, 4.6)],
      ),
    rules: rules(['weld', 'slider'], ['wood', 'foam'], { roles: ['thruster'] }),
    hint: 'A thruster lifts only if it is lighter than its own push, and foam is very light. Or lay a slider track straight up from the ball and set it to Push.',
    solutions: [
      {
        name: 'a foam thruster glued on top',
        build: pieces(() => {
          const engine = special(box([-0.45, 0.55], [0.45, 1.25], 'foam'), 'thruster', { dir: 1 });
          glue(engine, BALL, [0, 0.58]);
          return [engine];
        }),
      },
      {
        name: 'a slider track straight up, set to push',
        build: pieces(() => {
          slider(BALL, [0, 0.31], null, [0, 4.4], { speed: 2 });
          return [];
        }),
      },
    ],
  },
  {
    id: 'w6-05',
    world: 6,
    number: 39,
    title: 'Sky Ferry',
    goal: 'Carry the ball in its basket across to the far island.',
    scene: () =>
      scene(
        [land('west', [[-14, -2], [-5, -2], [-5, 3], [-14, 3]]), land('east', [[5, -2], [14, -2], [14, 1], [5, 1]]), basket('basket', -4.2, 3.1), ball(-4.2, 3.5)],
        [zone('far-side', BALL, 5.2, 1, 12, 5)],
      ),
    rules: rules(['slider'], ['wood', 'stone']),
    hint: 'A slider is a track through the air. Laid sloping down it is a zip-line; laid level it needs to be set to Push.',
    solutions: [
      {
        name: 'a zip-line sloping down',
        build: pieces(() => {
          slider('basket', [-4.2, 3.1], null, [7.5, 1.5]);
          return [];
        }),
      },
      {
        name: 'a level cable, set to push',
        build: pieces(() => {
          slider('basket', [-4.2, 3.2], null, [7.5, 3.2], { speed: 2 });
          return [];
        }),
      },
    ],
  },
];
