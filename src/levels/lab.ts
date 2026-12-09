import { emptyScene, type BodyDef, type JointDef, type SceneDoc, type ShapeDef, type Vec } from '../scene/schema';
import { ground } from './engine-test';

/** What can be drawn over the page to measure a run. */
export interface Measure {
  /** An arrow on every moving thing: which way it is going and how fast. */
  velocity: boolean;
  /** A mark at every moving thing's centre of mass, its balance point. */
  centre: boolean;
  /** The path the followed thing has taken. */
  trace: boolean;
  /** Speed and height of the followed thing against time. */
  graph: boolean;
}
export const noMeasure = (): Measure => ({ velocity: false, centre: false, trace: false, graph: false });

/** Gravities on offer, in m/s² downwards, and steady winds (negative blows left). */
export const GRAVITIES = [
  { g: 0, label: 'None' },
  { g: 1.6, label: 'Moon' },
  { g: 9.8, label: 'Earth' },
  { g: 24, label: 'Giant' },
] as const;
/** Page temperatures on offer, in degrees Fahrenheit. Ice melts above 32. */
export const TEMPERATURES = [
  { t: 20, name: 'Freezing' },
  { t: 45, name: 'Cold' },
  { t: 66, name: 'Room' },
  { t: 90, name: 'Warm' },
  { t: 120, name: 'Hot' },
] as const;
export const WINDS = [
  { wind: -2, label: '←←', name: 'Strong wind to the left' },
  { wind: -1, label: '←', name: 'Breeze to the left' },
  { wind: 0, label: 'Calm', name: 'Still air' },
  { wind: 1, label: '→', name: 'Breeze to the right' },
  { wind: 2, label: '→→', name: 'Strong wind to the right' },
] as const;

/**
 * A prepared scene with a question to answer by pressing Play. Everything in it is an ordinary
 * object: the point is to change things and run it again.
 */
export interface Experiment {
  id: string;
  name: string;
  question: string;
  /** Things to change and try. */
  tries: string[];
  /** What is going on, in plain words. Shown when asked for. */
  why: string;
  build(): SceneDoc;
  measure: Partial<Measure>;
  /** The object the trail and the graph are about. */
  follow?: string;
}

