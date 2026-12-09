import { roleInfo } from '../core/settings';
import { getMaterial } from '../materials/registry';
import type { BodyState, Force } from '../physics/adapter';
import type { BodyDef } from '../scene/schema';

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
export const FORCE_COLOUR: Record<Force['kind'] | 'net', string> = {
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
};

export interface Subject {
  body: BodyDef;
  state: BodyState;
  forces: Force[];
  /** The page's gravity (m/s²). */
  gravity: [number, number];
  /** Any other object by id, for naming it and for its grip. */
  other(id: string): BodyDef | undefined;
}

export interface Line {
  /** Which force this is about, so the picture and the words can be matched by colour. */
  kind?: Force['kind'] | 'net' | 'motion' | 'energy';
  text: string;
  /** A formula with the numbers in it, on its own line. */
  formula?: string;
}

export interface Explanation {
  name: string;
  /** What it is doing, in a few words. */
  headline: string;
  lines: Line[];
}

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
    let formula: string | undefined;
    switch (f.kind) {
      case 'gravity':
        little = 'Gravity is pulling it down.';
        explorer = `Gravity pulls it down with ${N}. That pull is its weight.`;
        text = 'Weight: gravity pulls on every bit of its mass.';
        formula = `W = m × g = ${n2(m)} kg × ${n1(g)} m/s² = ${N}`;
        break;
      case 'press': {
        // Holding it up, stopping it, or knocking it: told apart by whether the push opposes gravity.
        const up = g > 0 && (f.fx * -s.gravity[0] + f.fy * -s.gravity[1]) / (size * g) > 0.5;
        little = up ? `${cap(who ?? 'something')} is holding it up.` : `${cap(who ?? 'something')} is pushing it ${dir}.`;
        explorer = up ? `${cap(who ?? 'something')} pushes back ${dir} with ${N}. That is what stops it sinking in.` : `${cap(who ?? 'something')} pushes it ${dir} with ${N}.`;
        text = `Normal force: ${who ?? 'what it touches'} pushes back at right angles to the surface, just hard enough to stop it going through.`;
        formula = `N = ${N}, ${dir}`;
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
        formula = `f = ${N}, ${dir}   (limit μ × N = ${n2(mu)} × ${n1(pressed)} N = ${n1(mu * pressed)} N, with μ = √(μ₁ × μ₂))`;
        break;
      }
      case 'wind':
      case 'fan':
        little = f.kind === 'wind' ? `The wind is pushing it ${dir}.` : `The fan is blowing it ${dir}.`;
        explorer = `${f.kind === 'wind' ? 'The wind' : cap(who ?? 'the fan')} pushes it ${dir} with ${N}. Moving air pushes on how big a thing is, not how heavy.`;
        text = 'Moving air: the push grows with the size of the thing and with how much faster the air is going than it is.';
        formula = `F = c × size × (v_air − v) = ${N}, ${dir}`;
        break;
      case 'drag':
        if (level !== 'master' && size < 0.05 * Math.max(weight, 0.05)) continue;
        little = 'The air or water is slowing it a little.';
        explorer = `Pushing through the air or water slows it with ${N}.`;
        text = 'Drag: whatever it moves through pushes back against its motion, harder the faster it goes.';
        formula = `F = −c × m × v = ${N}, ${dir}`;
        break;
      case 'magnet': {
        const from = f.other ? s.other(f.other) : undefined;
        const d = from ? Math.hypot(from.pose.x - st.cx, from.pose.y - st.cy) : 0;
        little = `${cap(who ?? 'the magnet')} is pulling it ${dir}.`;
        explorer = `${cap(who ?? 'the magnet')} pulls it ${dir} with ${N}. The pull is much stronger close up.`;
        text = 'Magnetic pull: four times weaker at twice the distance.';
        formula = `F = m × K / d² = ${N}${d ? `   (d = ${n1(d)} m)` : ''}`;
        break;
      }
      case 'planet': {
        const from = f.other ? s.other(f.other) : undefined;
        const d = from ? Math.hypot(from.pose.x - st.cx, from.pose.y - st.cy) : 0;
        little = `${cap(who ?? 'the planet')} is pulling it in.`;
        explorer = `${cap(who ?? 'the planet')}’s gravity pulls it ${dir} with ${N}. Twice as far away it would pull a quarter as hard.`;
        text = 'Gravitation: every mass pulls every other, falling off with the square of the distance.';
        formula = `F = G × M × m / d² = ${N}${d ? `   (d = ${n1(d)} m)` : ''}`;
        break;
      }
      case 'float':
        little = 'The water is holding it up.';
        explorer = `The water pushes it up with ${N}: the weight of the water it has pushed out of the way.`;
        text = 'Buoyancy (Archimedes): the lift equals the weight of the water it displaces.';
        formula = `F = ρ_water × g × V_under = ${N}`;
        break;
      case 'thrust':
        little = `Its rocket is pushing it ${dir}.`;
        explorer = `Its thruster pushes it ${dir} with ${N}.`;
        text = 'Thrust: the engine throws gas one way and is pushed the other (Newton’s third law).';
        formula = `F = ${N}, ${dir}`;
        break;
      case 'spring':
        little = `The spring is tugging it ${dir}.`;
        explorer = `The spring pulls it ${dir} with ${N}. The more a spring is stretched, the harder it pulls back.`;
        text = 'Spring (Hooke’s law): the pull is in proportion to how far it is stretched.';
        formula = `F = k × x = ${N}, ${dir}`;
        break;
      case 'rope':
      case 'pulley':
        little = `The rope is holding it.`;
        explorer = `The rope pulls it ${dir} with ${N}. A rope can only pull, never push.`;
        text = 'Tension: the rope pulls along its own length, as hard as it must to stay the same length.';
        formula = `T = ${N}, ${dir}`;
        break;
      default: {
        const what = f.kind === 'pin' ? 'pin' : f.kind === 'glue' ? 'glue' : 'slider';
        little = `The ${what} is holding it.`;
        explorer = `The ${what} holds it with ${N}, ${dir}.`;
        text = `Reaction at the ${what}: whatever force is needed to keep it attached.`;
        formula = `R = ${N}, ${dir}`;
      }
    }
    lines.push(level === 'little' ? { kind: f.kind, text: little } : level === 'explorer' ? { kind: f.kind, text: explorer } : { kind: f.kind, text, formula });
  }
  if (big.length === 0) lines.push({ text: level === 'little' ? 'Nothing is pushing or pulling it.' : 'No forces act on it at all.' });

  // What the forces add up to, and what that does.
  const a = m > 0 ? netSize / m : 0;
  if (level === 'little') {
    lines.push({ kind: 'net', text: balanced ? (still ? 'The pushes and pulls are balanced, so it stays put.' : 'The pushes and pulls are balanced, so it keeps going just as it is.') : speed < 0.05 ? `Together they start it moving ${way(net.x, net.y)}.` : speedingUp ? 'Together they make it go faster.' : 'Together they are slowing it down.' });
  } else if (level === 'explorer') {
    lines.push({ kind: 'net', text: balanced ? `All together they cancel out, so its speed does not change${still ? ': it stays still' : ''}. (Newton’s first law.)` : `All together they add up to ${n1(netSize)} N ${way(net.x, net.y)}, so it is ${speed < 0.05 ? 'starting to move' : speedingUp ? 'speeding up' : 'slowing down'}. The heavier a thing is, the less one push changes its speed.` });
    lines.push({ kind: 'motion', text: `Speed ${n1(speed)} m/s${speed > 0.05 ? `, going ${way(st.vx, st.vy)}` : ''}. Mass ${n2(m)} kg.` });
  } else {
    lines.push({ kind: 'net', text: 'Newton’s second law: the forces added together give the acceleration.', formula: balanced ? `ΣF ≈ 0, so a = 0 and v stays ${n1(speed)} m/s` : `ΣF = (${n1(net.x)}, ${n1(net.y)}) N,   a = ΣF / m = ${n1(netSize)} N / ${n2(m)} kg = ${n1(a)} m/s² ${way(net.x, net.y)}` });
    lines.push({ kind: 'motion', text: 'Velocity and momentum.', formula: `v = (${n1(st.vx)}, ${n1(st.vy)}) m/s, |v| = ${n1(speed)} m/s,   p = m × v = ${n2(m * speed)} kg·m/s` });
    lines.push({ kind: 'energy', text: g > 0 ? 'Energy: of motion, and of height above the bottom of the page’s grid.' : 'Energy of motion.', formula: `KE = ½ × m × v² = ${n2(0.5 * m * speed * speed)} J${g > 0 ? `,   PE = m × g × h = ${n2(m)} × ${n1(g)} × ${n1(st.cy)} = ${n2(m * g * st.cy)} J` : ''}` });
  }
  return { name, headline, lines };
}
