import { describe, expect, it } from 'vitest';
import { NO_BUILD } from '../src/levels/kit';
import { attempt, withPieces } from '../src/levels/play';
import { WORLD1 } from '../src/levels/world1';
import { MarbleRun, marbleStart, insideCup, CUP, DISPENSER } from '../src/levels/marbles';
import { CHAINS } from '../src/levels/chains';
import { ENGINEERING, RESCUE } from '../src/levels/missions';
import { PROMPTS } from '../src/levels/prompts';
import { breach, pieceCount } from '../src/levels/rules';
import { SETS } from '../src/levels/sets';
import { WORLD2 } from '../src/levels/world2';
import { WORLD3 } from '../src/levels/world3';
import { WORLD4 } from '../src/levels/world4';
import { WORLD5 } from '../src/levels/world5';
import { WORLD6 } from '../src/levels/world6';
import { BIG, FAN_AT, SMALL, STAR, WORLD7 } from '../src/levels/world7';
import { WORLD8 } from '../src/levels/world8';
import { pieces, rule } from '../src/levels/kit';
import { CHALLENGES, INVENTIONS } from '../src/save/progress';
import { Simulation } from '../src/sim/simulation';
import type { LevelDef } from '../src/levels/kit';
import { Evaluator } from '../src/objectives/evaluator';
import type { BodyState } from '../src/physics/adapter';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, MINE, validateScene, type BodyDef, type GoalDef } from '../src/scene/schema';

const LEVELS = [...WORLD1, ...WORLD2, ...WORLD3, ...WORLD4, ...WORLD5, ...WORLD6, ...WORLD7, ...WORLD8];

describe('Adventure levels', () => {
  it('has ten levels in World 1, eight in World 2, six in World 3 and five each in Worlds 4 and 5, numbered in order with unique ids', () => {
    expect(WORLD1).toHaveLength(10);
    expect(WORLD2).toHaveLength(8);
    expect(WORLD3).toHaveLength(6);
    for (const l of WORLD3) expect(l.world).toBe(3);
    expect(WORLD4).toHaveLength(5);
    expect(WORLD5).toHaveLength(5);
    for (const l of WORLD4) expect(l.world).toBe(4);
    for (const l of WORLD5) expect(l.world).toBe(5);
    [WORLD6, WORLD7, WORLD8].forEach((w, i) => {
      expect(w).toHaveLength(i === 1 ? 7 : 5);
      for (const l of w) {
        expect(l.world).toBe(6 + i);
        expect(l.id.startsWith(`w${6 + i}-`)).toBe(true);
      }
    });
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(51);
    LEVELS.forEach((l, i) => expect(l.number).toBe(i + 1));
    for (const l of WORLD1) expect(l.world).toBe(1);
    for (const l of WORLD2) expect(l.world).toBe(2);
  });

  for (const level of LEVELS) checkLevel(level, 2);
});

