import type { BodyState } from '../physics/adapter';
import { bodyBounds } from '../scene/edit';
import { MINE, type GoalDef, type SceneDoc } from '../scene/schema';

/** Why an attempt can no longer succeed until it is reset. */
export interface Failure {
  goal: string;
  body: string;
  why: 'broke' | 'bumped' | 'hurt' | 'burned';
}

export interface GoalProgress {
  done: boolean;
  /** 0..1: how far along a timed goal is. */
  fraction: number;
}

/**
 * Judges a level's goals from the real physics state, one simulation step at
 * a time. Nothing here is scripted: a goal is met only if the body is
 * physically where it needs to be.
 */
export class Evaluator {
  readonly progress = new Map<string, GoalProgress>();
  private radius = new Map<string, number>();
  private held = new Map<string, number>();
  /** Goals that were met during the most recent step. */
  justDone: string[] = [];
  /** Simulated seconds when the last goal was met, once all are. */
  finishedAt: number | null = null;
  /** Set when something that had to arrive safely did not; nothing more is judged until reset. */
  failed: Failure | null = null;
  /** Bodies seen alive, so a later disappearance means they broke. */
  private seen = new Set<string>();

  constructor(private goals: GoalDef[], doc: SceneDoc) {
    for (const g of goals) {
      const body = doc.bodies.find((b) => b.id === g.body);
      if (body) {
        const bb = bodyBounds(body);
        // Shortest reach from the body's centre to its edge: a conservative "touching" distance.
        this.radius.set(g.body, Math.min(bb.maxX, -bb.minX, bb.maxY, -bb.minY));
      }
    }
    this.reset();
  }

  reset(): void {
    this.held.clear();
    this.justDone = [];
    this.finishedAt = null;
    this.failed = null;
    this.seen.clear();
    for (const g of this.goals) this.progress.set(g.id, { done: false, fraction: 0 });
  }

  get complete(): boolean {
    return this.goals.length > 0 && this.goals.every((g) => this.progress.get(g.id)!.done);
  }

  /**
   * `run.happened` is how many different kinds of thing have happened so far
   * (for chain reactions), and `run.hazards` lists what touched a hazard in
   * this step.
   * `mine` lists the moving things the player has made, for goals about
   * "anything you built".
   */
  step(get: (id: string) => BodyState | undefined, dt: number, time: number, mine: string[] = [], run: { happened?: number; hazards?: string[]; fires?: string[] } = {}): void {
    this.justDone = [];
    if (this.finishedAt !== null || this.failed) return;
    // Touching a hazard is the end for anything that has to reach a goal.
    for (const id of run.hazards ?? []) {
      const g = this.goals.find((x) => x.body === id && !this.progress.get(x.id)!.done);
      if (g) {
        this.failed = { goal: g.id, body: id, why: 'hurt' };
        return;
      }
    }
    // So is touching anything that is on fire.
    for (const id of run.fires ?? []) {
      const g = this.goals.find((x) => x.body === id && !this.progress.get(x.id)!.done);
      if (g) {
        this.failed = { goal: g.id, body: id, why: 'burned' };
        return;
      }
    }
    for (const g of this.goals) {
      const p = this.progress.get(g.id)!;
      if (p.done) continue;
      if (g.type === 'events') {
        const need = g.count ?? 1;
        p.fraction = Math.min(1, (run.happened ?? 0) / need);
        if ((run.happened ?? 0) >= need) this.finish(g.id, p);
        continue;
      }
      const z = g.zone;
      let hit = false;
      let resting = false;
      for (const id of g.body === MINE ? mine : [g.body]) {
        const s = get(id);
        if (!s) {
          // It was there and now it is not: it broke.
          if (g.body !== MINE && this.seen.has(id)) this.failed = { goal: g.id, body: id, why: 'broke' };
          continue;
        }
        this.seen.add(id);
        if (g.gentle !== undefined && s.knock > g.gentle) {
          this.failed = { goal: g.id, body: id, why: 'bumped' };
          break;
        }
        if (g.type === 'reach') {
          const reach = this.radius.get(id) ?? 0;
          hit ||= z.shape === 'circle' ? Math.hypot(s.x - z.x, s.y - z.y) <= z.r + reach : s.x >= z.minX - reach && s.x <= z.maxX + reach && s.y >= z.minY - reach && s.y <= z.maxY + reach;
        } else {
          const inside = z.shape === 'circle' ? Math.hypot(s.x - z.x, s.y - z.y) <= z.r : s.x >= z.minX && s.x <= z.maxX && s.y >= z.minY && s.y <= z.maxY;
          resting ||= inside && Math.hypot(s.vx, s.vy) <= (g.maxSpeed ?? 0.3);
        }
      }
      if (this.failed) return;
      if (g.type === 'reach') {
        if (hit) this.finish(g.id, p);
      } else {
        const need = g.seconds ?? 1;
        const t = resting ? (this.held.get(g.id) ?? 0) + dt : 0;
        this.held.set(g.id, t);
        p.fraction = Math.min(1, t / need);
        if (t >= need) this.finish(g.id, p);
      }
    }
    if (this.complete) this.finishedAt = time;
  }

  private finish(id: string, p: GoalProgress): void {
    p.done = true;
    p.fraction = 1;
    this.justDone.push(id);
  }
}
