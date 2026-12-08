import { DRAW_TOOLS, type ToolId } from '../core/settings';
import type { BodyDef, JointDef, Role } from '../scene/schema';
import { ball, box, cargo, disc, fixed, gear, land, motor, onSlope, pieces, plank, pulley, scene, slab, slider, special, star, zone, type LevelDef } from './kit';

const rules = (parts: ToolId[], materials: string[], more: { roles?: Role[]; fixed?: boolean } = {}) => ({ tools: [...DRAW_TOOLS, ...parts], materials, ...more });
const SCENERY = '#c9803d';
const METAL = '#7d8894';

/** A piece of the level's own machinery: it moves, but the player cannot change it. */
const part = (id: string, shape: BodyDef['shapes'][number], x: number, y: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material: 'wood', color: SCENERY, locked: true, shapes: [shape], pose: { x, y, angle: 0 }, ...rest });
const sceneryGear = (id: string, x: number, y: number, r: number): BodyDef => part(id, { type: 'circle', r }, x, y, { material: 'steel', color: METAL, props: { role: 'gear' } });
const axle = (id: string, a: string, at: [number, number], speed?: number): JointDef => ({ id, type: 'revolute', a, b: null, anchor: at, locked: true, ...(speed === undefined ? {} : { params: { motor: true, motorSpeed: speed, maxTorque: 80 } }) });
/** A clock on the wall that turns a signal on a set time after Play. */
const clock = (id: string, x: number, y: number, signal: number, seconds: number): BodyDef => ({ id, kind: 'decor', material: 'wood', locked: true, shapes: [{ type: 'box', hw: 0.3, hh: 0.3 }], pose: { x, y, angle: 0 }, props: { role: 'timer', signal, seconds } });
const hatch = (id: string, x: number, y: number, hw: number, signal: number): BodyDef => part(id, { type: 'box', hw, hh: 0.1 }, x, y, { props: { role: 'trapdoor', signal } });

/**
 * World 4: Contraption Factory. Conveyors, gears, lifts, and one thing setting off the next.
 */
