import { roleInfo } from '../core/settings';
import { getMaterial } from '../materials/registry';
import type { BodyState, Force } from '../physics/adapter';
import type { BodyDef } from '../scene/schema';
import { mathml, plain } from './math';

/**
 * Says what is happening to one object, from the forces the simulation actually applied to it in
 * the latest step. Nothing here is canned: every number is measured, and the words follow from
 * the numbers. Three levels tell the same truth with more or less in it:
 *
 * - `little`: what is pushing and pulling, in a sentence each, for young children;
 * - `explorer`: the same with sizes and what they add up to, for older children;
 * - `master`: the formulas with the numbers put in.
 */
export type Level = 'little' | 'explorer' | 'master';
export const LEVELS: { id: Level; label: string; about: string }[] = [
  { id: 'little', label: 'Simple', about: 'What is pushing and pulling, in plain words' },
  { id: 'explorer', label: 'Numbers', about: 'How big each push is and what they add up to' },
  { id: 'master', label: 'Formulas', about: 'The real formulas, with the numbers put in' },
];

/** The colour each force is drawn and listed in. */
export const FORCE_COLOUR: Record<Force['kind'] | 'net' | 'turn' | 'energy' | 'heat', string> = {
  gravity: '#7a4fb5',
  press: '#2f8f5b',
  friction: '#c9792b',
  wind: '#3f8fc7',
  fan: '#3f8fc7',
  drag: '#6f8aa0',
  magnet: '#cf4b3c',
  planet: '#7a4fb5',
  float: '#2a7fa8',
  thrust: '#e0662c',
  spring: '#b5892b',
  rope: '#8a6a4a',
  pulley: '#8a6a4a',
  pin: '#6b6b6b',
  glue: '#6b6b6b',
  slider: '#6b6b6b',
  net: '#1f1b17',
  turn: '#a03f8f',
  energy: '#b58a12',
  heat: '#d2553f',
};

export interface Subject {
  body: BodyDef;
  state: BodyState;
  forces: Force[];
  /** The page's gravity (m/s²). */
  gravity: [number, number];
  /** Any other object by id, for naming it and for its grip. */
  other(id: string): BodyDef | undefined;
  /** Its energy when the run began (J): of movement, including spin, and of height. */
  start?: { ke: number; pe: number };
  /** How warm it is where the object is (°F), and whether it is alight. */
  warmth?: number;
  burning?: boolean;
}

export interface Line {
  /** What this is about, so the picture and the words can be matched by colour. */
  kind?: Force['kind'] | 'net' | 'motion' | 'energy' | 'turn' | 'heat';
  text: string;
  /** Formulas with the numbers in them, as plain text (one string) and as MathML (one each). */
  formula?: string;
  math?: string[];
}

export interface Explanation {
  name: string;
  /** What it is doing, in a few words. */
  headline: string;
  lines: Line[];
}

/** A line with formulas, each written in the notation of math.ts. */
const withMath = (kind: Line['kind'], text: string, ...formulas: string[]): Line => ({ kind, text, formula: formulas.map(plain).join('   '), math: formulas.map(mathml) });
/** A minus sign that reads as one in a formula. */
const sg = (x: number, f: (x: number) => string) => (x < 0 && f(x) !== '0' ? `−${f(-x)}` : f(x));

const n1 = (x: number) => (Math.abs(x) < 0.05 ? '0' : Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(1));
const n2 = (x: number) => (Math.abs(x) < 0.005 ? '0' : Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2));

/** "the wooden ball", "the fan", "the ground". */
export function nameOf(body: BodyDef | undefined): string {
  if (!body) return 'the page';
  const role = body.props?.role;
  if (role === 'water' || role === 'liquid') return 'the water';
  if (role) return `the ${roleInfo(role).label.toLowerCase()}`;
  if (body.material === 'earth') return 'the ground';
  if (body.look) return 'the little character';
  const m = getMaterial(body.material).label.toLowerCase();
  const adjective = m === 'wood' ? 'wooden' : m;
  const one = body.shapes.length === 1 ? body.shapes[0]! : null;
  const thing = one?.type === 'circle' ? 'ball' : one?.type === 'box' ? (body.kind === 'fixed' && one.hw > 4 * one.hh ? (Math.abs(Math.sin(body.pose.angle)) > 0.1 ? 'ramp' : 'floor') : 'block') : one?.type === 'polyline' ? 'line' : 'shape';
  return `the ${adjective} ${thing}`;
}

