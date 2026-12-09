import type { Pose, Vec } from '../scene/schema';
import { STEP, type Simulation } from './simulation';

/** How much of a run is kept to look back over. */
export const REWIND_SECONDS = 30;
const CAPACITY = Math.round(REWIND_SECONDS / STEP);
/** Numbers kept for each body in each step: where it is, how it is turned, and where its centre of mass is. */
const N = 5;

interface Snapshot {
  step: number;
  index: Map<string, number>;
  data: Float32Array;
}

export interface Moment {
  pose: Pose;
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  /** How fast it was turning (rad/s). */
  omega: number;
}

/**
 * Remembers where everything was at each of the latest steps of a run, so the run can be looked
 * back over and measured. It only watches: nothing here can change the simulation.
 */
export class Recorder {
  private shots: Snapshot[] = [];
  /** Everything that has been in the physics at any time in this run. */
  readonly seen = new Set<string>();

  get length(): number {
    return this.shots.length;
  }

  clear(): void {
    this.shots = [];
    this.seen.clear();
  }

  /** Call after every simulation step. */
  record(sim: Simulation): void {
    const ids = sim.ids();
    const last = this.shots[this.shots.length - 1];
    // The list of bodies seldom changes, so one index is shared by all the steps it holds for.
    let index = last?.index;
    if (!index || index.size !== ids.length || ids.some((id) => !index!.has(id))) {
      index = new Map(ids.map((id, i) => [id, i]));
      for (const id of ids) this.seen.add(id);
    }
    const data = new Float32Array(ids.length * N);
    for (const [id, i] of index) {
      const s = sim.state(id)!;
      data.set([s.x, s.y, s.angle, s.cx, s.cy], i * N);
    }
    this.shots.push({ step: sim.steps, index, data });
    if (this.shots.length > CAPACITY) this.shots.shift();
  }

  /** Simulated time at a remembered step. */
  time(i: number): number {
    return (this.shots[i]?.step ?? 0) * STEP;
  }

  has(i: number, id: string): boolean {
    return this.shots[i]?.index.has(id) ?? false;
  }

  at(i: number, id: string): Moment | undefined {
    const shot = this.shots[i];
    const k = shot?.index.get(id);
    if (!shot || k === undefined) return undefined;
    const d = shot.data;
    const o = k * N;
    // Speed is how far the centre moved since the step before.
    const before = this.shots[i - 1];
    const kb = before?.index.get(id);
    const moved = before && kb !== undefined && shot.step - before.step === 1;
    return {
      pose: { x: d[o]!, y: d[o + 1]!, angle: d[o + 2]! },
      cx: d[o + 3]!,
      cy: d[o + 4]!,
      vx: moved ? (d[o + 3]! - before.data[kb * N + 3]!) / STEP : 0,
      vy: moved ? (d[o + 4]! - before.data[kb * N + 4]!) / STEP : 0,
      omega: moved ? (d[o + 2]! - before.data[kb * N + 2]!) / STEP : 0,
    };
  }

  /** The path a body's centre has taken up to a remembered step. */
  path(id: string, upTo = this.shots.length - 1, every = 2): Vec[] {
    const out: Vec[] = [];
    for (let i = 0; i <= upTo && i < this.shots.length; i++) {
      if (i % every !== 0 && i !== upTo) continue;
      const shot = this.shots[i]!;
      const k = shot.index.get(id);
      if (k !== undefined) out.push([shot.data[k * N + 3]!, shot.data[k * N + 4]!]);
    }
    return out;
  }

  /** A body's speed and height at every remembered step, for a graph. */
  series(id: string): { t: number[]; speed: number[]; height: number[] } {
    const out = { t: [] as number[], speed: [] as number[], height: [] as number[] };
    for (let i = 0; i < this.shots.length; i++) {
      const m = this.at(i, id);
      if (!m) continue;
      out.t.push(this.time(i));
      out.speed.push(Math.hypot(m.vx, m.vy));
      out.height.push(m.cy);
    }
    return out;
  }
}
