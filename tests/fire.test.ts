import { describe, expect, it } from 'vitest';
import { getMaterial } from '../src/materials/registry';
import { burnable, flameWarmth, FLAME_REACH, IGNITE_SECONDS } from '../src/physics/melt';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, validateScene, type BodyDef, type JointDef, type SceneDoc } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';
import { Evaluator } from '../src/objectives/evaluator';
import { ChainLog } from '../src/objectives/chain';
import { experiment } from '../src/levels/lab';
import type { PartEvent } from '../src/physics/adapter';

const box = (id: string, material: string, x: number, y: number, hw: number, hh: number, rest: Partial<BodyDef> = {}): BodyDef => ({ id, kind: 'dynamic', material, shapes: [{ type: 'box', hw, hh }], pose: { x, y, angle: 0 }, ...rest });
const ground = box('ground', 'earth', 0, -0.5, 30, 0.5, { kind: 'fixed' });
const heater = (x: number, rest: Partial<BodyDef> = {}) => box('heater', 'steel', x, 0.5, 0.3, 0.5, { kind: 'fixed', props: { role: 'heater' }, ...rest });
const scene = (bodies: BodyDef[], joints: JointDef[] = [], world: Partial<SceneDoc['world']> = {}): SceneDoc => {
  const doc = emptyScene();
  return validateScene({ ...doc, world: { ...doc.world, ...world }, bodies, joints });
};
function run(doc: SceneDoc, seconds: number, each?: (sim: Simulation) => void) {
  const sim = new Simulation(doc, createPlanckWorld);
  const events: PartEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    sim.stepOnce();
    events.push(...sim.events);
    each?.(sim);
  }
  return { sim, events };
}
/** A block of a material standing with this much gap between it and the heater at x = 0. */
const beside = (material: string, gap: number, id = 'b') => box(id, material, 0.3 + gap + 0.3, 0.3, 0.3, 0.3);

describe('what burns', () => {
  it('wood, rubber, foam and cardboard do; stone, steel, ice and glass do not; foam catches most easily and rubber least', () => {
    const at = (m: string) => getMaterial(m).ignites;
    expect([at('foam'), at('cardboard'), at('wood'), at('rubber')]).toEqual([130, 140, 170, 190]);
    for (const m of ['stone', 'steel', 'ice', 'glass', 'earth']) expect(at(m), m).toBeUndefined();
    // No page is ever hot enough by itself: the hottest setting is 120 °F.
    expect(Math.min(at('foam')!, at('cardboard')!, at('wood')!, at('rubber')!)).toBeGreaterThan(120);
  });
  it('only what the player made: not scenery, special parts or decoration', () => {
    expect(burnable(beside('wood', 0), 170)).toBe(true);
    expect(burnable({ ...beside('wood', 0), kind: 'fixed' }, 170)).toBe(true);
    expect(burnable({ ...beside('wood', 0), locked: true }, 170)).toBe(false);
    expect(burnable({ ...beside('wood', 0), props: { role: 'fan' } }, 170)).toBe(false);
    expect(burnable({ ...beside('wood', 0), kind: 'decor' }, 170)).toBe(false);
    expect(burnable(beside('stone', 0), undefined)).toBe(false);
  });
});

