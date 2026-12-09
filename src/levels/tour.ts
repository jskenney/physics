import type { Level } from '../explain/explain';
import type { BodyDef, JointDef, SceneDoc } from '../scene/schema';
import { ball, block, experiment, page, wall, type Measure } from './lab';

/**
 * The Physics Tour: a set of short lessons, each a demonstration that runs in front of the
 * student with the explanation, formulas and graph beside it. Every lesson is written three
 * times over, for three ranges of school grade; the demonstration is the same real simulation
 * for all of them.
 */
export type Grade = 'k3' | 'g48' | 'g912';
export const GRADES: { id: Grade; label: string; about: string; level: Level }[] = [
  { id: 'k3', label: 'Grades K–3', about: 'The big ideas, in plain words', level: 'little' },
  { id: 'g48', label: 'Grades 4–8', about: 'With numbers, units and simple rules', level: 'explorer' },
  { id: 'g912', label: 'Grades 9–12', about: 'The real formulas and how to use them', level: 'master' },
];
export const gradeOf = (id: string | undefined): Grade => (GRADES.some((g) => g.id === id) ? (id as Grade) : 'g48');

export interface LessonText {
  /** The idea, before anything moves. */
  idea: string;
  /** What to look at while it runs. */
  watch: string;
  /** What happened and why, shown once it has run. */
  why: string;
  /** The formulas for this grade, in the notation of explain/math.ts. */
  formulas?: string[];
}

export interface Lesson {
  id: string;
  title: string;
  /** Which part of physics it belongs to. */
  topic: 'Motion' | 'Forces' | 'Energy' | 'Turning' | 'Fluids and heat' | 'Gravity';
  build(): SceneDoc;
  /** The object the explanation, trail and graph are about. */
  follow: string;
  measure: Partial<Measure>;
  /** How long to let it run before the "what happened" part is shown (seconds). */
  after: number;
  text: Record<Grade, LessonText>;
  /** Something to change and try again. */
  try: string;
}

const lab = (id: string) => () => experiment(id)!.build();
const pin = (id: string, a: string, at: [number, number], params?: JointDef['params']): JointDef => ({ id, type: 'revolute', a, b: null, anchor: at, ...(params ? { params } : {}) });
const gear = (id: string, x: number, y: number, r: number): BodyDef => ({ id, kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 }, props: { role: 'gear' } });
const launcher = (id: string, x: number, y: number, angle: number, kick: number): BodyDef => wall(id, 'steel', x, y, 0.3, 0.45, { pose: { x, y, angle }, props: { role: 'launcher', dir: 0, kick } });