describe('worlds with their own gravity, wind and rules', () => {
  it('World 7 has the gravity its puzzles talk about, and nowhere else does', () => {
    expect(WORLD7.map((l) => Math.abs(l.scene().world.gravity[1]))).toEqual([1.6, 0, 0, 24, 0, 0, 0]);
    for (const l of [...WORLD1, ...WORLD2, ...WORLD3, ...WORLD4, ...WORLD5, ...WORLD6, ...WORLD8]) expect(l.scene().world.gravity, l.id).toEqual([0, -9.8]);
    expect(WORLD6[0]!.scene().world.wind).toBe(2);
  });
  it('every World 8 puzzle lets the player write rules, and the machinery in it is the level\'s own', () => {
    for (const l of WORLD8) {
      expect(l.rules.auto, l.id).toBe(true);
      const doc = l.scene();
      expect(doc.joints.every((j) => j.locked), l.id).toBe(true);
      // Any rules a level comes with are its own, and cannot be changed.
      expect((doc.automation ?? []).every((r) => r.locked), l.id).toBe(true);
    }
    for (const l of LEVELS.filter((x) => x.world !== 8)) expect(l.rules.auto, l.id).toBeUndefined();
  });
  it('in World 8 the wrong rule is a wrong answer: the order and the timing matter', () => {
    const tryRules = (level: LevelDef, write: () => void) => attempt(level, pieces(() => (write(), []))(), createPlanckWorld, 25).solved;
    // Wait For It: sending the lift up at once leaves the crate behind.
    expect(tryRules(WORLD8[1]!, () => rule({ on: 0 }, 'on', 1))).toBe(false);
    // Third Time Lucky: lifting the bridge at once puts the wrong crate in the bin; lifting it after one crate does too.
    expect(tryRules(WORLD8[2]!, () => rule({ on: 2 }, 'on', 1))).toBe(false);
    expect(tryRules(WORLD8[2]!, () => rule({ on: 0 }, 'on', 1))).toBe(false);
    // Safe Passage: neither half of the answer works alone. Going up when the crate arrives runs into the beam;
    // going up when D is off happens at the very start, before the crate is there.
    const hit = attempt(WORLD8[3]!, pieces(() => (rule({ on: 0 }, 'on', 2), []))(), createPlanckWorld, 25);
    expect(hit.solved).toBe(false);
    expect(hit.failed).toBe('hurt');
    expect(tryRules(WORLD8[3]!, () => rule({ off: 3 }, 'on', 2))).toBe(false);
    expect(tryRules(WORLD8[3]!, () => rule({ on: 3 }, 'on', 2))).toBe(false);
    expect(tryRules(WORLD8[3]!, () => rule({ on: 0 }, 'on', 2, 3))).toBe(false);
    // The Grand Machine: raising the lift before the ball is on it, or never lifting the gate.
    expect(tryRules(WORLD8[4]!, () => (rule({ on: 0 }, 'on', 1), rule({ on: 0 }, 'on', 2), rule({ on: 0 }, 'on', 3)))).toBe(false);
    expect(tryRules(WORLD8[4]!, () => (rule({ on: 0 }, 'on', 1), rule({ on: 1 }, 'on', 2, 3)))).toBe(false);
  });
  it('Heavy Lifting: a wooden thruster the same size as the foam one cannot lift itself on the giant planet', () => {
    const level = WORLD7[3]!;
    const foam = level.solutions[1]!.build();
    const wood = { ...foam, bodies: foam.bodies.map((b) => ({ ...b, material: 'wood' })) };
    expect(attempt(level, foam, createPlanckWorld, 10).solved).toBe(true);
    expect(attempt(level, wood, createPlanckWorld, 10).solved).toBe(false);
  });
});

describe('orbit puzzles', () => {
  const orbit = WORLD7[5]!;
  const sling = WORLD7[6]!;
  const withBody = (level: LevelDef, body: BodyDef) => attempt(level, { bodies: [body], joints: [] }, createPlanckWorld, 25).solved;
  it('Into Orbit: only a gentle sideways throw goes round; harder ones fly off, and a push straight down lands', () => {
    const launcher = (kick: number | undefined, dir: number): BodyDef => ({ id: 'l', kind: 'dynamic', material: 'foam', shapes: [{ type: 'box', hw: 0.15, hh: 0.15 }], pose: { x: dir === 3 ? 0 : 0.43, y: dir === 3 ? 4.83 : 4.4, angle: 0 }, props: { role: 'launcher', dir, ...(kick ? { kick } : {}) } });
    expect(withBody(orbit, launcher(3, 2))).toBe(true);
    expect(withBody(orbit, launcher(6, 2))).toBe(false);
    expect(withBody(orbit, launcher(undefined, 2))).toBe(false);
    expect(withBody(orbit, launcher(3, 3))).toBe(false);
  });
  it('Into Orbit: the fan answer has room for error either way, and a fan too near or too far does not work', () => {
    const fan = (x: number): BodyDef => ({ id: 'f', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 0.3, hh: 0.5 }], pose: { x: x + 0.3, y: 4.4, angle: 0 }, props: { role: 'fan', dir: 2 } });
    for (const x of [FAN_AT - 0.3, FAN_AT, FAN_AT + 0.3]) expect(withBody(orbit, fan(x)), `fan at ${x}`).toBe(true);
    expect(withBody(orbit, fan(1))).toBe(false);
    expect(withBody(orbit, fan(5))).toBe(false);
  });
  it('Slingshot: each planet answer works a metre either side of where it is recorded, and a planet in the wrong place misses', () => {
    const planet = (x: number, y: number, r: number): BodyDef => ({ id: 'p', kind: 'fixed', material: 'stone', shapes: [{ type: 'circle', r }], pose: { x, y, angle: 0 }, props: { role: 'planet' } });
    for (const p of [BIG, SMALL]) for (const dx of [-1, 0, 1]) expect(withBody(sling, planet(p.c[0] + dx, p.c[1], p.r)), `r${p.r} moved ${dx}`).toBe(true);
    // Above the path it bends the ball the wrong way; too far below it hardly bends it; in the path it is hit.
    expect(withBody(sling, planet(-1, 7, 2.5))).toBe(false);
    expect(withBody(sling, planet(-1, -9, 1.5))).toBe(false);
    expect(withBody(sling, planet(-1, 3, 1.5))).toBe(false);
    expect(sling.scene().goals[0]!.zone).toMatchObject({ x: STAR[0], y: STAR[1] });
  });
});