describe('catching fire', () => {
  it('each material catches within its own distance of a heater, and not beyond', () => {
    const catches = (material: string, gap: number) => run(scene([ground, heater(0), beside(material, gap)]), 4).sim.burning().length > 0 || run(scene([ground, heater(0), beside(material, gap)]), 4).sim.melted.has('b');
    // From 66 + 150 (1 - d/4)²: foam 1.39 m, cardboard 1.19, wood 0.67, rubber 0.37.
    for (const [material, near, far] of [['foam', 1.2, 1.6], ['cardboard', 1.0, 1.4], ['wood', 0.5, 0.85], ['rubber', 0.25, 0.5]] as const) {
      expect(catches(material, near), `${material} at ${near}`).toBe(true);
      expect(catches(material, far), `${material} at ${far}`).toBe(false);
    }
    expect(catches('stone', 0)).toBe(false);
    expect(catches('steel', 0)).toBe(false);
  });
  it('takes a moment: nothing is alight after a second, and it is by three', () => {
    const doc = scene([ground, heater(0), beside('wood', 0.1)]);
    expect(run(doc, 1).sim.burning()).toEqual([]);
    const out = run(doc, 3);
    expect(out.sim.burning()).toEqual(['b']);
    expect(out.events.filter((e) => e.kind === 'burn')).toEqual([{ kind: 'burn', body: 'b' }]);
    expect(IGNITE_SECONDS).toBe(1.5);
  });
  it('a long plank catches from the end nearest the heater', () => {
    const plank = box('b', 'wood', 5.5, 0.1, 5, 0.1);
    expect(run(scene([ground, heater(0), plank]), 4).sim.burning()).toEqual(['b']);
  });
  it('scenery, special parts and things on a hot page do not catch', () => {
    const { sim } = run(scene([ground, heater(0), { ...beside('wood', 0.1, 'scenery'), locked: true }, { ...box('pad', 'foam', -0.8, 0.3, 0.2, 0.3), props: { role: 'trampoline' } }]), 6);
    expect(sim.burning()).toEqual([]);
    expect(run(scene([ground, beside('foam', 0)], [], { temperature: 120 }), 6).sim.burning()).toEqual([]);
  });
  it('a heater that is off (waiting for its signal) lights nothing', () => {
    const off = heater(0, { props: { role: 'heater', signal: 2 } });
    expect(run(scene([ground, off, beside('foam', 0.1)]), 6).sim.burning()).toEqual([]);
  });
});

describe('burning', () => {
  it('a burning thing shrinks, gets lighter, and is gone in the end, leaving a scorch mark; cardboard goes much faster than wood', () => {
    const life = (material: string) => {
      let gone = 0;
      let lit = 0;
      const { sim } = run(scene([ground, heater(0), beside(material, 0.05)]), 60, (s) => {
        if (!lit && s.burning().length) lit = s.time;
        if (!gone && s.melted.get('b') === null) gone = s.time;
      });
      return { burned: gone - lit, sim };
    };
    const wood = life('wood');
    const card = life('cardboard');
    // A block 0.6 m across burns back 0.3 m: 25 s for wood at 12 mm a second, 10 s for cardboard.
    expect(wood.burned).toBeCloseTo(0.3 / 0.012, -1);
    expect(card.burned).toBeLessThan(wood.burned / 2);
    expect(wood.sim.state('b')).toBeUndefined();
    expect(wood.sim.scorches()).toHaveLength(1);
    expect(wood.sim.scorches()[0]!.y).toBeCloseTo(0, 1);
    const half = run(scene([ground, heater(0), beside('wood', 0.05)]), 14).sim;
    expect(half.state('b')!.mass).toBeLessThan(0.6 * 0.36 * 0.6);
    expect((half.melted.get('b')!.shapes[0] as { hw: number }).hw).toBeLessThan(0.22);
  });
  it('spreads to what is touching or very near, and not across a gap', () => {
    // A row of cardboard blocks leading away from the heater: touching ones all go; one set well apart is spared.
    const row = [0, 1, 2, 3].map((i) => box(`c${i}`, 'cardboard', 0.65 + i * 0.62, 0.3, 0.3, 0.3));
    const far = box('far', 'cardboard', 6, 0.3, 0.3, 0.3);
    const lit = new Set<string>();
    const { sim } = run(scene([ground, heater(0), ...row, far]), 30, (s) => s.burning().forEach((id) => lit.add(id)));
    expect([...lit].sort()).toEqual(['c0', 'c1', 'c2', 'c3']);
    expect(sim.state('far')!.mass).toBeCloseTo(0.2 * 0.36, 3);
    expect(flameWarmth(0)).toBe(150);
    expect(flameWarmth(FLAME_REACH)).toBe(0);
  });
  it('warms the page round it: ice beside a fire melts much faster', () => {
    const left = (fire: boolean) => {
      const { sim } = run(scene([ground, ...(fire ? [heater(0), beside('wood', 0.05)] : []), box('ice', 'ice', 1.6, 0.4, 0.4, 0.4)], [], { temperature: fire ? 66 : 66 }), 12);
      return (sim.melted.get('ice')!.shapes[0] as { hw: number }).hw;
    };
    expect(0.4 - left(true)).toBeGreaterThan((0.4 - left(false)) * 2);
  });
  it('lets go of what was joined to it', () => {
    const post = box('post', 'steel', 2, 3, 0.1, 0.1, { kind: 'fixed' });
    const weight = box('w', 'stone', 2, 1.5, 0.2, 0.2);
    const link = box('b', 'cardboard', 0.75, 0.3, 0.15, 0.3);
    // The stone hangs from a rope tied to a cardboard block by the heater; when the block burns away, the rope goes with it.
    const doc = scene([ground, heater(0), post, weight, link], [{ id: 'r', type: 'rope', a: 'w', b: 'post', anchor: [2, 1.7], anchorB: [2, 2.9] }, { id: 'g', type: 'weld', a: 'b', b: null, anchor: [0.75, 0.3] }]);
    const { sim } = run(doc, 20);
    expect(sim.state('b')).toBeUndefined();
    expect(sim.state('w')!.y).toBeGreaterThan(1.2);
  });
});

