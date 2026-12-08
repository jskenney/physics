import { describe, expect, it } from 'vitest';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, validateScene, type BodyDef } from '../src/scene/schema';
import { Recorder, REWIND_SECONDS } from '../src/sim/recorder';
import { Simulation, STEP } from '../src/sim/simulation';

const ball = (id: string, x: number, y: number, material = 'wood'): BodyDef => ({ id, kind: 'dynamic', material, shapes: [{ type: 'circle', r: 0.3 }], pose: { x, y, angle: 0 } });
const ground: BodyDef = { id: 'ground', kind: 'fixed', material: 'earth', shapes: [{ type: 'box', hw: 30, hh: 0.5 }], pose: { x: 0, y: -0.5, angle: 0 } };

function recorded(bodies: BodyDef[], steps: number, each?: (sim: Simulation, i: number) => void) {
  const sim = new Simulation(validateScene({ ...emptyScene(), bodies }), createPlanckWorld);
  const rec = new Recorder();
  sim.onStep = () => rec.record(sim);
  for (let i = 0; i < steps; i++) {
    each?.(sim, i);
    sim.stepOnce();
  }
  return { sim, rec };
}

describe('recorder', () => {
  it('remembers where everything was at every step, exactly as the simulation had it', () => {
    const seen: { x: number; y: number }[] = [];
    const { rec } = recorded([ground, ball('b', 0, 5)], 90, (sim) => sim.steps && seen.push({ x: sim.state('b')!.x, y: sim.state('b')!.y }));
    expect(rec.length).toBe(90);
    for (const i of [0, 17, 60, 88]) {
      expect(rec.at(i, 'b')!.pose.y).toBeCloseTo(seen[i]!.y, 5);
      expect(rec.time(i)).toBeCloseTo((i + 1) * STEP, 9);
    }
    // Looking back changes nothing: the fixed ground is there too and has not moved.
    expect(rec.at(40, 'ground')!.pose).toEqual({ x: 0, y: -0.5, angle: 0 });
  });
  it('works out speed from how far the centre moved, matching the physics', () => {
    const { sim, rec } = recorded([ground, ball('b', 0, 20)], 60);
    const m = rec.at(59, 'b')!;
    expect(m.vy).toBeCloseTo(sim.state('b')!.vy, 1);
    expect(m.vx).toBeCloseTo(0, 5);
    // The very first remembered step has nothing before it to measure from.
    expect(rec.at(0, 'b')!.vy).toBe(0);
  });
  it('keeps only the last 30 seconds', () => {
    const { rec, sim } = recorded([ground, ball('b', 0, 1)], Math.round(REWIND_SECONDS / STEP) + 120);
    expect(rec.length).toBe(Math.round(REWIND_SECONDS / STEP));
    expect(rec.time(rec.length - 1)).toBeCloseTo(sim.time, 9);
    expect(rec.time(0)).toBeCloseTo(sim.time - REWIND_SECONDS + STEP, 6);
  });
  it('knows what was on the page at each step: things that break, and things dropped in later', () => {
    const glass: BodyDef = { id: 'pane', kind: 'dynamic', material: 'glass', shapes: [{ type: 'box', hw: 0.8, hh: 0.1 }], pose: { x: 0, y: 6, angle: 0 } };
    const { rec, sim } = recorded([ground, glass], 150, (s, i) => i === 100 && s.spawn(ball('late', 5, 3)));
    expect(sim.broken.has('pane')).toBe(true);
    const piece = sim.broken.get('pane')![0]!.id;
    expect(rec.has(5, 'pane')).toBe(true);
    expect(rec.has(5, piece)).toBe(false);
    expect(rec.has(149, 'pane')).toBe(false);
    expect(rec.has(149, piece)).toBe(true);
    expect(rec.has(99, 'late')).toBe(false);
    expect(rec.has(101, 'late')).toBe(true);
    expect(rec.at(5, piece)).toBeUndefined();
    expect([...rec.seen].sort()).toEqual(expect.arrayContaining(['ground', 'late', 'pane', piece]));
  });
  it('gives a path and a graph series for one body, and forgets everything on clear', () => {
    const { rec } = recorded([ground, ball('b', 0, 5, 'rubber')], 200);
    const path = rec.path('b');
    expect(path.length).toBeGreaterThan(90);
    expect(path[0]![1]).toBeCloseTo(5, 1);
    expect(rec.path('b', 10).length).toBeLessThan(8);
    const s = rec.series('b');
    expect(s.t.length).toBe(200);
    expect(Math.max(...s.speed)).toBeGreaterThan(8);
    expect(Math.min(...s.height)).toBeGreaterThan(0.2);
    expect(rec.series('nobody').t).toEqual([]);
    rec.clear();
    expect(rec.length).toBe(0);
    expect(rec.seen.size).toBe(0);
  });
});