export const WORLD4: LevelDef[] = [
  {
    id: 'w4-01',
    world: 4,
    number: 25,
    title: 'Belt Up',
    goal: 'Get the crate into the loading bay at the far end of the floor.',
    scene: () =>
      scene(
        [
          slab('floor', -14, 14, 0),
          // The crate waits on a hatch that a clock opens one second after Play.
          land('shelf-left', [[-11, 2.4], [-9.1, 2.4], [-9.1, 2.6], [-11, 2.6]]),
          land('shelf-right', [[-6.9, 2.4], [-5, 2.4], [-5, 2.6], [-6.9, 2.6]]),
          hatch('hatch', -8, 2.5, 1.05, 0),
          clock('clock', -8, 5.2, 0, 1),
          cargo('crate', -8, 3.05, 0.45, 0.45),
          land('stop', [[9.6, 0], [10.4, 0], [10.4, 2.2], [9.6, 2.2]]),
        ],
        [zone('bay', 'crate', 6, 0, 9.6, 2.2, { seconds: 1, maxSpeed: 0.3 })],
      ),
    rules: rules([], ['wood', 'rubber', 'ice'], { roles: ['conveyor'], fixed: true }),
    hint: 'The crate drops when the clock opens the hatch. A fixed drawing can be a conveyor belt: look under Special.',
    solutions: [
      { name: 'a conveyor belt along the floor', build: pieces(() => [special(fixed(box([-10, 0.02], [9, 0.3], 'rubber')), 'conveyor', { dir: 0 })]) },
      { name: 'a long slide of ice', build: pieces(() => [fixed(plank([-10.2, 1.3], [6.4, 0.25], 'ice', 0.2))]) },
    ],
  },
  {
    id: 'w4-02',
    world: 4,
    number: 26,
    title: 'Gate Keeper',
    goal: 'Raise the gate so the ball can roll down to the star.',
    scene: () =>
      scene(
        [
          slab('floor', -14, 14, 0),
          land('hill', [[-14, 0], [2, 0], [-14, 4]]),
          onSlope(-7.2, -14, 2, 4, 0),
          // The gate slides up and down in its track, and hangs by a rope from the rim of the big gear.
          part('gate', { type: 'box', hw: 0.12, hh: 0.8 }, -6, 2.88, { material: 'stone', color: '#8f8a80' }),
          sceneryGear('drum', -6, 8.5, 1.5),
          sceneryGear('drive', -2, 8.5, 0.5),
        ],
        [star('star', 6, 0.4)],
        [
          { id: 'track', type: 'slider', a: 'gate', b: null, anchor: [-6, 2.88], anchorB: [-6, 6.1], locked: true },
          axle('drum-axle', 'drum', [-6, 8.5]),
          axle('drive-axle', 'drive', [-2, 8.5], 3),
          { id: 'cable', type: 'rope', a: 'gate', b: 'drum', anchor: [-6, 3.68], anchorB: [-6, 7], locked: true },
        ],
      ),
    rules: rules(['gear', 'motor'], ['wood', 'steel']),
    hint: 'The little gear is turning, but it does not reach the big one. A gear between them would pass the turning on.',
    solutions: [
      { name: 'a gear between the two', build: pieces(() => [gear([-3.5, 8.5], 1, null, 'steel')]) },
      {
        name: 'a motor of your own on the big gear',
        build: pieces(() => {
          motor('drum', null, [-6, 8.5], 2.5);
          return [];
        }),
      },
    ],
  },
  {
    id: 'w4-03',
    world: 4,
    number: 27,
    title: 'Knock Knock',
    goal: 'The switch under the roof opens the hatch. Set it off so the ball drops onto the star.',
    scene: () =>
      scene(
        [
          slab('floor', -14, 14, 0),
          land('shelf-left', [[-12, 5.4], [-10.1, 5.4], [-10.1, 5.6], [-12, 5.6]]),
          land('shelf-right', [[-7.9, 5.4], [-6, 5.4], [-6, 5.6], [-7.9, 5.6]]),
          hatch('hatch', -9, 5.5, 1.05, 0),
          ball(-9, 5.92),
          land('slope', [[-3, 0], [5, 0], [-3, 3]]),
          // The switch sits where nothing can be dropped on it from above.
          land('roof', [[6.5, 1.5], [11.5, 1.5], [11.5, 1.9], [6.5, 1.9]]),
          land('post', [[11.1, 0], [11.5, 0], [11.5, 1.5], [11.1, 1.5]]),
          { id: 'switch', kind: 'fixed', material: 'steel', locked: true, shapes: [{ type: 'box', hw: 0.6, hh: 0.1 }], pose: { x: 9.5, y: 0.1, angle: 0 }, props: { role: 'switch', signal: 0 } },
        ],
        [star('star', -9, 2.6)],
      ),
    rules: { ...rules([], ['wood', 'stone', 'ice']), area: { minX: -4, minY: 0, maxX: 5, maxY: 6 } },
    hint: 'Anything that moves will press the switch if it gets there. The slope inside the dashed box is a good place to start something off.',
    solutions: [
      { name: 'a stone wheel that rolls down the slope', build: pieces(() => [disc([-1.5, 2.95], 0.5, 'stone')]) },
      { name: 'a block of ice that slides', build: pieces(() => [box([-2.2, 2.75], [-1.4, 3.25], 'ice')]) },
    ],
  },
  {
    id: 'w4-04',
    world: 4,
    number: 28,
    title: 'Going Up',
    goal: 'Lift the crate up to the dock.',
    scene: () =>
      scene(
        [
          slab('floor', -14, 14, 0),
          land('dock', [[2, 0], [14, 0], [14, 3], [2, 3]]),
          land('back', [[-1.9, 0], [-1.5, 0], [-1.5, 1.2], [-1.9, 1.2]]),
          // The lift leans a little towards the dock, so the crate slides off at the top.
          part('lift', { type: 'box', hw: 1.5, hh: 0.12 }, 0.35, 0.34, { material: 'ice', color: '#9ccfe3', pose: { x: 0.35, y: 0.34, angle: -0.07 } }),
          cargo('crate', 0.3, 0.9, 0.4, 0.4, -0.07),
        ],
        [zone('dock-top', 'crate', 2.1, 3, 8, 5, { seconds: 1, maxSpeed: 0.3 })],
        [{ id: 'track', type: 'slider', a: 'lift', b: null, anchor: [0.35, 0.34], anchorB: [0.35, 3.45], locked: true }],
      ),
    rules: rules(['pulley', 'slider'], ['wood', 'stone']),
    hint: 'The lift runs in a track but nothing pushes it. Something heavy on the other end of a pulley rope would pull it up.',
    solutions: [
      {
        name: 'a pulley and a stone counterweight',
        build: pieces(() => {
          const weight = box([-4.6, 5], [-3.4, 6.2], 'stone');
          pulley('lift', [0.35, 0.46], [-4, 9], weight, [-4, 6.1]);
          return [weight];
        }),
      },
      {
        name: 'a slider of your own, set to push',
        build: pieces(() => {
          slider('lift', [-0.6, 0.4], null, [-0.6, 3.5], { speed: 1 });
          return [];
        }),
      },
    ],
  },
  {
    id: 'w4-05',
    world: 4,
    number: 29,
    title: 'Over the Wall',
    goal: 'The belt drops the crate short of the wall. Get it over and into the bay.',
    scene: () =>
      scene(
        [
          slab('floor', -14, 14, 0),
          { id: 'belt', kind: 'fixed', material: 'rubber', locked: true, shapes: [{ type: 'box', hw: 3.2, hh: 0.14 }], pose: { x: -9.6, y: 3, angle: 0 }, props: { role: 'conveyor', dir: 0 } },
          cargo('crate', -11.5, 3.6, 0.45, 0.45),
          land('wall', [[2.6, 0], [3.4, 0], [3.4, 1.6], [2.6, 1.6]]),
          land('stop', [[12.4, 0], [13.2, 0], [13.2, 3], [12.4, 3]]),
        ],
        [zone('bay', 'crate', 7.5, 0, 12.4, 3, { seconds: 1, maxSpeed: 0.3 })],
      ),
    rules: rules([], ['wood', 'rubber', 'ice'], { roles: ['conveyor'], fixed: true }),
    hint: 'A conveyor belt can run uphill. So can a slide run gently downhill a very long way, if it starts high enough.',
    solutions: [
      { name: 'a second belt up and over the wall', build: pieces(() => [special(fixed(plank([-6.2, 0.2], [8.6, 2.9], 'rubber', 0.24)), 'conveyor', { dir: 0 })]) },
      { name: 'an ice slide from the end of the first belt', build: pieces(() => [fixed(plank([-6.1, 2.5], [8.4, 1.9], 'ice', 0.2))]) },
    ],
  },
];