describe('water and fire', () => {
  it('a thing in water does not catch, and a burning thing that falls into water goes out', () => {
    const pool = box('pool', 'wood', 3, 0.75, 1.5, 0.75, { kind: 'fixed', props: { role: 'water' } });
    // The heater stands in the pool; the block floats beside it.
    const wet = run(scene([ground, pool, heater(3), box('b', 'wood', 3.9, 1.6, 0.3, 0.3)]), 8);
    expect(wet.sim.burning()).toEqual([]);
    // A cardboard block is lit on a shelf by a heater, then pushed off into the pool by a piston.
    const shelf = box('shelf', 'steel', -1, 2, 2.5, 0.1, { kind: 'fixed' });
    const hot = box('heater', 'steel', -3, 2.6, 0.3, 0.5, { kind: 'fixed', props: { role: 'heater' } });
    const block = box('b', 'wood', -2.3, 2.4, 0.3, 0.3);
    const ram = box('ram', 'steel', -2.1, 3.4, 0.1, 0.1, { kind: 'fixed', props: { role: 'timer', signal: 0, seconds: 4 } });
    const fan = box('fan', 'steel', -3.2, 3.5, 0.2, 0.4, { kind: 'fixed', props: { role: 'fan', dir: 0, signal: 0 } });
    const lit = new Set<string>();
    const out = run(scene([ground, { ...pool, pose: { x: 3, y: 0.75, angle: 0 } }, shelf, hot, { ...block, material: 'foam', pose: { x: -2.3, y: 2.4, angle: 0 } }, ram, { ...fan, pose: { x: -3.2, y: 2.4, angle: 0 } }]), 14, (s) => s.burning().forEach((id) => lit.add(id)));
    expect(lit.has('b')).toBe(true);
    // Whatever is left of it is in the pool, and no longer burning.
    if (out.sim.state('b')) expect(out.sim.burning()).toEqual([]);
  });
  it('water poured over a thing keeps it from catching, and puts out one that is burning', () => {
    const tap = (signal?: number) => box('tap', 'steel', 1.2, 2.2, 0.25, 0.2, { kind: 'fixed', props: { role: 'tap', dir: 3, ...(signal === undefined ? {} : { signal }) } });
    // A cardboard block beside a heater, with a tap over it.
    const dry = run(scene([ground, heater(0), beside('cardboard', 0.6)]), 6);
    expect(dry.sim.melted.has('b')).toBe(true);
    const wet = run(scene([ground, heater(0), beside('cardboard', 0.6), tap()]), 6);
    expect(wet.sim.burning()).toEqual([]);
    expect(wet.sim.melted.has('b')).toBe(false);
    // The tap comes on after four seconds, when a wooden block is well alight: the fire goes out and what is left stays.
    const timer = box('t', 'steel', -8, 5, 0.2, 0.2, { kind: 'fixed', props: { role: 'timer', signal: 0, seconds: 4 } });
    const lit = new Set<string>();
    let burningAtEnd = true;
    const late = run(scene([ground, timer, heater(0), box('b', 'wood', 0.95, 0.3, 0.3, 0.3), { ...tap(0), pose: { x: 0.95, y: 2.2, angle: 0 } }]), 9, (s) => {
      s.burning().forEach((id) => lit.add(id));
      burningAtEnd = s.burning().length > 0;
    });
    expect(lit.has('b')).toBe(true);
    expect(burningAtEnd).toBe(false);
    expect(late.sim.state('b')).toBeDefined();
  });
});