export const LESSONS: Lesson[] = [
  {
    id: 'falling',
    title: 'Falling',
    topic: 'Motion',
    build: lab('drop'),
    follow: 'x-steel',
    measure: { graph: true, velocity: true },
    after: 1.6,
    try: 'Change the page’s gravity to Moon (in the Science Lab) and drop them again.',
    text: {
      k3: { idea: 'When you let go of something, it falls. Gravity pulls everything down towards the ground.', watch: 'Three balls: one heavy, one light, one very light. Which lands first?', why: 'They all land together! Gravity makes heavy and light things fall at the same rate. They also go faster and faster the longer they fall.' },
      g48: { idea: 'Gravity speeds up everything that falls by the same amount: 9.8 m/s more every second, whatever it weighs.', watch: 'Watch the speed line on the graph. Is it straight or curved? Do the three balls stay level?', why: 'The speed line is straight: speed grows steadily. Heavy things are pulled harder, but they are also harder to get moving, and the two cancel exactly, so all three fall together.', formulas: ['"speed" = g × "time"', 'g = 9.8 ~m/s²'] },
      g912: { idea: 'In free fall the only force is weight, W = mg. By Newton’s second law a = W/m = g: the mass cancels, so every body has the same acceleration.', watch: 'The speed graph is a straight line of slope g; the height graph is a parabola.', why: 'Constant acceleration gives v = gt and d = ½gt². The balls fall 5 m, which takes √(2d/g) ≈ 1.0 s, whatever their mass. (The simulation adds a little air resistance, so real numbers come out about 1% slow.)', formulas: ['a = {W}/{m} = {m g}/{m} = g', 'v = g t', 'd = ½ g t^2', 't = sqrt{{2 d}/{g}}'] },
    },
  },
  {
    id: 'weight',
    title: 'Weight and what holds things up',
    topic: 'Forces',
    build: () => page([block('x-block', 'stone', 0, 0.4, 0.4, 0.4), block('x-hang', 'stone', 5, 3, 0.4, 0.4)], [{ id: 'x-rope', type: 'rope', a: 'x-hang', b: null, anchor: [5, 3.4], anchorB: [5, 7] }]),
    follow: 'x-block',
    measure: {},
    after: 1,
    try: 'In the Science Lab, draw a second block on top of the first and explain the bottom one.',
    text: {
      k3: { idea: 'Gravity is pulling this block down right now. So why doesn’t it fall through the floor?', watch: 'Look at the two arrows on the block. One points down. One points up.', why: 'The ground pushes up just as hard as gravity pulls down. The two pushes are balanced, so the block stays still. The rope does the same job for the hanging block.' },
      g48: { idea: 'A thing’s weight is the pull of gravity on it, measured in newtons (N). A thing at rest must have something pushing or pulling back equally hard.', watch: 'Compare the size of the down arrow (weight) and the up arrow (the ground).', why: 'They are the same size. Balanced forces mean no change in motion: this is Newton’s first law. Weight depends on mass: every kilogram weighs 9.8 N on Earth.', formulas: ['"weight" = "mass" × g', 'W = 0.42 ~kg × 9.8 ~m/s² = 4.1 ~N'] },
      g912: { idea: 'Weight is the gravitational force W = mg. The surface responds with a normal force N, perpendicular to itself, exactly large enough to prevent penetration.', watch: 'ΣF on the block, and the third-law partner of N: the block pushes down on the ground with the same magnitude.', why: 'ΣF = N − mg = 0, so a = 0. Note that N and W are not a third-law pair (they act on the same body): W pairs with the block’s pull on the Earth, N with the block’s push on the ground. For the hanging block the rope’s tension T plays the role of N.', formulas: ['W = m g', 'ΣF = N − m g = 0', 'N = m g', 'T = m g'] },
    },
  },
  {
    id: 'first-law',
    title: 'Keep on moving',
    topic: 'Motion',
    build: () => page([launcher('x-launcher', -10, 3, 0, 3), ball('x-ball', 'wood', -9.4, 3)], [], { gravity: [0, 0] }),
    follow: 'x-ball',
    measure: { graph: true, trace: true, velocity: true },
    after: 3,
    try: 'Open the Sandbox, set gravity to None and flick things with a launcher.',
    text: {
      k3: { idea: 'This page has no gravity, like deep space. A launcher gives the ball one push. What will the ball do after that?', watch: 'Does the ball slow down? Does it turn?', why: 'It just keeps going, straight, at the same speed! A moving thing only slows down or turns if something pushes it. On Earth, rubbing and air do the slowing.' },
      g48: { idea: 'Newton’s first law: a thing keeps doing what it is doing, staying still or moving in a straight line at a steady speed, unless a force acts on it.', watch: 'After the launcher lets go, look at the speed on the graph and at the list of forces.', why: 'There are no forces, so the speed line is flat. We rarely see this on Earth because friction and air resistance are almost always there, quietly slowing things.', formulas: ['"no force" → "no change in speed or direction"'] },
      g912: { idea: 'Newton’s first law defines an inertial frame: with ΣF = 0, velocity is constant. Rest is just the special case v = 0.', watch: 'Before launch v = 0; the launcher supplies an impulse J; afterwards ΣF = 0 again.', why: 'The impulse changes the momentum once, J = Δp = mΔv. After that a = ΣF/m = 0, so v stays constant and position grows linearly: x = x₀ + vt.', formulas: ['ΣF = 0 → a = 0', 'J = Δp = m Δv', 'x = x_0 + v t'] },
    },
  },
  {
    id: 'second-law',
    title: 'Push and mass',
    topic: 'Forces',
    build: lab('rocket'),
    follow: 'x-light',
    measure: { graph: true, velocity: true },
    after: 2,
    try: 'In the Science Lab, change the heavy sled to foam and race them again.',
    text: {
      k3: { idea: 'Two sleds have the same rocket. One sled is light and one is heavy.', watch: 'Which sled gets going faster?', why: 'The light one! The same push speeds up a light thing more than a heavy thing. That is why it is easier to push an empty cart than a full one.' },
      g48: { idea: 'Newton’s second law: how quickly a thing speeds up depends on the push and on its mass. More push, more speeding up. More mass, less.', watch: 'Both rockets push equally hard. Compare how fast each sled gains speed.', why: 'The heavier sled has about three times the mass, so the same force gives it about a third of the acceleration.', formulas: ['"acceleration" = {"force"}/{"mass"}', 'a = {F}/{m}'] },
      g912: { idea: 'Newton’s second law, ΣF = ma, is a vector equation: the net force sets the acceleration, in the direction of the net force, in inverse proportion to mass.', watch: 'Thrust is the same for both; friction with the ground differs because N = mg differs.', why: 'For each sled a = (F_thrust − f)/m with f = μN = μmg. Read F and f off the explanation and check a against the slope of the speed graph.', formulas: ['ΣF = m a', 'a = {F_thrust − μ m g}/{m}'] },
    },
  },
  {
    id: 'friction',
    title: 'Friction and slopes',
    topic: 'Forces',
    build: lab('ramp'),
    follow: 'x-wood',
    measure: { velocity: true },
    after: 3,
    try: 'In the Science Lab, make the wooden block ice and see whether it still creeps.',
    text: {
      k3: { idea: 'Three blocks sit on a slope: one slippery ice, one wood, one grippy rubber.', watch: 'Which one zooms down? Which one stays put?', why: 'Ice is slippery, so it slides away. Rubber grips, so it stays. The gripping force is called friction. It is why shoes do not slip.' },
      g48: { idea: 'Friction is the grip between two surfaces. It always acts against sliding, and it is stronger for rougher materials and when things are pressed together harder.', watch: 'On a slope, part of gravity pulls a block down along the slope. Does friction manage to hold each block?', why: 'For ice the pull along the slope easily beats friction. For rubber, friction can match the pull, so the block stays. Wood is in between.', formulas: ['"friction limit" = μ × "press"', 'μ_ice = 0.02', 'μ_wood = 0.5', 'μ_rubber = 0.9'] },
      g912: { idea: 'Resolve weight along and across the incline: mg sinθ down the slope, mg cosθ into it. The normal force balances the second; friction opposes the first, up to f_max = μN.', watch: 'Whether tanθ exceeds μ for each block, and the acceleration of those that slide.', why: 'A block stays put while mg sinθ ≤ μ mg cosθ, i.e. tanθ ≤ μ. Otherwise it slides with a = g(sinθ − μ cosθ), independent of mass.', formulas: ['N = m g cos θ', 'f ≤ μ N', '"slides if" tan θ > μ', 'a = g ( sin θ − μ cos θ )'] },
    },
  },
  {
    id: 'collision',
    title: 'Collisions',
    topic: 'Forces',
    build: () => page([launcher('x-launcher', -8, 3, 0, 6), ball('x-ball', 'rubber', -7.4, 3), ball('x-target', 'rubber', -2, 3), ball('x-heavy', 'steel', 3, 3)], [], { gravity: [0, 0] }),
    follow: 'x-ball',
    measure: { graph: true, velocity: true },
    after: 3.5,
    try: 'In the Sandbox, with gravity set to None, roll a small ball at a big one and the other way round.',
    text: {
      k3: { idea: 'A ball is kicked into a second ball just like it. Then that one hits a heavy steel ball.', watch: 'What happens to the first ball when it hits? Who is moving afterwards?', why: 'The first ball almost stops and the second zooms off: it passed its movement on! When things bump, each pushes the other just as hard.' },
      g48: { idea: 'Newton’s third law: when two things push on each other, the pushes are equal and opposite. A moving thing has momentum (mass × speed), and a collision passes momentum from one thing to the other.', watch: 'The first collision is between equal balls. The second is with a much heavier one.', why: 'Between equal balls nearly all the momentum is handed over. The heavy steel ball takes the momentum but, having far more mass, moves away slowly, while the light ball bounces back.', formulas: ['"momentum" = "mass" × "speed"', '"total momentum before" = "total momentum after"'] },
      g912: { idea: 'During a collision the internal forces are a third-law pair, so the impulses are equal and opposite and total momentum is conserved. Kinetic energy is conserved only if the collision is elastic.', watch: 'Under “Just happened”: the impulse J and the coefficient of restitution e for each knock; under “The whole page”: Σp before and after.', why: 'Σp is unchanged by each collision. With e ≈ 0.8 some kinetic energy becomes heat. For equal masses velocities are (nearly) exchanged; for m₂ ≫ m₁ the light ball rebounds.', formulas: ['F_AB = − F_BA', 'm_1 v_1 + m_2 v_2 = m_1 v_1′ + m_2 v_2′', 'e = {v_2′ − v_1′}/{v_1 − v_2}'] },
    },
  },
  {
    id: 'energy',
    title: 'Bouncing and energy',
    topic: 'Energy',
    build: lab('bounce'),
    follow: 'x-rubber',
    measure: { graph: true, trace: true },
    after: 4,
    try: 'In the Science Lab, follow the steel ball instead and compare the graphs.',
    text: {
      k3: { idea: 'Four balls are dropped from the same height. They are made of different stuff.', watch: 'Which ball bounces highest? Does any ball bounce back as high as it started?', why: 'The rubber ball bounces best, but never quite as high as before. Each bounce uses up a little of its “go”, turning it into a tiny bit of heat and sound.' },
      g48: { idea: 'A raised ball has stored (potential) energy. As it falls that becomes movement (kinetic) energy. A bounce gives most of it back, but never all.', watch: 'On the graph, height and speed take turns: when one is big the other is small.', why: 'Energy changes form but is never lost: height → speed → height again. At each bounce some becomes heat and sound, so every bounce is lower.', formulas: ['"height energy" = m × g × h', '"movement energy" = ½ m v^2'] },
      g912: { idea: 'Mechanical energy E = KE + PE is conserved in flight (apart from small drag). Each impact is inelastic: the rebound speed is e times the impact speed.', watch: 'E in the explanation between bounces, and ΔKE at each impact under “Just happened”.', why: 'Since KE ∝ v², each bounce keeps a fraction e² of the energy, and rebound height is h′ = e²h. For rubber e = 0.8, so each bounce reaches 64% of the last.', formulas: ['E = ½ m v^2 + m g h', 'v_impact = sqrt{2 g h}', 'h′ = e^2 h'] },
    },
  },
  {
    id: 'throw',
    title: 'Throwing',
    topic: 'Motion',
    build: lab('moon'),
    follow: 'x-ball',
    measure: { trace: true, velocity: true, graph: true },
    after: 2.5,
    try: 'In the Science Lab, turn the launcher to a flatter angle. Which angle throws furthest?',
    text: {
      k3: { idea: 'A launcher throws a ball up and across.', watch: 'What shape is the path the ball draws in the air?', why: 'It makes a curve like a rainbow. The ball keeps going sideways, while gravity keeps pulling it down, and the two together make the curve.' },
      g48: { idea: 'A thrown thing does two things at once: it keeps moving sideways at a steady speed, and it falls like anything else.', watch: 'Look at the arrow on the ball. Its sideways part hardly changes; its up-and-down part shrinks, flips and grows.', why: 'Sideways there is no force (except a little air), so that speed stays. Vertically gravity takes 9.8 m/s off the upward speed every second. Put together, the path is a parabola.', formulas: ['"sideways speed stays the same"', '"upward speed changes by" g "each second"'] },
      g912: { idea: 'Projectile motion is two independent motions: uniform velocity in x and uniform acceleration −g in y.', watch: 'v_x and v_y in the explanation: v_x is (nearly) constant; v_y falls linearly through zero at the top.', why: 'Eliminating t gives a parabola. For launch speed v₀ at angle θ the range on level ground is v₀² sin2θ / g and the peak height v₀² sin²θ / 2g; range is greatest at 45°.', formulas: ['x = v_0 cos θ × t', 'y = v_0 sin θ × t − ½ g t^2', 'R = {v_0^2 sin 2θ}/{g}', 'H = {v_0^2 sin^2 θ}/{2 g}'] },
    },
  },
  {
    id: 'pendulum',
    title: 'Pendulums',
    topic: 'Energy',
    build: lab('pendulum'),
    follow: 'x-long',
    measure: { graph: true, trace: true },
    after: 5,
    try: 'In the Science Lab, change a bob from steel to wood. Does it swing faster?',
    text: {
      k3: { idea: 'Two balls hang on ropes, like swings. One rope is long, one is short.', watch: 'Which one swings back and forth more quickly?', why: 'The short one! A long swing takes longer for each swing. How heavy the ball is does not matter at all.' },
      g48: { idea: 'A pendulum swings in a steady rhythm. The time for one full swing is called its period.', watch: 'Count swings of each. One rope is four times as long as the other.', why: 'Four times the length gives twice the period. The period depends on the length and on gravity only, not on the mass or (for small swings) on how far it is pulled back. That is why pendulums keep time in clocks.', formulas: ['"longer rope" → "slower swing"', 'T = 2 π sqrt{{L}/{g}}'] },
      g912: { idea: 'For small angles the restoring force is proportional to displacement, so the bob moves in simple harmonic motion with period T = 2π√(L/g).', watch: 'The exchange of KE and PE through each swing, and the rope’s tension, greatest at the bottom.', why: 'T is independent of mass and amplitude (for small angles). At the bottom the tension must both support the weight and supply the centripetal force: T_rope = mg + mv²/L.', formulas: ['T = 2 π sqrt{{L}/{g}}', 'm g h = ½ m v^2', 'T_rope = m g + {m v^2}/{L}'] },
    },
  },
  {
    id: 'spring',
    title: 'Springs',
    topic: 'Forces',
    build: () =>
      page([ball('x-light', 'wood', -3, 4, 0.35), ball('x-heavy', 'steel', 3, 4, 0.35)], [
        { id: 'x-s1', type: 'spring', a: 'x-light', b: null, anchor: [-3, 4], anchorB: [-3, 7] },
        { id: 'x-s2', type: 'spring', a: 'x-heavy', b: null, anchor: [3, 4], anchorB: [3, 7] },
      ]),
    follow: 'x-heavy',
    measure: { graph: true },
    after: 4,
    try: 'In the Sandbox, hang two things on springs and change a spring’s stiffness.',
    text: {
      k3: { idea: 'A light ball and a heavy ball each hang on a spring. The springs are just the same.', watch: 'Which spring stretches more? Which ball bobs more slowly?', why: 'The heavy ball stretches its spring further and bobs more slowly. The more you stretch a spring, the harder it pulls back.' },
      g48: { idea: 'Hooke’s law: a spring pulls back in proportion to how far it is stretched. Stretch it twice as far and it pulls twice as hard.', watch: 'Where each ball settles, and how quickly each one bounces.', why: 'Each ball settles where the spring’s pull equals its weight, so the heavy ball hangs lower. A heavier ball is also slower to turn round, so it bounces more slowly.', formulas: ['"pull" = k × "stretch"', 'k × "stretch" = "weight"'] },
      g912: { idea: 'An ideal spring obeys F = −kx. A mass on a spring is the standard simple harmonic oscillator.', watch: 'The equilibrium stretch x₀ = mg/k of each ball, and the periods.', why: 'About equilibrium the motion is SHM with T = 2π√(m/k), independent of g. The energy stored in the spring is ½kx². These springs are also damped, so the bouncing dies away.', formulas: ['F = − k x', 'x_0 = {m g}/{k}', 'T = 2 π sqrt{{m}/{k}}', 'U = ½ k x^2'] },
    },
  },
  {
    id: 'lever',
    title: 'Levers and balance',
    topic: 'Turning',
    build: lab('balance'),
    follow: 'x-beam',
    measure: { centre: true },
    after: 2,
    try: 'In the Science Lab, drag the small block towards the middle and see which way the beam tips.',
    text: {
      k3: { idea: 'This is a seesaw. A big block sits on one side and a small block on the other.', watch: 'Does the seesaw tip? Look how far from the middle each block sits.', why: 'It balances! The small block sits further from the middle. Far from the middle, a little weight can balance a big one.' },
      g48: { idea: 'A lever turns about a fixed point, the pivot. The turning effect of a push is its force times its distance from the pivot.', watch: 'One block is twice as heavy; the other is twice as far out.', why: 'Force × distance is the same on both sides, so the turning effects cancel and the beam stays level. This is how a small force can lift a big load.', formulas: ['"turning effect" = "force" × "distance"', 'F_1 × d_1 = F_2 × d_2'] },
      g912: { idea: 'Torque τ = r × F measures a force’s tendency to cause rotation. Rotational equilibrium requires Στ = 0 about any axis.', watch: 'The torques in the explanation, their signs, and the lever’s mechanical advantage d₁/d₂.', why: 'With Στ = 0 the angular acceleration α = Στ/I is zero. The pivot’s reaction passes through the axis and so exerts no torque; it carries the sum of the loads and the beam’s weight.', formulas: ['τ = r × F', 'Στ = 0', 'F_1 d_1 = F_2 d_2', 'α = {Στ}/{I}'] },
    },
  },
  {
    id: 'gears',
    title: 'Gears',
    topic: 'Turning',
    build: () => page([gear('x-small', -1.5, 3, 0.6), gear('x-big', 0.3, 3, 1.2)], [pin('x-p1', 'x-small', [-1.5, 3], { motor: true, motorSpeed: 2, maxTorque: 60 }), pin('x-p2', 'x-big', [0.3, 3])]),
    follow: 'x-small',
    measure: {},
    after: 2,
    try: 'In the Sandbox, use the Gear tool to add a third gear touching the big one.',
    text: {
      k3: { idea: 'A motor turns the little gear. Its teeth fit into the teeth of the big gear.', watch: 'Which way does each gear turn? Which turns faster?', why: 'They turn opposite ways, and the big gear turns more slowly. Gears pass turning from one wheel to the next.' },
      g48: { idea: 'Meshed gears must move their teeth at the same speed. A bigger gear has further to go round, so it turns more slowly, but with more turning force.', watch: 'The big gear has twice the radius of the small one.', why: 'The big gear turns half as fast and twice as hard. Gears trade speed for force: that is what a bicycle’s low gear does on a hill.', formulas: ['"big gear": "half the speed, twice the turning force"'] },
      g912: { idea: 'Meshing gears share a common rim speed, so ω₁r₁ = ω₂r₂; neglecting losses, power τω is passed on unchanged.', watch: 'The measured rim speeds of the two gears, and the torques from the motor and from the teeth.', why: 'The speed ratio is the inverse of the radius ratio and the torque ratio is the radius ratio: τ₂/τ₁ = r₂/r₁. Turning steadily, the motor’s torque on the small gear is balanced by the load from the teeth.', formulas: ['ω_1 r_1 = ω_2 r_2', '{τ_2}/{τ_1} = {r_2}/{r_1}', 'P = τ ω'] },
    },
  },
  {
    id: 'floating',
    title: 'Floating and sinking',
    topic: 'Fluids and heat',
    build: lab('float'),
    follow: 'x-wood',
    measure: {},
    after: 4,
    try: 'In the Science Lab, make the stone block bigger or smaller. Does it ever float?',
    text: {
      k3: { idea: 'Blocks made of different stuff are dropped into water.', watch: 'Which ones float on top? Which ones sink to the bottom?', why: 'Foam, wood and ice float. Stone and steel sink. Water pushes up on things. If a thing is lighter than the same amount of water, the water can hold it up.' },
      g48: { idea: 'Water pushes up on anything in it. Whether a thing floats depends on its density: how much mass is packed into its size.', watch: 'How deep each floating block sits. Ice sits lower than wood, and foam hardly dips in.', why: 'A thing floats if it is less dense than water, and it sinks in until it has pushed aside its own weight of water. Size does not matter, only density.', formulas: ['"density" = {"mass"}/{"volume"}', '"floats if density is less than water’s"'] },
      g912: { idea: 'Archimedes’ principle: the buoyant force equals the weight of fluid displaced, F_b = ρ_fluid g V_submerged.', watch: 'For the floating block, F_b in the explanation against its weight; for a sinking one, F_b < W.', why: 'Floating means F_b = W, so ρ_fluid V_sub = ρ_object V and the fraction submerged is ρ_object/ρ_fluid: 0.6 for wood, 0.9 for ice. If ρ_object > ρ_fluid, even full submersion cannot supply enough lift.', formulas: ['F_b = ρ_fluid g V_sub', '{V_sub}/{V} = {ρ_object}/{ρ_fluid}'] },
    },
  },
  {
    id: 'orbit',
    title: 'Orbits',
    topic: 'Gravity',
    build: lab('orbit'),
    follow: 'x-moon',
    measure: { trace: true, velocity: true },
    after: 6,
    try: 'In the Science Lab, change the launcher’s strength: too gentle and it falls in, too hard and it escapes.',
    text: {
      k3: { idea: 'Out in space, a planet pulls things towards it. A ball is thrown sideways past the planet.', watch: 'Does the ball fall onto the planet, fly away, or do something else?', why: 'It goes round and round! The ball is always falling towards the planet, but it is moving sideways so fast that it keeps missing. That is how the Moon goes round the Earth.' },
      g48: { idea: 'Gravity is not just “down”: every planet and star pulls things towards its centre, and the pull gets weaker with distance.', watch: 'The purple arrow (the planet’s pull) always points at the planet, while the ball moves sideways.', why: 'An orbit is a balance between moving sideways and being pulled inwards. Twice as far away, the pull is only a quarter as strong.', formulas: ['"twice as far" → "a quarter of the pull"'] },
      g912: { idea: 'Newton’s law of gravitation: F = GMm/r². In a circular orbit this force provides exactly the centripetal force mv²/r.', watch: 'The speed stays nearly constant while the direction turns; the force is always perpendicular to the velocity, so it does no work.', why: 'Setting GMm/r² = mv²/r gives v = √(GM/r), independent of the satellite’s mass. Slower than this it falls inward on an ellipse; above √2 times it, it escapes.', formulas: ['F = {G M m}/{r^2}', '{G M m}/{r^2} = {m v^2}/{r}', 'v = sqrt{{G M}/{r}}', 'v_escape = sqrt{2} v'] },
    },
  },
  {
    id: 'heat',
    title: 'Heat and melting',
    topic: 'Fluids and heat',
    build: lab('melt'),
    follow: 'x-heated',
    measure: {},
    after: 6,
    try: 'In the Science Lab, set the page to Freezing and see which block still melts.',
    text: {
      k3: { idea: 'Three blocks of ice. One is next to a heater, one is in water, and one is just sitting there.', watch: 'Which block melts away first?', why: 'The one by the heater. Ice melts when it gets warm, and the warmer it is, the faster it melts. The melted ice turns into water.' },
      g48: { idea: 'Ice melts when its surroundings are warmer than its melting point, 32 °F (0 °C). Heat always flows from warmer things to colder ones.', watch: 'The temperature where each block is, shown in the explanation, and how fast each shrinks.', why: 'Near the heater it is far above freezing, so heat pours in fastest there. Water carries heat into ice better than air does, so the block in water comes second.', formulas: ['"melts if" T > 32 ~°F', '"hotter" → "melts faster"'] },
      g912: { idea: 'Melting needs energy: the latent heat of fusion. Heat flows in at a rate that grows with the temperature difference between the surroundings and the ice.', watch: 'T − 32 °F at each block; the rate of melting follows it. (The game uses a simple proportional rule.)', why: 'Heat flow Q/t ∝ ΔT, and melting a mass m takes Q = mL_f, so the melting rate is proportional to ΔT. A real block also melts faster when small, because of its surface-to-volume ratio; this model melts its surface back at a steady speed.', formulas: ['{Q}/{t} ∝ ΔT', 'Q = m L_f', '"rate" ∝ T − 32 ~°F'] },
    },
  },
];

export const lesson = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);
/** The record kept in a player's progress when a lesson has been watched through. */
export const tourRecord = (id: string): string => `tour-${id}`;