describe('puzzles that were reworked to do what their names say', () => {
  it('Moon Hop: the ball really jumps the crater, high over the star, and lands beyond it', () => {
    const level = WORLD7[0]!;
    const sim = new Simulation(withPieces(level, NO_BUILD), createPlanckWorld);
    let top = -9;
    let overStar = 0;
    let landed: number | null = null;
    for (let i = 0; i < 700 && landed === null; i++) {
      sim.stepOnce();
      const b = sim.state('ball')!;
      if (b.x > -3.9) top = Math.max(top, b.y);
      if (!overStar && b.x >= 2) overStar = b.y;
      if (b.x > 1 && b.y < 0.35) landed = b.x;
    }
    // The crater is 4.9 m across; the star is 1 m past its far edge.
    expect(top).toBeGreaterThan(2);
    expect(overStar).toBeGreaterThan(1.3);
    expect(landed).toBeGreaterThan(3.2);
  });
  it('the slower answers now take a reasonable time to watch', () => {
    for (const level of [WORLD6[0]!, WORLD7[4]!]) for (const s of level.solutions) expect(attempt(level, s.build(), createPlanckWorld, 25).time, `${level.id}: ${s.name}`).toBeLessThan(13);
  });
});

describe('Inventor Workshop challenges', () => {
  it('are numbered in order, have unique ids, and match the count the achievement asks for', () => {
    expect(PROMPTS).toHaveLength(INVENTIONS);
    PROMPTS.forEach((p, i) => expect(p.number).toBe(i + 1));
    expect(new Set([...LEVELS, ...PROMPTS].map((l) => l.id)).size).toBe(LEVELS.length + PROMPTS.length);
  });
  for (const prompt of PROMPTS) checkLevel(prompt, 1);
});