export const body = (id: string, kind: BodyDef['kind'], material: string, shape: ShapeDef, x: number, y: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind, material, shapes: [shape], pose: { x, y, angle: 0 }, ...rest });
export const ball = (id: string, material: string, x: number, y: number, r = 0.3): BodyDef => body(id, 'dynamic', material, { type: 'circle', r }, x, y);
export const block = (id: string, material: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => body(id, 'dynamic', material, { type: 'box', hw, hh }, x, y, rest);
export const wall = (id: string, material: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => block(id, material, x, y, hw, hh, { kind: 'fixed', ...rest });

export function page(bodies: BodyDef[], joints: JointDef[] = [], world: Partial<SceneDoc['world']> = {}): SceneDoc {
  const doc = emptyScene();
  doc.world = { ...doc.world, ...world };
  doc.bodies = [{ ...ground('ground', -13, 13, 0), locked: true }, ...bodies];
  doc.joints = joints;
  return doc;
}

/** The slope of the three little ramps in the friction experiment: 1.8 m down over 3 m along. */
const RAMP: Vec[] = [[0, 0], [3, 0], [0, 1.8]];
const RAMP_ANGLE = Math.atan2(-1.8, 3);
/** A block lying on a ramp whose foot is at x. */
function onRamp(id: string, material: string, x: number): BodyDef[] {
  const along = 0.7;
  const up = 0.21;
  const cx = Math.cos(RAMP_ANGLE) * along - Math.sin(RAMP_ANGLE) * up;
  const cy = 1.8 + Math.sin(RAMP_ANGLE) * along + Math.cos(RAMP_ANGLE) * up;
  return [
    body(`${id}-ramp`, 'fixed', 'wood', { type: 'polygon', points: RAMP }, x, 0),
    block(id, material, x + cx, cy, 0.35, 0.2, { pose: { x: x + cx, y: cy, angle: RAMP_ANGLE } }),
  ];
}

/** A steel bob on a rope of the given length, pulled 25° to the left of where it hangs. */
function pendulum(id: string, x: number, top: number, length: number): { bob: BodyDef; rope: JointDef } {
  const a = (25 * Math.PI) / 180;
  const at: Vec = [x - length * Math.sin(a), top - length * Math.cos(a)];
  return { bob: ball(id, 'steel', at[0], at[1]), rope: { id: `${id}-rope`, type: 'rope', a: id, b: null, anchor: at, anchorB: [x, top] } };
}

export const PENDULUM_LENGTHS = [1.5, 6] as const;

export const EXPERIMENTS: Experiment[] = [
  {
    id: 'drop',
    name: 'Heavy and light',
    question: 'Three balls are let go together. Which lands first: steel, wood or foam?',
    tries: ['Change a ball to another material and drop them again.', 'Turn on a strong wind and see which ball it carries off.', 'Switch gravity to Moon.'],
    why: 'Gravity speeds up everything at the same rate, so they land together. A heavy ball is pulled harder, but it is also harder to get moving, and the two cancel exactly. On this page still air does not slow anything; moving air does, which is why wind sorts them out.',
    measure: { velocity: true },
    follow: 'x-steel',
    build: () => page([ball('x-steel', 'steel', -2, 7, 0.35), ball('x-wood', 'wood', 0, 7, 0.35), ball('x-foam', 'foam', 2, 7, 0.35)]),
  },
  {
    id: 'ramp',
    name: 'Slippery and grippy',
    question: 'Three blocks sit on the same slope: ice, wood and rubber. Which ones slide?',
    tries: ['Swap the materials around.', 'Tilt a ramp more steeply with Select and try the rubber block again.', 'Make a ramp out of ice.'],
    why: 'Friction is the grip between two surfaces. Ice has almost none, so it slides away. Wood on wood grips a little, so it creeps. Rubber grips so well that this slope is not steep enough to move it.',
    measure: { velocity: true },
    follow: 'x-ice',
    // The ice is on the last ramp, so that it and its meltwater run off away from the other two.
    build: () => page([...onRamp('x-rubber', 'rubber', -9), ...onRamp('x-wood', 'wood', -3), ...onRamp('x-ice', 'ice', 3)]),
  },
  {
    id: 'bounce',
    name: 'Bouncing',
    question: 'Which ball bounces highest, and which hardly bounces at all?',
    tries: ['Count the bounces of the rubber ball.', 'Put a trampoline (Objects, on the toolbar) under the wooden ball.', 'Follow a different ball and compare the graphs.'],
    why: 'When a ball lands it squashes and springs back. Rubber gives back most of the energy it landed with. Hard steel springs back well too, which is why ball bearings bounce. Wood and foam soak most of it up. Each bounce is lower than the last because some energy is lost every time.',
    measure: { trace: true, graph: true },
    follow: 'x-rubber',
    build: () => page([ball('x-rubber', 'rubber', -3, 6), ball('x-foam', 'foam', -1, 6), ball('x-wood', 'wood', 1, 6), ball('x-steel', 'steel', 3, 6)]),
  },
  {
    id: 'pendulum',
    name: 'Pendulums',
    question: 'One rope is four times as long as the other. Which bob swings back first, and by how much?',
    tries: ['Change a bob from steel to wood. Does it swing any faster?', 'Switch gravity to Moon and time a swing.', 'Read the time of one swing off the graph.'],
    why: 'The time of a swing depends on the length of the rope and on gravity, and on nothing else: not the weight of the bob, and hardly on how far it is pulled back. Four times the length takes twice the time.',
    measure: { trace: true, graph: true },
    follow: 'x-long',
    build: () => {
      const short = pendulum('x-short', -5, 9, PENDULUM_LENGTHS[0]);
      const long = pendulum('x-long', 3, 9, PENDULUM_LENGTHS[1]);
      return page([short.bob, long.bob], [short.rope, long.rope]);
    },
  },
  {
    id: 'balance',
    name: 'Balance point',
    question: 'A heavy block and a light block sit on a hanging beam. Will it stay level?',
    tries: ['Move the light block one step nearer the middle.', 'Swap the two blocks over.', 'Find where a wooden block must sit to balance the steel one.'],
    why: 'A weight far from the pivot turns the beam as much as a bigger weight close in. The steel block is three times as heavy as the stone one and a third as far out, so the two turning effects are equal and the beam stays level.',
    measure: { centre: true },
    build: () =>
      page(
        [
          body('x-frame', 'decor', 'stone', { type: 'polygon', points: [[-0.9, 0], [0.9, 0], [0, 1.75]] }, 0, 0),
          { id: 'x-beam', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 4, hh: 0.1 }, { type: 'box', hw: 0.08, hh: 0.25, c: [0, 0.25] }], pose: { x: 0, y: 1.2, angle: 0 } },
          block('x-heavy', 'steel', -1, 1.55, 0.25, 0.25),
          block('x-light', 'stone', 3, 1.55, 0.25, 0.25),
        ],
        [{ id: 'x-pivot', type: 'revolute', a: 'x-beam', b: null, anchor: [0, 1.6] }],
      ),
  },
  {
    id: 'float',
    name: 'Float or sink',
    question: 'Five blocks fall into a tank of water. Which float and which sink?',
    tries: ['Which floating block rides highest in the water?', 'Draw a wooden boat and load it with stone until it sinks.', 'Glue a foam block to the steel one. Does it float now?'],
    why: 'Water pushes up on anything in it with the weight of the water pushed aside. A block lighter than the same amount of water floats, with just enough of itself under to match its weight. A heavier one sinks, but more slowly than it falls in air.',
    measure: {},
    build: () =>
      page([
        wall('x-left', 'stone', -5.2, 1.75, 0.2, 1.75),
        wall('x-right', 'stone', 5.2, 1.75, 0.2, 1.75),
        wall('x-water', 'ice', 0, 1.5, 5, 1.5, { props: { role: 'water' } }),
        ...(['foam', 'wood', 'ice', 'stone', 'steel'] as const).map((m, i) => block(`x-${m}`, m, -3.6 + i * 1.8, 4.4, 0.4, 0.4)),
      ]),
  },
  {
    id: 'magnet',
    name: 'Magnets',
    question: 'A magnet sits between steel balls and wooden balls. Which will come to it?',
    tries: ['How far away can a steel ball start and still be pulled in?', 'Change a wooden ball to steel.', 'Make the magnet a moving object and watch it and a steel block meet.'],
    why: 'A magnet pulls on steel and iron but not on wood, stone or rubber. The pull is strong close up and fades quickly with distance, so a ball far enough away is left alone.',
    measure: { velocity: true },
    build: () =>
      page([
        wall('x-magnet', 'steel', 0, 0.35, 0.35, 0.35, { color: '#d2553f', props: { role: 'magnet' } }),
        ball('x-steel1', 'steel', -2.4, 0.2, 0.2),
        ball('x-steel2', 'steel', -3.6, 0.2, 0.2),
        ball('x-wood1', 'wood', 2.4, 0.2, 0.2),
        ball('x-wood2', 'wood', 3.6, 0.2, 0.2),
      ]),
  },
  {
    id: 'wind',
    name: 'Wind',
    question: 'A strong wind blows to the right. Which of these does it carry furthest?',
    tries: ['Turn the wind round.', 'Draw a wall to shelter the foam ball. (Wind here goes through walls. Does that look right to you?)', 'Put a fan (Objects, on the toolbar) blowing against the wind.'],
    why: 'Moving air pushes on the size of a thing, not on its weight. The foam ball and the steel ball are the same size, so the wind pushes them equally hard, but the foam ball is so light that the same push sends it flying, while the steel one is so heavy that it only creeps.',
    measure: { velocity: true },
    follow: 'x-foam',
    build: () =>
      page([wall('x-stop', 'stone', 12.6, 1, 0.3, 1), block('x-stone', 'stone', -10, 0.4, 0.4, 0.4), ball('x-steel', 'steel', -8, 0.3), ball('x-wood', 'wood', -6, 0.3), ball('x-foam', 'foam', -4, 0.3)], [], { wind: 2 }),
  },
  {
    id: 'rocket',
    name: 'Thrust',
    question: 'Two sleds have the same thruster. One carries wood, the other stone. Which wins?',
    tries: ['Glue a second thruster to the stone sled.', 'Follow the stone sled and compare the graphs.', 'Turn a thruster to point upwards.'],
    why: 'The same push speeds up a light thing more than a heavy one. The stone sled is more than three times as heavy as the wooden one, so the same thrust gets it going less than a third as quickly.',
    measure: { graph: true, velocity: true },
    follow: 'x-light',
    build: () => {
      const sled = (id: string, material: string, y: number): { bodies: BodyDef[]; joint: JointDef } => ({
        bodies: [block(`${id}-thruster`, 'wood', -11.2, y + 0.2, 0.3, 0.2, { color: '#d2553f', props: { role: 'thruster', dir: 0 } }), block(id, material, -10.4, y + 0.3, 0.5, 0.3)],
        joint: { id: `${id}-glue`, type: 'weld', a: `${id}-thruster`, b: id, anchor: [-10.9, y + 0.2] },
      });
      const light = sled('x-light', 'wood', 3.1);
      const heavy = sled('x-heavy', 'stone', 0.2);
      // The tracks are kept cold: this experiment is about thrust, not about melting.
      return page([wall('x-track1', 'ice', 0, 0.1, 12.5, 0.1, { props: { cold: true } }), wall('x-track2', 'ice', 0, 3, 12.5, 0.1, { props: { cold: true } }), ...light.bodies, ...heavy.bodies], [light.joint, heavy.joint]);
    },
  },
  {
    id: 'moon',
    name: 'Gravity',
    question: 'A launcher throws the ball. How far would the same throw go on the Moon?',
    tries: ['Switch gravity to Moon, then to Giant. (Press “Show everything” if the ball leaves the page.)', 'Turn the launcher to a flatter angle.', 'Switch gravity off altogether.'],
    why: 'The launcher always throws at the same speed. Gravity is what bends the path back down: weak gravity takes much longer to do it, so the ball goes much higher and further. With no gravity it never comes back at all.',
    measure: { trace: true, velocity: true },
    follow: 'x-ball',
    build: () =>
      page([
        wall('x-launcher', 'rubber', -10, 0.5, 0.6, 0.15, { pose: { x: -10, y: 0.5, angle: (70 * Math.PI) / 180 }, props: { role: 'launcher', dir: 0 } }),
        ball('x-ball', 'wood', -10.25, 1.6),
      ]),
  },
  {
    id: 'orbit',
    name: 'Orbits',
    question: 'Out in space, a ball is thrown sideways past a planet. Does it fall in, fly off, or neither?',
    tries: ['Select the little launcher and set it to Medium, then to Hard.', 'Make the planet bigger with Select and its corner handles.', 'Give the planet a moon of its own: a second ball and launcher further out.'],
    why: 'The planet pulls the ball towards it all the time, so the ball is always falling. But it is also moving sideways so fast that by the time it has fallen a little, the ground has curved away beneath it. Falling round and round without ever landing is an orbit. Thrown harder, it escapes; thrown more gently, it comes down.',
    measure: { trace: true, velocity: true },
    follow: 'x-moon',
    build: () => {
      const doc = page([
        body('x-planet', 'fixed', 'stone', { type: 'circle', r: 2 }, 0, 5, { color: '#4a8fc7', props: { role: 'planet' } }),
        { ...ball('x-moon', 'wood', 0, 9.4, 0.25), props: { bullet: true } },
        // The launcher gives the ball its sideways speed, then falls away to the planet.
        body('x-launcher', 'dynamic', 'foam', { type: 'box', hw: 0.12, hh: 0.12 }, 0.35, 9.4, { color: '#d2553f', props: { role: 'launcher', dir: 2, kick: 3 } }),
      ], [], { gravity: [0, 0] });
      // Nothing to stand on in space.
      doc.bodies = doc.bodies.filter((b) => b.id !== 'ground');
      return doc;
    },
  },
  {
    id: 'melt',
    name: 'Melting',
    question: 'Three blocks of ice: one by itself, one beside a heater, one in water. Which is gone first, and which lasts longest?',
    tries: ['Change the page’s temperature to Freezing. What still melts?', 'Move the heater further from its block.', 'Watch where the water goes. What happens to a ball that rolls through a puddle?'],
    why: 'Ice melts when heat flows into it. In a room that heat comes slowly from the air. Water carries heat into ice much faster than air does, and a heater faster still. Below freezing no heat flows in at all, unless a heater is near. The ice does not vanish: it turns into the same amount of water.',
    measure: {},
    build: () =>
      page([
        block('x-alone', 'ice', -8, 0.4, 0.4, 0.4),
        block('x-heated', 'ice', -2, 0.4, 0.4, 0.4),
        // A stop, or the block would skate away from the heater on its own meltwater.
        wall('x-stop', 'stone', -2.6, 0.2, 0.15, 0.2),
        wall('x-heater', 'steel', -1.1, 0.5, 0.3, 0.5, { color: '#d2553f', props: { role: 'heater' } }),
        wall('x-left', 'stone', 4.3, 1, 0.2, 1),
        wall('x-right', 'stone', 9.7, 1, 0.2, 1),
        wall('x-water', 'ice', 7, 0.75, 2.5, 0.75, { props: { role: 'water' } }),
        block('x-wet', 'ice', 7, 2.2, 0.4, 0.4),
      ]),
  },
  {
    id: 'fire',
    name: 'What burns?',
    question: 'Six blocks stand on a shelf over a long heater, all the same distance from it. Which catch fire, and which never will?',
    tries: ['Put the rubber block right down on the heater.', 'Stand a row of cardboard blocks close together and light one end.', 'Draw a pool of water (Special list) and push a burning block into it.'],
    why: 'A thing catches fire when it gets hot enough, and how hot is enough depends on what it is made of. Foam and cardboard catch easily, wood needs more heat, and rubber more still: up on the shelf it never gets there. Stone and steel do not burn at all. A burning thing is hot itself, which is how fire spreads from one thing to the next. Water takes the heat away and puts it out.',
    measure: {},
    build: () =>
      page([
        wall('x-heater', 'steel', 0, 0.15, 5, 0.15, { color: '#d2553f', props: { role: 'heater' } }),
        wall('x-shelf', 'steel', 0, 0.8, 5, 0.05),
        ...(['foam', 'cardboard', 'wood', 'stone', 'rubber', 'steel'] as const).map((m, i) => block(`x-${m}`, m, -4 + i * 1.6, 1.15, 0.3, 0.3)),
      ]),
  },
  {
    id: 'flow',
    name: 'Flowing water',
    question: 'All the water starts on the left of the wall, and there is a gap under it. Where will the water be when it stops moving?',
    tries: ['Drop a stone block into one side. What happens to the level on the other?', 'Put a tap (Objects, on the toolbar) over the right-hand side and watch both sides.', 'Float a wooden block on it, then change it to steel.'],
    why: 'Water runs downhill until there is no downhill left: until its surface is level. The two sides are joined under the wall, so deeper water on one side pushes through until both are the same depth. That is why the sea is level, and why water in a bent tube stands equally high in both arms.',
    measure: {},
    build: () =>
      page([
        wall('x-left', 'stone', -3.2, 1.5, 0.2, 1.5),
        wall('x-right', 'stone', 3.2, 1.5, 0.2, 1.5),
        wall('x-wall', 'stone', 0, 1.95, 0.15, 1.5),
        wall('x-water', 'ice', -1.6, 1.2, 1.3, 1, { props: { role: 'liquid' } }),
        block('x-boat', 'wood', -1.6, 2.6, 0.4, 0.2),
      ]),
  },
];

export const experiment = (id: string): Experiment | undefined => EXPERIMENTS.find((e) => e.id === id);
/** The id under which running an experiment is remembered. */
export const labRecord = (id: string): string => `lab-${id}`;