describe('fire in puzzles and chain reactions', () => {
  it('touching something that is on fire fails the attempt for the thing that must reach the goal', () => {
    const ball: BodyDef = { id: 'ball', kind: 'dynamic', material: 'wood', locked: true, shapes: [{ type: 'circle', r: 0.3 }], pose: { x: 1.25, y: 1.2, angle: 0 } };
    const doc: SceneDoc = { ...scene([ground, heater(0), box('b', 'wood', 1.25, 0.3, 0.6, 0.3), ball]), goals: [{ id: 'far', type: 'reach', body: 'ball', zone: { shape: 'circle', x: 20, y: 0, r: 0.5 } }] };
    const sim = new Simulation(doc, createPlanckWorld);
    const judge = new Evaluator(doc.goals, doc);
    const log = new ChainLog(doc);
    for (let i = 0; i < 60 * 6 && !judge.failed; i++) {
      sim.stepOnce();
      log.step(sim.events, (id) => sim.state(id));
      judge.step((id) => sim.state(id), STEP, sim.time, [], { fires: sim.events.filter((e) => e.kind === 'fire' && e.other).map((e) => e.other!) });
    }
    // The ball itself is scenery and does not burn, but it was resting on a block that caught.
    expect(judge.failed).toMatchObject({ body: 'ball', why: 'burned' });
    expect(sim.time).toBeGreaterThan(1.4);
    // Catching fire is a kind of happening; merely touching fire is not counted as one.
    expect(log.kinds).toEqual(['burn']);
  });
});

describe('the What burns? experiment', () => {
  it('foam, cardboard and wood catch on the shelf; rubber, stone and steel do not; rubber does once it is down on the heater', () => {
    const doc = experiment('fire')!.build();
    const lit = new Set<string>();
    const order: string[] = [];
    run(doc, 12, (s) => s.burning().forEach((id) => { if (!lit.has(id)) order.push(id); lit.add(id); }));
    expect([...lit].sort()).toEqual(['x-cardboard', 'x-foam', 'x-wood']);
    const down = { ...doc, bodies: doc.bodies.map((b) => (b.id === 'x-rubber' ? { ...b, pose: { x: 7, y: 0.3, angle: 0 } } : b.id === 'x-heater' ? { ...b, shapes: [{ type: 'box' as const, hw: 7, hh: 0.15 }] } : b)) };
    const again = new Set<string>();
    run(validateScene(down), 6, (s) => s.burning().forEach((id) => again.add(id)));
    expect(again.has('x-rubber')).toBe(true);
  });
});