describe('Engineering Challenges and Rescue Missions', () => {
  const all = [...ENGINEERING, ...RESCUE];
  it('are numbered in order, have unique ids, and match the counts the achievements ask for', () => {
    expect(ENGINEERING).toHaveLength(CHALLENGES['eng-']);
    expect(RESCUE).toHaveLength(CHALLENGES['res-']);
    for (const set of [ENGINEERING, RESCUE]) set.forEach((p, i) => expect(p.number).toBe(i + 1));
    for (const l of ENGINEERING) expect(l.id.startsWith('eng-')).toBe(true);
    for (const l of RESCUE) expect(l.id.startsWith('res-')).toBe(true);
    const everything = [...LEVELS, ...SETS.flatMap((s) => s.levels)];
    expect(new Set(everything.map((l) => l.id)).size).toBe(everything.length);
    expect(SETS.map((s) => s.levels.length)).toEqual([PROMPTS.length, ENGINEERING.length, RESCUE.length, CHAINS.length]);
  });

  it('every engineering challenge limits the pieces, and every recorded build keeps to the limit and the building space', () => {
    for (const level of all) {
      if (level.id.startsWith('eng-')) expect(level.rules.maxPieces, level.id).toBeGreaterThan(0);
      for (const s of level.solutions) {
        const base = withPieces(level, NO_BUILD);
        const built = withPieces(level, s.build());
        expect(pieceCount(base), level.id).toBe(0);
        expect(breach(level.rules, built, base), `${level.id}: ${s.name}`).toBeNull();
      }
    }
  });

  it('every rescue asks for a gentle arrival, and a careless attempt is a failure, not just a miss', () => {
    for (const level of RESCUE) expect(level.scene().goals.every((g) => (g.gentle ?? 0) > 0), level.id).toBe(true);
    // Hedgehog Home with nothing built: the hedgehog rolls off the cliff and lands hard.
    const drop = attempt(RESCUE[0]!, NO_BUILD, createPlanckWorld, 20);
    expect(drop.solved).toBe(false);
    expect(drop.failed).toBe('bumped');
    // Egg Drop with a stone slab to land on: the box breaks.
    const eggs = ENGINEERING[1]!;
    const hard = attempt(eggs, { bodies: [{ id: 'slab', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw: 2, hh: 0.3 }], pose: { x: 0, y: 0.3, angle: 0 } }], joints: [] }, createPlanckWorld, 20);
    expect(hard.solved).toBe(false);
    expect(hard.failed).toBe('broke');
  });

  for (const level of ENGINEERING) checkLevel(level, 1);
  for (const level of RESCUE) checkLevel(level, 2);
});

describe('Chain Reaction Workshop', () => {
  it('has the number of challenges its achievement asks for, each asking for more kinds of thing than the last', () => {
    expect(CHAINS).toHaveLength(CHALLENGES['chain-']);
    const need = CHAINS.map((l) => l.scene().goals.find((g) => g.type === 'events')!.count!);
    expect(need).toEqual([2, 3, 5]);
    CHAINS.forEach((l, i) => {
      expect(l.number).toBe(i + 1);
      expect(l.id.startsWith('chain-')).toBe(true);
      expect(l.rules.fixed).toBe(true);
      expect(l.rules.roles).not.toContain('hazard');
    });
  });

  it('each recorded build really makes that many different kinds of thing happen, and only uses special parts on offer', () => {
    for (const l of CHAINS) {
      const need = l.scene().goals.find((g) => g.type === 'events')!.count!;
      const build = l.solutions[0]!.build();
      for (const b of build.bodies) if (b.props?.role) expect(l.rules.roles).toContain(b.props.role);
      const out = attempt(l, build, createPlanckWorld, 25);
      expect(out.solved, l.id).toBe(true);
      expect(out.chain.length, `${l.id}: ${out.chain.join(', ')}`).toBeGreaterThanOrEqual(need);
      expect(new Set(out.chain).size).toBe(out.chain.length);
    }
  });

  it('getting the ball home is not enough without the chain', () => {
    // Open Sesame with the ball simply pushed home by a conveyor under a ramp would need a signal anyway;
    // here a lone timer opens the flap (two kinds) but with no way down the ball never arrives.
    const l = CHAINS[0]!;
    const timerOnly = { bodies: [l.solutions[0]!.build().bodies[0]!], joints: [] };
    const out = attempt(l, timerOnly, createPlanckWorld, 15);
    expect(out.chain).toEqual(['timer', 'trapdoor']);
    expect(out.solved).toBe(false);
  });

  for (const level of CHAINS) checkLevel(level, 1);
});

