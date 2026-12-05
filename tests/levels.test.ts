import { describe, expect, it } from 'vitest';
import { NO_BUILD } from '../src/levels/kit';
import { attempt, withPieces } from '../src/levels/play';
import { WORLD1 } from '../src/levels/world1';
import { MarbleRun, marbleStart, insideCup, CUP, DISPENSER } from '../src/levels/marbles';
import { PROMPTS } from '../src/levels/prompts';
import { WORLD2 } from '../src/levels/world2';
import { WORLD3 } from '../src/levels/world3';
import { INVENTIONS } from '../src/save/progress';
import { Simulation } from '../src/sim/simulation';
import type { LevelDef } from '../src/levels/kit';
import { Evaluator } from '../src/objectives/evaluator';
import type { BodyState } from '../src/physics/adapter';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, validateScene, type GoalDef } from '../src/scene/schema';

const LEVELS = [...WORLD1, ...WORLD2, ...WORLD3];

describe('Adventure levels', () => {
  it('has ten levels in World 1, eight in World 2 and six in World 3, numbered in order with unique ids', () => {
    expect(WORLD1).toHaveLength(10);
    expect(WORLD2).toHaveLength(8);
    expect(WORLD3).toHaveLength(6);
    for (const l of WORLD3) expect(l.world).toBe(3);
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(24);
    LEVELS.forEach((l, i) => expect(l.number).toBe(i + 1));
    for (const l of WORLD1) expect(l.world).toBe(1);
    for (const l of WORLD2) expect(l.world).toBe(2);
  });

  for (const level of LEVELS) checkLevel(level, 2);
});

describe('Inventor Workshop challenges', () => {
  it('are numbered in order, have unique ids, and match the count the achievement asks for', () => {
    expect(PROMPTS).toHaveLength(INVENTIONS);
    PROMPTS.forEach((p, i) => expect(p.number).toBe(i + 1));
    expect(new Set([...LEVELS, ...PROMPTS].map((l) => l.id)).size).toBe(LEVELS.length + PROMPTS.length);
  });
  for (const prompt of PROMPTS) checkLevel(prompt, 1);
});

function checkLevel(level: LevelDef, solutions: number) {
    describe(`${level.id} ${level.title}`, () => {
      it('is a valid scene with a ball and a goal', () => {
        const doc = level.scene();
        expect(() => validateScene(JSON.parse(JSON.stringify(doc)))).not.toThrow();
        for (const g of doc.goals) expect(doc.bodies.find((b) => b.id === g.body)?.kind).toBe('dynamic');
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
          const allowed = (type: string, motor: boolean) => (type === 'weld' ? ['weld'] : type === 'revolute' ? (motor ? ['motor'] : ['pin', 'wheel']) : [type]);
          for (const j of build.joints) expect(level.rules.tools.some((t) => allowed(j.type, j.params?.motor ?? false).includes(t))).toBe(true);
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

  it('with no goals nothing is ever complete', () => {
    const e = new Evaluator([], doc);
    e.step(at(0, 0), 1 / 60, 0);
    expect(e.complete).toBe(false);
  });
});

describe('level scenery', () => {
  it('is all locked, so players cannot erase the puzzle itself', () => {
    for (const level of [...LEVELS, ...PROMPTS]) {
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
