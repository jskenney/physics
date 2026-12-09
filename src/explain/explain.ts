import { roleInfo } from '../core/settings';
import { getMaterial } from '../materials/registry';
import type { BodyState, Force } from '../physics/adapter';
import type { BodyDef, JointDef } from '../scene/schema';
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
  motor: '#a03f8f',
  gear: '#a03f8f',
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
  /** Everything on the page and how each thing is moving, for gears, pulleys and pairs. */
  scene?: { bodies: BodyDef[]; joints: JointDef[] };
  stateOf?(id: string): BodyState | undefined;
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

  // Two things of the same name are told apart by where they are.
  const names = new Map<string, string>();
  for (const f of forces) if (f.other && !names.has(f.other)) names.set(f.other, nameOf(s.other(f.other)));
  const shared = [...names.values()];
  for (const [id, plain] of [...names]) {
    if (shared.filter((v) => v === plain).length < 2) continue;
    const live = s.stateOf?.(id);
    const drawn = s.other(id)?.pose;
    if (!live && !drawn) continue;
    const dx = (live ? live.cx : drawn!.x) - st.cx;
    const dy = (live ? live.cy : drawn!.y) - st.cy;
    names.set(id, `${plain} ${Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'on its left' : 'on its right') : dy < 0 ? 'below it' : 'above it'}`);
  }
  const label = (id: string | undefined): string | null => (id ? (names.get(id) ?? nameOf(s.other(id))) : null);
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
    const who = label(f.other);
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

  // The pair: it and the thing it pushes hardest on, where that thing can move too.
  const partner = [...forces].filter((f) => (f.kind === 'press' || f.kind === 'magnet') && f.other && s.other(f.other)?.kind === 'dynamic' && s.stateOf?.(f.other)).sort((x, y) => Math.hypot(y.fx, y.fy) - Math.hypot(x.fx, x.fy))[0];
  if (partner && Math.hypot(partner.fx, partner.fy) > 0.02 * Math.max(weight, 0.05)) {
    const o = s.stateOf!(partner.other!)!;
    const who = label(partner.other)!;
    const F = Math.hypot(partner.fx, partner.fy);
    if (level === 'little') lines.push({ text: `It and ${who} push on each other just as hard, in opposite ways.` });
    else if (level === 'explorer') lines.push({ text: `The pair: it and ${who} push on each other with ${n1(F)} N each, in opposite directions.${Math.abs(m - o.mass) > 0.05 * Math.max(m, o.mass) ? ` ${m < o.mass ? cap(name) : cap(who)} is the lighter (${n2(Math.min(m, o.mass))} kg against ${n2(Math.max(m, o.mass))} kg), so the same push changes its speed more.` : ' They weigh the same, so the push changes both their speeds equally.'}` });
    else
      lines.push(
        withMath(
          undefined,
          `The pair, it (A) and ${who} (B). Newton’s third law: the forces between them are equal and opposite, so pushing on each other cannot change the momentum they have together.`,
          `F_AB = − F_BA = ${n1(F)} ~N`,
          `{F}/{m_A} = {${n1(F)} ~N}/{${n2(m)} ~kg} = ${n1(F / m)} ~m/s²`,
          ...(o.mass > 0 ? [`{F}/{m_B} = {${n1(F)} ~N}/{${n2(o.mass)} ~kg} = ${n1(F / o.mass)} ~m/s²`] : []),
          `p_A + p_B = ( ${sg(m * st.vx + o.mass * o.vx, n2)} , ${sg(m * st.vy + o.mass * o.vy, n2)} ) ~kg·m/s`,
        ),
      );
  }

  // Machines: a gear and the gears it meshes with; a rope over a pulley and what hangs on the other end.
  const radius = (b: BodyDef) => (b.shapes[0]?.type === 'circle' ? b.shapes[0].r : 0);
  if (s.body.props?.role === 'gear' && s.scene) {
    const r1 = radius(s.body);
    for (const g2 of s.scene.bodies) {
      if (g2.id === s.body.id || g2.props?.role !== 'gear') continue;
      const r2 = radius(g2);
      const gap = Math.hypot(g2.pose.x - s.body.pose.x, g2.pose.y - s.body.pose.y) / Math.max(r1 + r2, 1e-6);
      // The same rule the physics uses for when teeth meet.
      if (!r1 || !r2 || gap < 0.8 || gap > 1.12) continue;
      const w2 = s.stateOf?.(g2.id)?.omega ?? 0;
      const k = r2 / r1;
      const times = (x: number) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : n1(x));
      if (level === 'little') lines.push({ kind: 'turn', text: `Its teeth turn the other gear the opposite way.${k > 1.1 ? ' The bigger gear turns more slowly.' : k < 0.9 ? ' The smaller gear turns faster.' : ''}` });
      else if (level === 'explorer') lines.push({ kind: 'turn', text: `Gears: it meshes with another gear, and they turn opposite ways. Their rims move at the same speed, so ${Math.abs(k - 1) < 0.1 ? 'being the same size they turn equally fast' : `the ${k > 1 ? 'other' : 'explained'} gear, with ${times(Math.max(k, 1 / k))} times the radius, turns ${times(Math.max(k, 1 / k))} times as slowly but ${times(Math.max(k, 1 / k))} times as hard`}. Gears trade speed for turning force.` });
      else lines.push(withMath('turn', 'Gear pair (1 is this gear, 2 the other): the rims move together, so speed is traded for torque.', 'ω_1 × r_1 = ω_2 × r_2', `${n1(Math.abs(st.omega))} × ${n2(r1)} = ${n2(Math.abs(st.omega) * r1)} ~m/s`, `${n1(Math.abs(w2))} × ${n2(r2)} = ${n2(Math.abs(w2) * r2)} ~m/s`, `{τ_2}/{τ_1} = {r_2}/{r_1} = ${n2(k)}`));
    }
  }
  const pulley = s.scene?.joints.find((j) => j.type === 'pulley' && (j.a === s.body.id || j.b === s.body.id));
  if (pulley && pulley.b) {
    const farId = pulley.a === s.body.id ? pulley.b : pulley.a;
    const who = nameOf(s.other(farId));
    const o = s.stateOf?.(farId);
    const pull = forces.find((f) => f.kind === 'pulley');
    const T = pull ? Math.hypot(pull.fx, pull.fy) : 0;
    if (level === 'little') lines.push({ kind: 'pulley', text: `Its rope goes over a wheel to ${who}: when one goes up, the other comes down.` });
    else if (level === 'explorer') lines.push({ kind: 'pulley', text: `Pulley: its rope goes over a wheel to ${who}. When one rises the other falls just as far, and the rope pulls on both with the same ${n1(T)} N.${o && Math.abs(o.mass - m) > 0.05 * Math.max(m, o.mass) ? ` ${o.mass > m ? cap(who) : cap(name)} is heavier, so that side goes down if nothing else holds it.` : ''}` });
    else {
      const fs = [`T = ${n1(T)} ~N`];
      if (o && o.mass > 0 && g > 0) {
        const [m1, m2] = [Math.min(m, o.mass), Math.max(m, o.mass)];
        fs.push(`a = g × {m_2 − m_1}/{m_1 + m_2} = ${n1(g)} × {${n2(m2 - m1)}}/{${n2(m1 + m2)}} = ${n1((g * (m2 - m1)) / (m1 + m2))} ~m/s²`, `T = {2 × m_1 × m_2 × g}/{m_1 + m_2} = ${n1((2 * m1 * m2 * g) / (m1 + m2))} ~N`);
      }
      lines.push(withMath('pulley', `Pulley, with ${who} on the other end: one rope, so one tension on both, and they move the same distance in opposite senses. The second and third formulas are for two weights hanging freely (m₁ the lighter); the first is what the rope is pulling with now.`, ...fs));
    }
  }

  // A lever: a thing on a pin, with something turning it each way.
  const loads = forces.filter((f) => (f.kind === 'press' || f.kind === 'rope' || f.kind === 'spring' || f.kind === 'pulley') && Math.abs(f.torque ?? 0) > 1e-3 && Math.hypot(f.fx, f.fy) > 1e-3);
  const one = [...loads].filter((f) => f.torque! > 0).sort((x, y) => y.torque! - x.torque!)[0];
  const two = [...loads].filter((f) => f.torque! < 0).sort((x, y) => x.torque! - y.torque!)[0];
  if (has('pin') && one && two) {
    const [near, far] = [one, two].sort((x, y) => Math.abs(x.torque!) / Math.hypot(x.fx, x.fy) - Math.abs(y.torque!) / Math.hypot(y.fx, y.fy)) as [Force, Force];
    const F1 = Math.hypot(far.fx, far.fy);
    const F2 = Math.hypot(near.fx, near.fy);
    const d1 = Math.abs(far.torque!) / F1;
    const d2 = Math.abs(near.torque!) / F2;
    const who1 = label(far.other) ?? `the ${far.kind}`;
    const who2 = label(near.other) ?? `the ${near.kind}`;
    if (level === 'little') lines.push({ kind: 'turn', text: 'It is a lever: a push far from the pin turns it more than the same push close in, so a small push far out can match a big one near the middle.' });
    else if (level === 'explorer') lines.push({ kind: 'turn', text: `Lever: ${who1} pushes with ${n1(F1)} N at ${n2(d1)} m from the middle, and ${who2} with ${n1(F2)} N at ${n2(d2)} m. Force × distance is ${n2(F1 * d1)} against ${n2(F2 * d2)}${Math.abs(F1 * d1 - F2 * d2) < 0.05 * Math.max(F1 * d1, F2 * d2) ? ', so they balance' : ''}. Being ${n1(d1 / Math.max(d2, 1e-6))} times as far out, a push there counts ${n1(d1 / Math.max(d2, 1e-6))} times as much.` });
    else lines.push(withMath('turn', `Lever (1 is ${who1}, the further out; 2 is ${who2}): it balances when force × distance is the same on both sides. The ratio of the distances is its mechanical advantage.`, 'F_1 × d_1 = F_2 × d_2', `${n1(F1)} ~N × ${n2(d1)} ~m = ${n2(F1 * d1)} ~N·m`, `${n1(F2)} ~N × ${n2(d2)} ~m = ${n2(F2 * d2)} ~N·m`, `"advantage" = {d_1}/{d_2} = {${n2(d1)}}/{${n2(d2)}} = ${n2(d1 / Math.max(d2, 1e-6))}`));
  }
  // A slider: a thing held to a straight track.
  const track = s.scene?.joints.find((j) => j.type === 'slider' && j.a === s.body.id);
  if (track && track.anchorB) {
    const tx = track.anchorB[0] - track.anchor[0];
    const ty = track.anchorB[1] - track.anchor[1];
    const len = Math.hypot(tx, ty) || 1;
    const hold = forces.find((f) => f.kind === 'slider');
    const alongF = hold ? (hold.fx * tx + hold.fy * ty) / len : 0;
    const acrossF = hold ? Math.sqrt(Math.max(0, hold.fx * hold.fx + hold.fy * hold.fy - alongF * alongF)) : 0;
    const alongV = (st.vx * tx + st.vy * ty) / len;
    const driven = !!track.params?.motor || !!track.params?.piston;
    if (level === 'little') lines.push({ kind: 'slider', text: driven ? 'It rides on a track, and its piston pushes it along.' : 'It rides on a track, so it can only slide one way or the other.' });
    else if (level === 'explorer') lines.push({ kind: 'slider', text: `Slider: its track lets it move only along one line. The track pushes sideways with ${n1(acrossF)} N to keep it there${driven ? `, and its piston pushes along the track with ${n1(Math.abs(alongF))} N` : ''}. It is moving along the track at ${n1(Math.abs(alongV))} m/s.` });
    else lines.push(withMath('slider', `Slider: a constraint that removes one direction of movement. The track’s push across itself is whatever is needed to keep it on the line${driven ? '; the push along it is the piston’s' : ''}.`, `R_⊥ = ${n1(acrossF)} ~N`, ...(driven ? [`F_∥ = ${sg(alongF, n1)} ~N`] : []), `v_∥ = ${sg(alongV, n1)} ~m/s`));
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
      const parts = [...turns].sort((x, y) => Math.abs(y.torque!) - Math.abs(x.torque!)).slice(0, 3).map((f) => `${f.kind === 'gravity' ? 'gravity' : f.kind === 'gear' ? 'the other gear' : f.other ? label(f.other) : `the ${f.kind}`} turns it ${spinWay(f.torque!)} (${n2(Math.abs(f.torque!))} N·m)`);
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
  | { kind: 'hit'; time: number; who: string; before: number; after: number; mass: number; change: number; back: boolean; /** Speeds towards and away from the other thing, straight along the line of the knock. */ closing?: number; parting?: number }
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
    return withMath(undefined, `${at}collision with ${mo.who}. A knock is a big force for a short time: an impulse, which changes momentum.${mo.closing !== undefined && mo.closing > 0.2 ? ' The bounce e compares the speeds straight towards and away from each other (u), along the line of the knock.' : ''}`, `J = m × Δv = ${n2(mo.mass)} ~kg × ${n1(mo.change)} ~m/s = ${n2(mo.mass * mo.change)} ~N·s`, ...(mo.closing !== undefined && mo.parting !== undefined && mo.closing > 0.2 ? [`e = {u_after}/{u_before} = {${n1(Math.max(0, mo.parting))}}/{${n1(mo.closing)}} = ${n2(Math.max(0, mo.parting) / mo.closing)}`] : [`{v_after}/{v_before} = {${n1(mo.after)}}/{${n1(mo.before)}} = ${n2(kept)}`]), `ΔKE = ½ m ( v_after^2 − v_before^2 ) = ${sg(dKE, n2)} ~J`);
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

/** The whole page: what the world is like, and what everything in it is doing together. */
export interface Scene {
  bodies: BodyDef[];
  stateOf(id: string): BodyState | undefined;
  gravity: [number, number];
  /** The page's wind as air speed (m/s, to the right positive) and its temperature (°F). */
  wind: number;
  temperature: number;
  /** Whether the simulation is running: before Play only the world itself is described. */
  live: boolean;
}

export function summarize(sc: Scene, level: Level): Line[] {
  const g = Math.hypot(sc.gravity[0], sc.gravity[1]);
  const gName = g === 0 ? 'none' : Math.abs(g - 9.8) < 0.3 ? 'like Earth’s' : g < 3 ? 'like the Moon’s' : g > 15 ? 'like a giant planet’s' : 'its own';
  const lines: Line[] = [];
  const windWay = sc.wind > 0 ? 'to the right' : 'to the left';
  if (level === 'little') {
    lines.push({ kind: 'gravity', text: g === 0 ? 'There is no gravity here: things float.' : g < 3 ? 'Gravity is weak here, like on the Moon. Things fall slowly.' : g > 15 ? 'Gravity is very strong here. Things fall fast.' : 'Gravity pulls everything down.' });
    if (sc.wind) lines.push({ kind: 'wind', text: `The wind is blowing ${windWay}.` });
    lines.push({ kind: 'heat', text: sc.temperature <= 32 ? 'It is freezing: ice stays frozen.' : sc.temperature >= 90 ? 'It is hot: ice melts fast.' : 'It is warm enough for ice to melt.' });
  } else if (level === 'explorer') {
    lines.push({ kind: 'gravity', text: g === 0 ? 'Gravity: none. Nothing falls; a thing keeps moving until something pushes it.' : `Gravity: ${n1(g)} m/s² (${gName}). Every second of falling adds ${n1(g)} m/s of speed, whatever the thing weighs.` });
    lines.push({ kind: 'wind', text: sc.wind ? `Wind: the air moves at ${n1(Math.abs(sc.wind))} m/s ${windWay}. It pushes big light things most.` : 'Wind: the air is still.' });
    lines.push({ kind: 'heat', text: `Temperature: ${n1(sc.temperature)} °F. Ice melts above 32 °F.` });
  } else {
    lines.push(withMath('gravity', g === 0 ? 'No gravity.' : `Gravity (${gName}): the same acceleration for every mass.`, `g = ${n1(g)} ~m/s²`, ...(g > 0 ? ['v = g × t', 'd = ½ g t^2'] : [])));
    lines.push(withMath('wind', sc.wind ? `Wind, ${windWay}.` : 'Still air.', `v_air = ${sg(sc.wind, n1)} ~m/s`));
    lines.push(withMath('heat', 'Temperature. Ice melts above 32 °F (0 °C).', `T = ${n1(sc.temperature)} ~°F = ${sg(((sc.temperature - 32) * 5) / 9, n1)} ~°C`));
  }
  if (!sc.live) return lines;
  // Everything that can move, taken together.
  let count = 0;
  let moving = 0;
  let px = 0;
  let py = 0;
  let ke = 0;
  let pe = 0;
  let mass = 0;
  let fastest: { body: BodyDef; speed: number } | null = null;
  for (const b of sc.bodies) {
    if (b.kind !== 'dynamic') continue;
    const st = sc.stateOf(b.id);
    if (!st || st.mass <= 0) continue;
    count++;
    const speed = Math.hypot(st.vx, st.vy);
    if (speed > 0.05) moving++;
    if (!fastest || speed > fastest.speed) fastest = { body: b, speed };
    px += st.mass * st.vx;
    py += st.mass * st.vy;
    ke += 0.5 * st.mass * speed * speed + 0.5 * st.inertia * st.omega * st.omega;
    pe += st.mass * g * st.cy;
    mass += st.mass;
  }
  if (count === 0) return lines;
  const things = (n: number) => (n === 1 ? '1 thing' : `${n} things`);
  if (level === 'little') lines.push({ kind: 'motion', text: moving === 0 ? 'Everything is still.' : fastest && moving > 1 ? `${cap(things(moving))} are moving. ${cap(nameOf(fastest.body))} is the fastest.` : `${cap(nameOf(fastest!.body))} is moving.` });
  else if (level === 'explorer') lines.push({ kind: 'motion', text: `${cap(things(count))} can move, weighing ${n2(mass)} kg in all; ${moving === 0 ? 'none is moving now' : `${moving} ${moving === 1 ? 'is' : 'are'} moving now, the fastest ${nameOf(fastest!.body)} at ${n1(fastest!.speed)} m/s`}. Together they have ${n2(ke)} J of movement energy.` });
  else lines.push(withMath('motion', `All ${things(count)} that can move, taken together. Pushes between them cannot change their total momentum; only outside forces (gravity, the ground, air) can.`, `Σm = ${n2(mass)} ~kg`, `Σp = ( ${sg(px, n2)} , ${sg(py, n2)} ) ~kg·m/s`, `ΣKE = ${n2(ke)} ~J`, ...(g > 0 ? [`ΣPE = ${sg(pe, n2)} ~J`, `ΣE = ${sg(ke + pe, n2)} ~J`] : [])));
  return lines;
}