describe('challenge rules', () => {
  const body = (id: string, x: number, locked = false) => ({ id, kind: 'dynamic' as const, material: 'wood', shapes: [{ type: 'box' as const, hw: 0.5, hh: 0.5 }], pose: { x, y: 0.5, angle: 0 }, ...(locked ? { locked } : {}) });
  const doc = (...bodies: ReturnType<typeof body>[]) => ({ ...emptyScene(), bodies });

  it('counts drawings and parts, but not the scenery', () => {
    const d = { ...doc(body('a', 0), body('b', 2), body('rock', 4, true)), joints: [{ id: 'j1', type: 'weld' as const, a: 'a', b: 'b', anchor: [1, 0.5] as [number, number] }, { id: 'j2', type: 'weld' as const, a: 'rock', b: null, anchor: [4, 0] as [number, number], locked: true }] };
    expect(pieceCount(d)).toBe(3);
  });

  it('refuses a piece too many, but never an edit that does not add one', () => {
    const rules = { tools: [], materials: ['wood'], maxPieces: 2 };
    const two = doc(body('a', 0), body('b', 2));
    const three = doc(body('a', 0), body('b', 2), body('c', 4));
    expect(breach(rules, two, doc(body('a', 0)))).toBeNull();
    expect(breach(rules, three, two)).toMatch(/2 pieces/);
    // Already over (an older save, say): moving or erasing is still allowed.
    expect(breach(rules, doc(body('a', 1), body('b', 2), body('c', 4)), three)).toBeNull();
    expect(breach(rules, two, three)).toBeNull();
  });

  it('refuses building or moving outside the building space, and leaves untouched pieces alone', () => {
    const rules = { tools: [], materials: ['wood'], area: { minX: -2, minY: 0, maxX: 2, maxY: 4 } };
    const inside = body('a', 0);
    const start = doc(inside);
    expect(breach(rules, start, doc())).toBeNull();
    expect(breach(rules, doc(inside, body('b', 3)), start)).toMatch(/dashed box/);
    expect(breach(rules, doc({ ...inside, pose: { x: 1.8, y: 0.5, angle: 0 } }), start)).toMatch(/dashed box/);
    // Something already outside does not block another, allowed edit; scenery never counts.
    const stray = body('s', 9);
    expect(breach(rules, doc(stray, inside, body('rock', 9, true)), doc(stray))).toBeNull();
  });
});

function checkLevel(level: LevelDef, solutions: number) {
    describe(`${level.id} ${level.title}`, () => {
      it('is a valid scene with a ball and a goal', () => {
        const doc = level.scene();
        expect(() => validateScene(JSON.parse(JSON.stringify(doc)))).not.toThrow();
        for (const g of doc.goals) if (g.body !== MINE) expect(doc.bodies.find((b) => b.id === g.body)?.kind).toBe('dynamic');
        expect(doc.goals.length).toBeGreaterThan(0);
      });

      it('does not solve itself', () => {
        expect(attempt(level, NO_BUILD, createPlanckWorld, 25).solved).toBe(false);
      });

      it('has recorded solutions, built only from allowed materials and parts', () => {
        expect(level.solutions.length).toBeGreaterThanOrEqual(solutions);
        for (const s of level.solutions) {
          const build = s.build();
          for (const b of build.bodies) expect(level.rules.materials).toContain(b.material);
          // Special behaviours must be on offer; a gear comes from the Gear tool; fixed pieces only where allowed.
          for (const b of build.bodies) {
            if (b.props?.role === 'gear') expect(level.rules.tools, `${level.id}: gear`).toContain('gear');
            else if (b.props?.role) expect(level.rules.roles ?? [], `${level.id}: ${b.props.role}`).toContain(b.props.role);
            if (b.kind !== 'dynamic') expect(level.rules.fixed, `${level.id}: fixed piece`).toBe(true);
          }
          const gears = new Set(build.bodies.filter((b) => b.props?.role === 'gear').map((b) => b.id));
          const allowed = (j: { type: string; a: string; params?: { motor?: boolean } }) => (j.type === 'weld' ? ['weld'] : j.type === 'revolute' ? (j.params?.motor ? ['motor'] : gears.has(j.a) ? ['gear'] : ['pin', 'wheel']) : [j.type]);
          for (const j of build.joints) expect(level.rules.tools.some((t) => allowed(j).includes(t)), `${level.id}: ${j.type}`).toBe(true);
          // Rules only where the level lets the player write them.
          if (build.rules?.length) expect(level.rules.auto, `${level.id}: rules`).toBe(true);
          // Nothing is built outside the dashed box, where there is one.
          expect(breach(level.rules, withPieces(level, build), withPieces(level, NO_BUILD)), `${level.id}: ${s.name}`).toBeNull();
          expect(() => validateScene(withPieces(level, build))).not.toThrow();
        }
      });

      for (const s of level.solutions) {
        it(`is solved by: ${s.name}`, () => {
          expect(attempt(level, s.build(), createPlanckWorld, 25).solved).toBe(true);
        });
      }

      it('plays out the same way every time', () => {
        const a = attempt(level, level.solutions[0]!.build(), createPlanckWorld, 25);
        const b = attempt(level, level.solutions[0]!.build(), createPlanckWorld, 25);
        expect(b).toEqual(a);
        expect(withPieces(level, NO_BUILD).bodies.length).toBe(level.scene().bodies.length);
      });
    });
}