describe('fire, smoke and fog as drawings', () => {
  const drawn = (id: string, role: 'fire' | 'smoke' | 'fog', x: number, y: number, hw: number, hh: number): BodyDef => box(id, 'wood', x, y, hw, hh, { kind: 'fixed', props: { role } });

  it('none of them is solid: a ball falls straight through each, and they stay where they are drawn even as moving things', () => {
    for (const role of ['smoke', 'fog', 'fire'] as const) {
      const { sim } = run(scene([ground, { ...drawn('a', role, 0, 2, 1, 0.5), kind: 'dynamic' }, box('b', 'stone', 0, 5, 0.2, 0.2)]), 3);
      expect(sim.state('b')!.y).toBeLessThan(0.3);
      expect(sim.state('a')!.y).toBeCloseTo(2, 6);
    }
  });

  it('a drawn fire never burns down, warms what is near, sets light to wood beside it and melts ice', () => {
    const { sim, events } = run(scene([ground, drawn('f', 'fire', 0, 0.4, 0.4, 0.4), box('w', 'wood', 0.9, 0.3, 0.3, 0.3), box('far', 'wood', 6, 0.3, 0.3, 0.3)]), 4);
    expect(sim.warmth(0, 0.4)).toBeGreaterThan(200);
    expect(sim.warmth(6, 0.3)).toBeCloseTo(66, 3);
    expect(events.some((e) => e.kind === 'burn' && e.body === 'w')).toBe(true);
    expect(sim.burning()).toEqual(['w']);
    expect(sim.melted.has('f')).toBe(false);
    expect(sim.doused()).toEqual([]);

    const ice = (near: boolean) => run(scene([ground, ...(near ? [drawn('f', 'fire', 0, 0.4, 0.4, 0.4)] : []), box('i', 'ice', 1, 0.2, 0.2, 0.2)]), 16).sim.melted.get('i');
    expect(ice(true)).toBeNull();
    expect(ice(false)).not.toBeNull();
    // Smoke and fog are not hot.
    expect(run(scene([ground, drawn('s', 'smoke', 0, 0.4, 0.4, 0.4), drawn('g', 'fog', 2, 0.4, 0.4, 0.4)]), 1).sim.warmth(0, 0.4)).toBeCloseTo(66, 3);
  });

  it('whatever moves into the flames is reported, which is what fails a puzzle', () => {
    const { events } = run(scene([ground, drawn('f', 'fire', 0, 0.4, 0.6, 0.4), box('b', 'stone', 0, 3, 0.2, 0.2)]), 2);
    expect(events.some((e) => e.kind === 'fire' && e.body === 'f' && e.other === 'b')).toBe(true);
    const none = run(scene([ground, drawn('s', 'smoke', 0, 0.4, 0.6, 0.4), box('b', 'stone', 0, 3, 0.2, 0.2)]), 2).events;
    expect(none.some((e) => e.kind === 'fire')).toBe(false);
  });

  it('loose water puts a drawn fire out for good: it stops warming and stops catching things', () => {
    const tap = box('t', 'steel', 0, 3, 0.3, 0.25, { kind: 'fixed', props: { role: 'tap', dir: 3 } });
    const { sim, events } = run(scene([ground, drawn('f', 'fire', 0, 0.4, 0.5, 0.4), tap]), 4);
    expect(sim.doused()).toEqual(['f']);
    expect(events.filter((e) => e.kind === 'douse')).toHaveLength(1);
    expect(sim.warmth(0, 0.4)).toBeCloseTo(66, 3);
    const chain = new ChainLog(scene([]));
    chain.step(events, () => undefined);
    expect(chain.kinds).toContain('douse');
  });
});