/** Which way a push points, in words. */
export function way(fx: number, fy: number): string {
  const size = Math.hypot(fx, fy);
  if (size < 1e-9) return 'nowhere';
  const ax = Math.abs(fx) / size;
  const ay = Math.abs(fy) / size;
  const side = fx > 0 ? 'right' : 'left';
  const rise = fy > 0 ? 'up' : 'down';
  if (ay > 0.92) return rise;
  if (ax > 0.92) return `to the ${side}`;
  return `${rise} and to the ${side}`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function explain(s: Subject, level: Level): Explanation {
  const { state: st, forces } = s;
  const name = nameOf(s.body);
  const m = st.mass;
  const g = Math.hypot(s.gravity[0], s.gravity[1]);
  const speed = Math.hypot(st.vx, st.vy);
  const net = forces.reduce((a, f) => ({ x: a.x + f.fx, y: a.y + f.fy }), { x: 0, y: 0 });
  const netSize = Math.hypot(net.x, net.y);
  const weight = m * g;
  const has = (k: Force['kind']) => forces.some((f) => f.kind === k && Math.hypot(f.fx, f.fy) > 0.02 * Math.max(weight, 0.05));
  const held = has('press') || has('rope') || has('spring') || has('pin') || has('glue') || has('pulley') || has('slider') || has('float');
  const still = speed < 0.05 && Math.abs(st.omega) < 0.05;
  // "Balanced" means the pushes cancel to within a little of the object's own weight.
  const balanced = netSize < 0.05 * Math.max(weight, 0.05) + 0.01;
  const speedingUp = net.x * st.vx + net.y * st.vy > 0;
  const round = s.body.shapes.length === 1 && s.body.shapes[0]!.type === 'circle';

  const big0 = forces.filter((f) => f.kind !== 'drag').length;
  let headline: string;
  if (g === 0 && big0 === 0) headline = speed > 0.05 ? 'Drifting: nothing is pushing it, so it keeps going' : 'Floating in space, quite still';
  else if (still && (balanced || held)) headline = has('float') ? 'Floating, quite still' : has('rope') || has('spring') || has('pin') ? 'Hanging still' : 'Sitting still';
  else if (!held && g > 0 && !has('thrust') && !has('fan') && !has('magnet')) headline = st.vy > 0.05 ? 'Flying upwards, slowing as it climbs' : 'Falling, faster and faster';
  else if (has('float')) headline = 'In the water';
  else if (has('rope') && !has('press')) headline = 'Swinging on its rope';
  else if (has('spring') && !has('press')) headline = 'Bouncing on its spring';
  else if (balanced) headline = `Moving at a steady ${n1(speed)} m/s`;
  else if (has('press') && round && Math.abs(st.omega) > 0.3) headline = speedingUp ? 'Rolling, and speeding up' : 'Rolling, and slowing down';
  else if (has('press') && has('friction')) headline = speedingUp ? 'Sliding, and speeding up' : 'Sliding, and slowing down';
  else headline = speedingUp ? 'Speeding up' : 'Slowing down';

  const lines: Line[] = [];
  const big = [...forces].filter((f) => Math.hypot(f.fx, f.fy) > 0.01 * Math.max(weight, 0.05) || f.kind === 'gravity').sort((a, b) => Math.hypot(b.fx, b.fy) - Math.hypot(a.fx, a.fy));
  for (const f of big) {
    const size = Math.hypot(f.fx, f.fy);
    const who = f.other ? nameOf(s.other(f.other)) : null;
    const dir = way(f.fx, f.fy);
    const N = `${n1(size)} N`;
    let little = '';
    let explorer = '';
    let text = '';
    let fs: string[] = [];
    const NN = `${n1(size)} ~N`;
    const DIR = `, "${dir}"`;
    switch (f.kind) {
      case 'gravity':
        little = 'Gravity is pulling it down.';
        explorer = `Gravity pulls it down with ${N}. That pull is its weight.`;
        text = 'Weight: gravity pulls on every bit of its mass.';
        fs = [`W = m × g = ${n2(m)} ~kg × ${n1(g)} ~m/s² = ${NN}`];
        break;
      case 'press': {
        // Holding it up, stopping it, or knocking it: told apart by whether the push opposes gravity.
        const up = g > 0 && (f.fx * -s.gravity[0] + f.fy * -s.gravity[1]) / (size * g) > 0.5;
        little = up ? `${cap(who ?? 'something')} is holding it up.` : `${cap(who ?? 'something')} is pushing it ${dir}.`;
        explorer = (up ? `${cap(who ?? 'something')} pushes back ${dir} with ${N}. That is what stops it sinking in.` : `${cap(who ?? 'something')} pushes it ${dir} with ${N}.`) + ` It pushes on ${who ?? 'that'} just as hard the other way.`;
        text = `Normal force: ${who ?? 'what it touches'} pushes back at right angles to the surface, just hard enough to stop it going through. By Newton’s third law it pushes on ${who ?? 'that'} equally hard the other way.`;
        fs = [`N = ${NN} ${DIR}`];
        break;
      }
      case 'friction': {
        const mu = Math.sqrt((s.body.props?.friction ?? getMaterial(s.body.material).friction) * (f.other && s.other(f.other) ? (s.other(f.other)!.props?.friction ?? getMaterial(s.other(f.other)!.material).friction) : 0.5));
        const press = forces.find((p) => p.kind === 'press' && p.other === f.other);
        const pressed = press ? Math.hypot(press.fx, press.fy) : 0;
        const moving = speed > 0.05;
        little = moving ? (round ? `Rubbing on ${who ?? 'the surface'} makes it roll.` : `Rubbing on ${who ?? 'the surface'} is slowing it down.`) : `It is gripping ${who ?? 'the surface'}, so it does not slip.`;
        explorer = moving ? `Friction with ${who ?? 'the surface'} drags on it with ${N}, ${dir}.` : `Friction with ${who ?? 'the surface'} grips it with ${N}, ${dir}, which is what stops it slipping.`;
        text = moving && !round ? `Friction: rubbing on ${who ?? 'the surface'} pulls against the sliding.` : `Friction: ${who ?? 'the surface'} grips it, up to a limit set by how hard the two are pressed together.`;
        fs = [`f = ${NN} ${DIR}`, `f ≤ μ × N = ${n2(mu)} × ${n1(pressed)} ~N = ${n1(mu * pressed)} ~N`, `μ = sqrt{μ_1 × μ_2} = ${n2(mu)}`];
        break;
      }
      case 'wind':
      case 'fan':
        little = f.kind === 'wind' ? `The wind is pushing it ${dir}.` : `The fan is blowing it ${dir}.`;
        explorer = `${f.kind === 'wind' ? 'The wind' : cap(who ?? 'the fan')} pushes it ${dir} with ${N}. Moving air pushes on how big a thing is, not how heavy.`;
        text = 'Moving air: the push grows with the size of the thing and with how much faster the air is going than it is.';
        fs = [`F = c × size × ( v_air − v ) = ${NN} ${DIR}`];
        break;
      case 'drag':
        if (level !== 'master' && size < 0.05 * Math.max(weight, 0.05)) continue;
        little = 'The air or water is slowing it a little.';
        explorer = `Pushing through the air or water slows it with ${N}.`;
        text = 'Drag: whatever it moves through pushes back against its motion, harder the faster it goes.';
        fs = [`F = − c × m × v = ${NN} ${DIR}`];
        break;
      case 'magnet': {
        const from = f.other ? s.other(f.other) : undefined;
        const d = from ? Math.hypot(from.pose.x - st.cx, from.pose.y - st.cy) : 0;
        little = `${cap(who ?? 'the magnet')} is pulling it ${dir}.`;
        explorer = `${cap(who ?? 'the magnet')} pulls it ${dir} with ${N}. The pull is much stronger close up.`;
        text = 'Magnetic pull: four times weaker at twice the distance.';
        fs = [`F = {m × K}/{d^2} = ${NN}`, ...(d ? [`d = ${n1(d)} ~m`] : [])];
        break;
      }
      case 'planet': {
        const from = f.other ? s.other(f.other) : undefined;
        const d = from ? Math.hypot(from.pose.x - st.cx, from.pose.y - st.cy) : 0;
        little = `${cap(who ?? 'the planet')} is pulling it in.`;
        explorer = `${cap(who ?? 'the planet')}’s gravity pulls it ${dir} with ${N}. Twice as far away it would pull a quarter as hard.`;
        text = 'Gravitation: every mass pulls every other, falling off with the square of the distance.';
        fs = [`F = {G × M × m}/{d^2} = ${NN}`, ...(d ? [`d = ${n1(d)} ~m`] : [])];
        break;
      }
      case 'float':
        little = 'The water is holding it up.';
        explorer = `The water pushes it up with ${N}: the weight of the water it has pushed out of the way.`;
        text = 'Buoyancy (Archimedes): the lift equals the weight of the water it displaces.';
        fs = [`F = ρ_water × g × V_under = ${NN}`];
        break;
      case 'thrust':
        little = `Its rocket is pushing it ${dir}.`;
        explorer = `Its thruster pushes it ${dir} with ${N}.`;
        text = 'Thrust: the engine throws gas one way and is pushed the other (Newton’s third law).';
        fs = [`F = ${NN} ${DIR}`];
        break;
      case 'spring':
        little = `The spring is tugging it ${dir}.`;
        explorer = `The spring pulls it ${dir} with ${N}. The more a spring is stretched, the harder it pulls back.`;
        text = 'Spring (Hooke’s law): the pull is in proportion to how far it is stretched.';
        fs = [`F = k × x = ${NN} ${DIR}`];
        break;
      case 'rope':
      case 'pulley':
        little = `The rope is holding it.`;
        explorer = `The rope pulls it ${dir} with ${N}. A rope can only pull, never push.`;
        text = 'Tension: the rope pulls along its own length, as hard as it must to stay the same length.';
        fs = [`T = ${NN} ${DIR}`];
        break;
      default: {
        const what = f.kind === 'pin' ? 'pin' : f.kind === 'glue' ? 'glue' : 'slider';
        little = `The ${what} is holding it.`;
        explorer = `The ${what} holds it with ${N}, ${dir}.`;
        text = `Reaction at the ${what}: whatever force is needed to keep it attached.`;
        fs = [`R = ${NN} ${DIR}`];
      }
    }
    lines.push(level === 'little' ? { kind: f.kind, text: little } : level === 'explorer' ? { kind: f.kind, text: explorer } : withMath(f.kind, text, ...fs));
  }
  if (big.length === 0) lines.push({ text: level === 'little' ? 'Nothing is pushing or pulling it.' : 'No forces act on it at all.' });

  // What the forces add up to, and what that does.
  const a = m > 0 ? netSize / m : 0;
  if (level === 'little') {
    lines.push({ kind: 'net', text: balanced ? (still ? 'The pushes and pulls are balanced, so it stays put.' : 'The pushes and pulls are balanced, so it keeps going just as it is.') : speed < 0.05 ? `Together they start it moving ${way(net.x, net.y)}.` : speedingUp ? 'Together they make it go faster.' : 'Together they are slowing it down.' });
  } else if (level === 'explorer') {
    lines.push({ kind: 'net', text: balanced ? `All together they cancel out, so its speed does not change${still ? ': it stays still' : ''}. (Newton’s first law.)` : `All together they add up to ${n1(netSize)} N ${way(net.x, net.y)}, so it is ${speed < 0.05 ? 'starting to move' : speedingUp ? 'speeding up' : 'slowing down'}. The heavier a thing is, the less one push changes its speed.` });
  } else {
    lines.push(
      balanced
        ? withMath('net', 'Newton’s first law: the forces cancel, so its velocity does not change.', `ΣF ≈ 0 → a = 0`, `v = ${n1(speed)} ~m/s`)
        : withMath('net', 'Newton’s second law: the forces added together give the acceleration.', `ΣF = ( ${sg(net.x, n1)} , ${sg(net.y, n1)} ) ~N`, `a = {ΣF}/{m} = {${n1(netSize)} ~N}/{${n2(m)} ~kg} = ${n1(a)} ~m/s² , "${way(net.x, net.y)}"`),
    );
  }

  // Turning: each force's turning effect about the middle of the object.
  const turns = forces.filter((f) => Math.abs(f.torque ?? 0) > 1e-4);
  const tau = turns.reduce((t, f) => t + (f.torque ?? 0), 0);
  const size = Math.sqrt(st.mass > 0 && st.inertia > 0 ? st.inertia / st.mass : 0.01);
  const twisty = Math.max(0, ...turns.map((f) => Math.abs(f.torque ?? 0)));
  const tauBalanced = Math.abs(tau) < 0.05 * Math.max(twisty, weight * size * 0.2) + 1e-4;
  const spinning = Math.abs(st.omega) > 0.1;
  const spinWay = (x: number) => (x > 0 ? 'anticlockwise' : 'clockwise');
  if (spinning || twisty > 0.2 * weight * size || has('pin')) {
    const fasterSpin = tau * st.omega > 0;
    if (level === 'little') {
      lines.push({ kind: 'turn', text: tauBalanced ? (spinning ? (round && has('press') ? 'It is rolling along.' : 'It is spinning.') : twisty > 0 ? 'The pushes on each side balance, so it does not tip.' : 'Nothing is trying to turn it.') : spinning ? (fasterSpin ? `The pushes are spinning it faster, ${spinWay(tau)}.` : 'The pushes are slowing its spin.') : `The pushes are starting to turn it ${spinWay(tau)}.` });
    } else if (level === 'explorer') {
      const parts = [...turns].sort((x, y) => Math.abs(y.torque!) - Math.abs(x.torque!)).slice(0, 3).map((f) => `${f.kind === 'gravity' ? 'gravity' : f.other ? nameOf(s.other(f.other)) : `the ${f.kind}`} turns it ${spinWay(f.torque!)} (${n2(Math.abs(f.torque!))} N·m)`);
      lines.push({ kind: 'turn', text: `Turning: ${parts.length ? `${parts.join('; ')}. ` : ''}${tauBalanced ? (spinning ? `The turning effects cancel, so it keeps turning at ${n1(Math.abs(st.omega) / (2 * Math.PI))} turns a second.` : 'The turning effects cancel, so it does not tip.') : `Together they turn it ${spinWay(tau)}${spinning ? (fasterSpin ? ', faster and faster' : ', slowing its spin') : ''}.`} A push further from the middle turns a thing more.` });
    } else {
      const sum = turns.length ? [...turns].sort((x, y) => Math.abs(y.torque!) - Math.abs(x.torque!)).slice(0, 4).map((f, i) => `${f.torque! < 0 ? '−' : i ? '+' : ''} ${n2(Math.abs(f.torque!))}`).join(' ') : '0';
      const fs = ['τ = r × F', turns.length > 1 ? `Στ = ${sum} = ${sg(tau, n2)} ~N·m` : `Στ = ${sg(tau, n2)} ~N·m`];
      if (st.inertia > 0) fs.push(tauBalanced ? `Στ ≈ 0 → α = 0` : `α = {Στ}/{I} = {${sg(tau, n2)} ~N·m}/{${n2(st.inertia)} ~kg·m²} = ${sg(tau / st.inertia, n1)} ~rad/s²`);
      fs.push(`ω = ${sg(st.omega, n1)} ~rad/s`);
      if (round && has('press') && spinning) {
        const shape = s.body.shapes[0]!;
        const r = shape.type === 'circle' ? shape.r : 0;
        fs.push(`ω × r = ${n1(Math.abs(st.omega))} × ${n2(r)} ~m = ${n1(Math.abs(st.omega) * r)} ~m/s , "against" v = ${n1(speed)} ~m/s`);
      }
      lines.push(withMath('turn', `Torque: each force times how far off-centre it acts. Anticlockwise is positive.${round && has('press') && spinning ? ' It rolls without slipping when v = ω × r.' : ''}`, ...fs));
    }
  }

  // How it is moving, and its energy.
  const rot = 0.5 * st.inertia * st.omega * st.omega;
  const ke = 0.5 * m * speed * speed + rot;
  const pe = m * g * st.cy;
  if (level === 'explorer') lines.push({ kind: 'motion', text: `Speed ${n1(speed)} m/s${speed > 0.05 ? `, going ${way(st.vx, st.vy)}` : ''}. Mass ${n2(m)} kg.` });
  if (level === 'master') lines.push(withMath('motion', 'Velocity and momentum.', `v = ( ${sg(st.vx, n1)} , ${sg(st.vy, n1)} ) ~m/s`, `| v | = ${n1(speed)} ~m/s`, `p = m × v = ${n2(m * speed)} ~kg·m/s`));
  if (s.start && g > 0) {
    const e0 = s.start.ke + s.start.pe;
    const fell = s.start.pe - pe;
    const lost = e0 - (ke + pe);
    const small = 0.03 * Math.max(Math.abs(e0), ke, 0.05);
    if (level === 'little') {
      if (fell > small && ke > small) lines.push({ kind: 'energy', text: lost > Math.max(small, 0.3 * fell) ? 'Coming down turned its height into speed, and rubbing and bumping have turned some of that into a little heat.' : 'Coming down is turning its height into speed.' });
      else if (fell < -small) lines.push({ kind: 'energy', text: lost < -small ? 'Something has pushed it higher, giving it energy.' : 'Going up is turning its speed into height.' });
      else if (lost > small) lines.push({ kind: 'energy', text: 'Rubbing and bumping have turned its movement into a little heat.' });
    } else if (level === 'explorer') {
      lines.push({ kind: 'energy', text: `Energy: it has ${n2(ke)} J of movement and ${n2(pe)} J of height. It started with ${n2(e0)} J in all. ${Math.abs(lost) <= small ? 'None has gone missing: it only changes from one kind to the other.' : lost > 0 ? `${n2(lost)} J has turned into heat and sound, by rubbing, bumps and the air.` : `It has been given ${n2(-lost)} J by something pushing it.`}` });
    } else {
      lines.push(
        withMath(
          'energy',
          'Energy is conserved: it changes between movement and height, and what leaves the total has gone to heat and sound (or was put in by a push). Height is measured from the bottom line of the page’s grid.',
          `KE = ½ m v^2 ${rot > 0.005 ? '+ ½ I ω^2' : ''} = ${n2(ke)} ~J`,
          `PE = m × g × h = ${n2(m)} × ${n1(g)} × ${sg(st.cy, n1)} = ${sg(pe, n2)} ~J`,
          `E = KE + PE = ${sg(ke + pe, n2)} ~J`,
          `E_0 = ${sg(e0, n2)} ~J`,
          `ΔE = E − E_0 = ${sg(-lost, n2)} ~J`,
        ),
      );
    }
  } else if (level === 'master') {
    lines.push(withMath('energy', g > 0 ? 'Energy of movement and of height.' : 'Energy of movement.', `KE = ½ m v^2 ${rot > 0.005 ? '+ ½ I ω^2' : ''} = ${n2(ke)} ~J`, ...(g > 0 ? [`PE = m × g × h = ${sg(pe, n2)} ~J`] : [])));
  }

  // Heat: ice melting, and things that burn getting hot or alight.
  const mat = getMaterial(s.body.material);
  if (s.burning) {
    lines.push({ kind: 'heat', text: level === 'little' ? 'It is on fire! Water would put it out.' : `It is on fire: it got hotter than ${mat.ignites} °F, the temperature at which ${mat.label.toLowerCase()} catches. It burns away from the outside in, and lights what is close by. Water puts it out.` });
  } else if (s.warmth !== undefined && s.body.material === 'ice' && !s.body.props?.role && !s.body.props?.cold) {
    const over = s.warmth - 32;
    if (level === 'little') lines.push({ kind: 'heat', text: over > 0 ? 'It is melting, because it is warmer than freezing here.' : 'It is too cold here for it to melt.' });
    else if (level === 'explorer') lines.push({ kind: 'heat', text: over > 0 ? `It is ${n1(s.warmth)} °F here. Ice melts above 32 °F, and faster the warmer it is, so it is shrinking.` : `It is ${n1(s.warmth)} °F here, which is not above 32 °F, so it does not melt.` });
    else lines.push(withMath('heat', 'Melting: heat flows in from warmer surroundings; here the surface melts back at a speed in proportion to how far above freezing it is.', `T = ${n1(s.warmth)} ~°F`, `T − 32 ~°F = ${sg(over, n1)} ~°F`));
  } else if (s.warmth !== undefined && mat.ignites && s.warmth > 100 && !s.body.props?.role) {
    lines.push({ kind: 'heat', text: level === 'little' ? (s.warmth >= mat.ignites ? 'It is hot enough to catch fire!' : 'It is getting hot.') : `It is ${n1(s.warmth)} °F here. ${mat.label} catches fire at ${mat.ignites} °F${s.warmth >= mat.ignites ? ', so it is about to catch' : ''}.` });
  }
  return { name, headline, lines };
}

/** Something that happened to the object at one moment: a knock, or a special part doing its job on it. */
export type Moment =
  | { kind: 'hit'; time: number; who: string; before: number; after: number; mass: number; change: number; back: boolean }
  | { kind: 'launch' | 'bounce' | 'splash' | 'switch' | 'sensor' | 'conveyor' | 'gate' | 'burn' | 'hazard' | 'fire' | 'melt' | 'douse' | 'trapdoor'; time: number; who: string; after: number; mass: number };

/** A moment in words, at a level. */
export function tell(mo: Moment, level: Level): Line {
  const at = level === 'little' ? '' : `At ${n1(mo.time)} s: `;
  if (mo.kind === 'hit') {
    const kept = mo.before > 0.01 ? mo.after / mo.before : 1;
    const lostShare = Math.max(0, Math.min(1, 1 - kept * kept));
    const dKE = 0.5 * mo.mass * (mo.after * mo.after - mo.before * mo.before);
    if (level === 'little') return { text: mo.back ? `Bump! It bounced off ${mo.who}.` : mo.after < 0.2 ? `Thump! It hit ${mo.who} and stopped.` : `Thump! It hit ${mo.who}.` };
    if (level === 'explorer') return { text: `${at}it hit ${mo.who} at ${n1(mo.before)} m/s and came away at ${n1(mo.after)} m/s${mo.back ? ', bouncing back' : ''}. ${dKE < 0 ? `${Math.round(lostShare * 100)}% of its movement energy went into the bump, as heat and sound.` : 'The knock gave it speed.'}` };
    return withMath(undefined, `${at}collision with ${mo.who}. A knock is a big force for a short time: an impulse, which changes momentum.`, `J = m × Δv = ${n2(mo.mass)} ~kg × ${n1(mo.change)} ~m/s = ${n2(mo.mass * mo.change)} ~N·s`, `{v_after}/{v_before} = {${n1(mo.after)}}/{${n1(mo.before)}} = ${n2(kept)}`, `ΔKE = ½ m ( v_after^2 − v_before^2 ) = ${sg(dKE, n2)} ~J`);
  }
  const speed = ` It left at ${n1(mo.after)} m/s.`;
  const words: Record<Exclude<Moment['kind'], 'hit'>, [string, string, string]> = {
    launch: [`Whoosh! ${cap(mo.who)} kicked it.`, `${cap(mo.who)} kicked it.${speed}`, `${cap(mo.who)} gave it an impulse along its arrow.${speed}`],
    bounce: ['Boing! The trampoline threw it back.', `The trampoline threw it back, nearly as fast as it landed.${speed}`, `The trampoline returned almost all of its landing speed (a bounce of about 0.9).${speed}`],
    splash: ['Splash! It went into the water.', 'It went into the water. Now the water pushes up on it and slows it.', 'It entered the water: buoyancy and drag now act on it.'],
    switch: ['Click! It pressed the switch.', 'It pressed the switch, which turned its signal on.', 'It pressed the switch, which turned its signal on.'],
    sensor: ['The sensor saw it go by.', 'It passed through the sensor, which turned its signal on.', 'It passed through the sensor, which turned its signal on.'],
    conveyor: ['The belt is carrying it along.', 'It landed on the conveyor belt, whose moving surface drags it along by friction.', 'It is on the conveyor belt: friction with the moving surface pulls it up to the belt’s speed.'],
    gate: ['It went through the gate.', 'It went through the one-way gate, which only lets things pass along its arrows.', 'It went through the one-way gate, which only lets things pass along its arrows.'],
    burn: ['It caught fire!', 'It got hot enough to catch fire.', 'It reached its ignition temperature and caught fire.'],
    hazard: ['Ouch! It touched the spikes.', 'It touched a hazard.', 'It touched a hazard.'],
    fire: ['Ouch! It touched the fire.', 'It touched fire.', 'It touched fire.'],
    melt: ['It has melted away.', 'It has melted away into water.', 'It has melted away: all of it is now water.'],
    douse: ['Sizzle! The water put the fire out.', 'Water put the fire out.', 'Water put the fire out.'],
    trapdoor: ['The trapdoor let go.', 'Its signal came on, and the trapdoor let go.', 'Its signal came on, and the trapdoor let go.'],
  };
  const pick = words[mo.kind][level === 'little' ? 0 : level === 'explorer' ? 1 : 2];
  return { text: level === 'little' ? pick : `${at}${pick.charAt(0).toLowerCase()}${pick.slice(1)}` };
}