describe('goal evaluator', () => {
  const doc = emptyScene();
  doc.bodies = [{ id: 'ball', kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.3 }], pose: { x: 0, y: 0, angle: 0 } }];
  const at = (x: number, y: number, vx = 0): ((id: string) => BodyState | undefined) => (id) => (id === 'ball' ? { x, y, angle: 0, vx, vy: 0, omega: 0, awake: true } as BodyState : undefined);
  const reach: GoalDef = { id: 'star', type: 'reach', body: 'ball', zone: { shape: 'circle', x: 5, y: 0, r: 0.45 } };
  const stay: GoalDef = { id: 'nest', type: 'stay', body: 'ball', zone: { shape: 'box', minX: 4, maxX: 6, minY: -1, maxY: 1 }, seconds: 1, maxSpeed: 0.3 };

  it('a reach goal is met on touch and stays met', () => {
    const e = new Evaluator([reach], doc);
    e.step(at(4, 0), 1 / 60, 0.1);
    expect(e.complete).toBe(false);
    e.step(at(4.3, 0), 1 / 60, 0.2);
    expect(e.complete).toBe(true);
    expect(e.justDone).toEqual(['star']);
    expect(e.finishedAt).toBe(0.2);
    e.step(at(-9, 0), 1 / 60, 0.3);
    expect(e.complete).toBe(true);
    expect(e.justDone).toEqual([]);
  });

  it('a stay goal needs the body inside, calm, for the whole time', () => {
    const e = new Evaluator([stay], doc);
    for (let i = 0; i < 30; i++) e.step(at(5, 0), 1 / 60, i / 60);
    expect(e.progress.get('nest')!.fraction).toBeCloseTo(0.5, 1);
    e.step(at(5, 0, 2), 1 / 60, 0.6); // moving too fast: the clock restarts
    expect(e.progress.get('nest')!.fraction).toBe(0);
    for (let i = 0; i < 59; i++) e.step(at(5, 0), 1 / 60, 1 + i / 60);
    expect(e.complete).toBe(false);
    for (let i = 0; i < 3; i++) e.step(at(5, 0), 1 / 60, 2 + i / 60);
    expect(e.complete).toBe(true);
  });

  it('needs every goal, and reset clears progress', () => {
    const e = new Evaluator([reach, stay], doc);
    e.step(at(4.6, 0, 3), 1 / 60, 0.1);
    expect(e.progress.get('star')!.done).toBe(true);
    expect(e.complete).toBe(false);
    e.reset();
    expect(e.progress.get('star')!.done).toBe(false);
  });

  it('a goal about "anything you built" is met by any one of the player\'s things', () => {
    const mine: GoalDef = { id: 'far', type: 'reach', body: MINE, zone: { shape: 'box', minX: 4, maxX: 6, minY: -1, maxY: 1 } };
    const e = new Evaluator([mine], doc);
    const where: Record<string, number> = { a: 0, b: 5 };
    const get = (id: string) => (id in where ? ({ x: where[id]!, y: 0, angle: 0, vx: 0, vy: 0, omega: 0, awake: true, knock: 0 } as BodyState) : undefined);
    e.step(get, 1 / 60, 0.1, []);
    expect(e.complete).toBe(false);
    e.step(get, 1 / 60, 0.2, ['a']);
    expect(e.complete).toBe(false);
    e.step(get, 1 / 60, 0.3, ['a', 'gone', 'b']);
    expect(e.complete).toBe(true);
    expect(e.failed).toBeNull();
    expect(() => validateScene({ ...doc, goals: [mine] })).not.toThrow();
  });

  it('a hard knock on something that must arrive gently fails the attempt until reset', () => {
    const gentle: GoalDef = { ...reach, gentle: 5 };
    const e = new Evaluator([gentle], doc);
    const state = (x: number, knock: number) => () => ({ x, y: 0, angle: 0, vx: 0, vy: 0, omega: 0, awake: true, knock }) as BodyState;
    e.step(state(0, 4.9), 1 / 60, 0.1);
    expect(e.failed).toBeNull();
    e.step(state(0, 5.1), 1 / 60, 0.2);
    expect(e.failed).toEqual({ goal: 'star', body: 'ball', why: 'bumped' });
    // Arriving afterwards does not count.
    e.step(state(5, 0), 1 / 60, 0.3);
    expect(e.complete).toBe(false);
    e.reset();
    expect(e.failed).toBeNull();
    e.step(state(5, 0), 1 / 60, 0.1);
    expect(e.complete).toBe(true);
  });

  it('a goal\'s body that breaks fails the attempt', () => {
    const e = new Evaluator([stay], doc);
    e.step(at(0, 0), 1 / 60, 0.1);
    e.step(() => undefined, 1 / 60, 0.2);
    expect(e.failed).toEqual({ goal: 'nest', body: 'ball', why: 'broke' });
  });

  it('a goal that so many kinds of thing happen follows the count it is given', () => {
    const chain: GoalDef = { id: 'chain', type: 'events', body: MINE, count: 3, zone: { shape: 'circle', x: 0, y: 0, r: 0 } };
    expect(() => validateScene({ ...doc, goals: [chain] })).not.toThrow();
    expect(() => validateScene({ ...doc, goals: [{ ...chain, count: 0 }] })).toThrow(/count/);
    const e = new Evaluator([chain], doc);
    e.step(at(0, 0), 1 / 60, 0.1);
    expect(e.progress.get('chain')!.fraction).toBe(0);
    e.step(at(0, 0), 1 / 60, 0.2, [], { happened: 2 });
    expect(e.progress.get('chain')!.fraction).toBeCloseTo(2 / 3);
    expect(e.complete).toBe(false);
    e.step(at(0, 0), 1 / 60, 0.3, [], { happened: 4 });
    expect(e.complete).toBe(true);
  });

  it('touching a hazard fails the attempt for a thing with a goal still to reach, and for nothing else', () => {
    const e = new Evaluator([reach], doc);
    e.step(at(0, 0), 1 / 60, 0.1, [], { hazards: ['somethingElse'] });
    expect(e.failed).toBeNull();
    e.step(at(0, 0), 1 / 60, 0.2, [], { hazards: ['ball'] });
    expect(e.failed).toEqual({ goal: 'star', body: 'ball', why: 'hurt' });
    const done = new Evaluator([reach], doc);
    done.step(at(4.6, 0), 1 / 60, 0.1);
    done.step(at(4.6, 0), 1 / 60, 0.2, [], { hazards: ['ball'] });
    expect(done.failed).toBeNull();
    expect(done.complete).toBe(true);
  });

  it('with no goals nothing is ever complete', () => {
    const e = new Evaluator([], doc);
    e.step(at(0, 0), 1 / 60, 0);
    expect(e.complete).toBe(false);
  });
});

