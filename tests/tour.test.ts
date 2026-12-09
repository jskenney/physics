import { describe, expect, it } from 'vitest';
import { mathml, plain } from '../src/explain/math';
import { GRADES, gradeOf, lesson, LESSONS, tourRecord } from '../src/levels/tour';
import { createPlanckWorld } from '../src/physics/planck';
import { validateScene } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';

describe('Physics Tour', () => {
  it('has three ranges of grade, from the youngest to high school, each with a level of explanation', () => {
    expect(GRADES.map((g) => [g.id, g.level])).toEqual([['k3', 'little'], ['g48', 'explorer'], ['g912', 'master']]);
    expect(gradeOf('nonsense')).toBe('g48');
    expect(gradeOf('k3')).toBe('k3');
  });

  it('has lessons with unique names, found by id', () => {
    expect(LESSONS.length).toBeGreaterThanOrEqual(15);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    expect(lesson('pendulum')!.title).toBe('Pendulums');
    expect(lesson('nope')).toBeUndefined();
    expect(tourRecord('falling')).toBe('tour-falling');
  });

  for (const l of LESSONS) {
    describe(l.title, () => {
      it('is a valid scene whose followed object is there and can move', () => {
        const doc = l.build();
        expect(() => validateScene(doc)).not.toThrow();
        const followed = doc.bodies.find((b) => b.id === l.follow);
        expect(followed, l.follow).toBeDefined();
        expect(followed!.kind).toBe('dynamic');
      });

      it('is written for every range of grade, with formulas for the oldest that all read and typeset', () => {
        for (const g of GRADES) {
          const t = l.text[g.id];
          for (const part of [t.idea, t.watch, t.why]) expect(part.length, `${l.id} ${g.id}`).toBeGreaterThan(20);
          for (const f of t.formulas ?? []) {
            expect(plain(f).length).toBeGreaterThan(2);
            expect(mathml(f)).toMatch(/^<mrow>.+<\/mrow>$/);
            // Nothing left over from the notation.
            expect(plain(f)).not.toMatch(/[{}~"]/);
          }
        }
        // The youngest get words only; high school always gets the formulas.
        expect(l.text.k3.formulas ?? []).toHaveLength(0);
        expect(l.text.g912.formulas!.length).toBeGreaterThanOrEqual(2);
        // Younger text is plainer: no symbols in the K–3 words.
        expect(`${l.text.k3.idea} ${l.text.k3.watch} ${l.text.k3.why}`).not.toMatch(/[=Σ√²]|m\/s/);
        expect(l.try.length).toBeGreaterThan(10);
      });

      it('runs for its time without the followed object leaving the page', () => {
        const doc = validateScene(l.build());
        const sim = new Simulation(doc, createPlanckWorld);
        sim.watch(l.follow, true);
        for (let i = 0; i < Math.round((l.after + 1) / STEP); i++) sim.stepOnce();
        const s = sim.state(l.follow);
        // Ice may have melted away: that is the lesson.
        if (l.id !== 'heat') {
          expect(s).toBeDefined();
          expect(Math.abs(s!.x)).toBeLessThan(40);
          expect(s!.y).toBeGreaterThan(-5);
          expect(s!.y).toBeLessThan(40);
        }
      });
    });
  }

  it('the demonstrations show what their lessons say', () => {
    const run = (id: string, seconds: number) => {
      const l = lesson(id)!;
      const doc = validateScene(l.build());
      const sim = new Simulation(doc, createPlanckWorld);
      sim.watch(l.follow, true);
      for (let i = 0; i < Math.round(seconds / STEP); i++) sim.stepOnce();
      return sim;
    };
    // Keep on moving: after the kick the ball keeps its speed, with no force on it.
    const drift = run('first-law', 3);
    expect(drift.state('x-ball')!.vx).toBeCloseTo(3, 1);
    expect(drift.forces()).toEqual([]);
    // Weight: the block is held up with its own weight.
    const rest = run('weight', 2);
    expect(rest.forces().find((f) => f.kind === 'press')!.fy).toBeCloseTo(-rest.forces().find((f) => f.kind === 'gravity')!.fy, 1);
    // Collisions: the first ball hands its motion on, and the heavy steel ball ends up moving slowly.
    const hit = run('collision', 4);
    expect(hit.state('x-target')!.vx).not.toBeCloseTo(0, 1);
    expect(hit.state('x-heavy')!.vx).toBeGreaterThan(0.2);
    expect(hit.state('x-heavy')!.vx).toBeLessThan(3);
    // Springs: the heavy ball hangs lower.
    const hung = run('spring', 6);
    expect(hung.state('x-heavy')!.y).toBeLessThan(hung.state('x-light')!.y - 0.1);
    // Gears: opposite ways, the big one at half the speed.
    const geared = run('gears', 2);
    expect(geared.state('x-big')!.omega / geared.state('x-small')!.omega).toBeCloseTo(-0.5, 1);
  });
});
