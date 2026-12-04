import { describe, expect, it } from 'vitest';
import { NO_BUILD } from '../src/levels/kit';
import { attempt, withPieces } from '../src/levels/play';
import { WORLD1 } from '../src/levels/world1';
import { WORLD2 } from '../src/levels/world2';
import { Evaluator } from '../src/objectives/evaluator';
import type { BodyState } from '../src/physics/adapter';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, validateScene, type GoalDef } from '../src/scene/schema';

const LEVELS = [...WORLD1, ...WORLD2];

describe('Adventure levels', () => {
  it('has ten levels in World 1 and eight in World 2, numbered in order with unique ids', () => {
    expect(WORLD1).toHaveLength(10);
    expect(WORLD2).toHaveLength(8);
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(18);
    LEVELS.forEach((l, i) => expect(l.number).toBe(i + 1));
    for (const l of WORLD1) expect(l.world).toBe(1);
    for (const l of WORLD2) expect(l.world).toBe(2);
  });

  for (const level of LEVELS) {
    describe(`${level.number}. ${level.title}`, () => {
      it('is a valid scene with a ball and a goal', () => {
        const doc = level.scene();
        expect(() => validateScene(JSON.parse(JSON.stringify(doc)))).not.toThrow();
        for (const g of doc.goals) expect(doc.bodies.find((b) => b.id === g.body)?.kind).toBe('dynamic');
        expect(doc.goals.length).toBeGreaterThan(0);
      });

      it('does not solve itself', () => {
        expect(attempt(level, NO_BUILD, createPlanckWorld, 25).solved).toBe(false);
      });

      it('has at least two different solutions, built only from allowed materials and parts', () => {
        expect(level.solutions.length).toBeGreaterThanOrEqual(2);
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
});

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
    for (const level of LEVELS) {
      const doc = level.scene();
      for (const b of doc.bodies) expect(b.locked, `${level.id} ${b.id}`).toBe(true);
      for (const j of doc.joints) expect(j.locked, `${level.id} ${j.id}`).toBe(true);
    }
  });
});