describe('level scenery', () => {
  it('is all locked, so players cannot erase the puzzle itself', () => {
    for (const level of [...LEVELS, ...SETS.flatMap((s) => s.levels)]) {
      const doc = level.scene();
      for (const b of doc.bodies) expect(b.locked, `${level.id} ${b.id}`).toBe(true);
      for (const j of doc.joints) expect(j.locked, `${level.id} ${j.id}`).toBe(true);
    }
  });
});

describe('Marble Run Studio', () => {
  const play = (count: number, gap: number, change: (doc: ReturnType<typeof marbleStart>) => ReturnType<typeof marbleStart> = (d) => d) => {
    const doc = validateScene(change(marbleStart()));
    const sim = new Simulation(doc, createPlanckWorld);
    const run = new MarbleRun();
    run.count = count;
    run.gap = gap;
    const cheers: number[] = [];
    for (let i = 0; i < 60 * 45 && !run.complete; i++) {
      sim.stepOnce();
      cheers.push(run.step(doc, sim).length);
    }
    return { run, sim, cheers };
  };

  it('the starting run is a valid scene with a dispenser and a cup', () => {
    const doc = validateScene(JSON.parse(JSON.stringify(marbleStart())));
    expect(doc.bodies.find((b) => b.id === DISPENSER)?.kind).toBe('decor');
    expect(doc.bodies.find((b) => b.id === CUP)?.kind).toBe('fixed');
  });

  for (const [count, gap] of [[1, 1], [3, 1], [5, 0.4], [10, 0.4], [10, 2]] as const) {
    it(`brings ${count} marble(s) home through the starting run, released ${gap} s apart`, () => {
      const { run, cheers } = play(count, gap);
      expect(run.released).toHaveLength(count);
      expect(run.home.size).toBe(count);
      // Each marble is counted exactly once.
      expect(cheers.reduce((a, b) => a + b, 0)).toBe(count);
    });
  }

  it('releases marbles on time, one per gap, and never more than asked for', () => {
    const doc = validateScene(marbleStart());
    const sim = new Simulation(doc, createPlanckWorld);
    const run = new MarbleRun();
    run.count = 3;
    run.gap = 2;
    const at: number[] = [];
    for (let i = 0; i < 60 * 8; i++) {
      sim.stepOnce();
      const before = run.released.length;
      run.step(doc, sim);
      if (run.released.length > before) at.push(sim.time);
    }
    expect(at.map((t) => Math.round(t))).toEqual([0, 2, 4]);
    run.reset();
    expect(run.released).toEqual([]);
    expect(run.home.size).toBe(0);
  });

  it('lets nothing go without a dispenser, and counts nothing without a cup', () => {
    expect(play(3, 0.4, (d) => ({ ...d, bodies: d.bodies.filter((b) => b.id !== DISPENSER) })).run.released).toHaveLength(0);
    const noCup = play(3, 0.4, (d) => ({ ...d, bodies: d.bodies.filter((b) => b.id !== CUP) })).run;
    expect(noCup.released).toHaveLength(3);
    expect(noCup.home.size).toBe(0);
  });

  it('marbles leave no trace in the construction: a reset clears them away', () => {
    const { run, sim } = play(3, 0.4);
    const id = run.released[0]!.id;
    expect(sim.state(id)).toBeDefined();
    sim.reset();
    expect(sim.state(id)).toBeUndefined();
  });

  it('knows the inside of the cup wherever it has been moved or turned', () => {
    expect(insideCup({ x: 0, y: 0, angle: 0 }, { x: 0.5, y: 0.5 })).toBe(true);
    expect(insideCup({ x: 0, y: 0, angle: 0 }, { x: 1.2, y: 0.5 })).toBe(false);
    expect(insideCup({ x: 0, y: 0, angle: 0 }, { x: 0, y: -0.2 })).toBe(false);
    expect(insideCup({ x: 10, y: 3, angle: Math.PI / 2 }, { x: 9.5, y: 3.4 })).toBe(true);
    expect(insideCup({ x: 10, y: 3, angle: Math.PI / 2 }, { x: 10.5, y: 3.4 })).toBe(false);
  });
});