describe('air carries smoke, fog and fire', () => {
  const drawn = (id: string, role: 'fire' | 'smoke' | 'fog' | 'water', x: number, y: number, hw: number, hh: number): BodyDef => box(id, 'wood', x, y, hw, hh, { kind: 'fixed', props: { role } });
  const fan = (x: number, y: number, dir = 0): BodyDef => box('fan', 'steel', x, y, 0.3, 0.6, { kind: 'fixed', props: { role: 'fan', dir } });

  it('smoke and fog stay put in still air, drift with the wind, and are blown along by a fan', () => {
    const still = run(scene([ground, drawn('s', 'smoke', 0, 2, 1, 1), drawn('g', 'fog', 5, 2, 1, 1)]), 3).sim;
    expect(still.state('s')!.x).toBeCloseTo(0, 6);
    expect(still.state('g')!.x).toBeCloseTo(5, 6);
    const windy = run(scene([ground, drawn('s', 'smoke', 0, 2, 1, 1), drawn('g', 'fog', 5, 2, 1, 1)], [], { wind: 1 }), 3).sim;
    expect(windy.state('s')!.x).toBeGreaterThan(1);
    expect(windy.state('g')!.x).toBeGreaterThan(6);
    expect(windy.state('s')!.y).toBeCloseTo(2, 6);
    expect(run(scene([ground, drawn('s', 'smoke', 0, 2, 1, 1)], [], { wind: -1 }), 3).sim.state('s')!.x).toBeLessThan(-1);
    // A fan pushes what is in front of it, not what is behind or off to one side.
    const blown = run(scene([ground, fan(0, 2), drawn('s', 'smoke', 2, 2, 0.5, 0.5), drawn('g', 'fog', -3, 2, 0.5, 0.5), drawn('h', 'fog', 2, 6, 0.5, 0.5)]), 2).sim;
    expect(blown.state('s')!.x).toBeGreaterThan(4);
    expect(blown.state('g')!.x).toBeCloseTo(-3, 6);
    expect(blown.state('h')!.x).toBeCloseTo(2, 6);
    // Things still pass through a cloud that is moving.
    const through = run(scene([ground, drawn('s', 'smoke', 0, 1, 3, 1), box('b', 'stone', 0, 4, 0.2, 0.2)], [], { wind: 1 }), 3).sim;
    expect(through.state('b')!.y).toBeLessThan(0.3);
  });

  it('a fire lights wood that is close, not wood that is a little further off', () => {
    const lit = (gap: number) => run(scene([ground, drawn('f', 'fire', 0, 0.4, 0.4, 0.4), box('w', 'wood', 0.4 + gap + 0.3, 0.3, 0.3, 0.3)]), 5).sim.burning();
    expect(lit(0.2)).toEqual(['w']);
    expect(lit(0.6)).toEqual([]);
  });

  it('wind carries fire: it reaches further downwind and less far upwind', () => {
    const lit = (side: 1 | -1, gap: number, wind: number) => run(scene([ground, drawn('f', 'fire', 0, 0.4, 0.4, 0.4), box('w', 'wood', side * (0.4 + gap + 0.3), 0.3, 0.3, 0.3)], [], { wind }), 5).sim.burning();
    // Out of reach in still air, but downwind of the fire it catches.
    expect(lit(1, 0.6, 0)).toEqual([]);
    expect(lit(1, 0.6, 2)).toEqual(['w']);
    expect(lit(-1, 0.6, -2)).toEqual(['w']);
    // Upwind, even wood that would have caught in still air is safe.
    expect(lit(-1, 0.2, 0)).toEqual(['w']);
    expect(lit(-1, 0.2, 2)).toEqual([]);
  });

  it('a fan carries fire the way it blows, and from one burning thing to the next', () => {
    // Fixed in place, so that the fan cannot simply slide them along.
    const row = [box('a', 'wood', 1.2, 0.3, 0.3, 0.3, { kind: 'fixed' }), box('b', 'wood', 2.3, 0.3, 0.3, 0.3, { kind: 'fixed' })];
    // The planks are too far apart for fire to cross in still air: only the first, beside the fire, burns.
    const calm = run(scene([ground, drawn('f', 'fire', 0.3, 0.4, 0.4, 0.4), ...row]), 8).sim.burning();
    expect(calm).toEqual(['a']);
    const fanned = run(scene([ground, fan(-2, 0.6), drawn('f', 'fire', 0.3, 0.4, 0.4, 0.4), ...row]), 8).sim.burning();
    expect(fanned.sort()).toEqual(['a', 'b']);
  });

  it('a fire drawn in still water is out from the start: it warms nothing and lights nothing', () => {
    const { sim, events } = run(scene([ground, drawn('pool', 'water', 0, 1, 3, 1), drawn('f', 'fire', 0, 0.4, 0.4, 0.4), box('w', 'wood', 0.9, 2.3, 0.3, 0.3)]), 4);
    expect(sim.doused()).toEqual(['f']);
    expect(sim.burning()).toEqual([]);
    expect(sim.warmth(0, 0.4)).toBeCloseTo(66, 3);
    expect(events.some((e) => e.kind === 'fire')).toBe(false);
    // One that only dips a corner in keeps burning.
    const edge = run(scene([ground, drawn('pool', 'water', 0, 0.1, 3, 0.1), drawn('f', 'fire', 0, 1, 0.4, 1)]), 2).sim;
    expect(edge.doused()).toEqual([]);
  });
});
