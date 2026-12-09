import { ChainLog, type Happening } from '../objectives/chain';
import { Evaluator } from '../objectives/evaluator';
import type { PhysicsFactory } from '../physics/adapter';
import type { SceneDoc } from '../scene/schema';
import { Simulation, STEP } from '../sim/simulation';
import type { Build, LevelDef } from './kit';

export interface Attempt {
  solved: boolean;
  /** Simulated seconds until every goal was met (or the time limit). */
  time: number;
  ball: { x: number; y: number };
  /** Why the attempt was lost, if something broke or was bumped too hard. */
  failed: 'broke' | 'bumped' | 'hurt' | 'burned' | null;
  /** The kinds of thing that happened, in order. */
  chain: Happening[];
}

/** A level's scene with the player's objects added. */
export function withPieces(level: LevelDef, build: Build): SceneDoc {
  const doc = level.scene();
  const rules = [...(doc.automation ?? []), ...(build.rules ?? [])];
  return { ...doc, bodies: [...doc.bodies, ...build.bodies], joints: [...doc.joints, ...build.joints], ...(rules.length ? { automation: rules } : {}) };
}

/** Run an attempt at a level with no display: the same physics and the same judge as the game. */
export function attempt(level: LevelDef, build: Build, factory: PhysicsFactory, seconds = 30): Attempt {
  const doc = withPieces(level, build);
  const sim = new Simulation(doc, factory);
  const judge = new Evaluator(doc.goals, doc);
  const steps = Math.round(seconds / STEP);
  const chain = new ChainLog(doc);
  sim.onBreak = () => chain.note('break');
  const mine = build.bodies.filter((b) => b.kind === 'dynamic').map((b) => b.id);
  for (let i = 0; i < steps && !judge.complete && !judge.failed; i++) {
    sim.stepOnce();
    chain.step(sim.events, (id) => sim.state(id));
    judge.step((id) => sim.state(id), STEP, sim.time, mine, { happened: chain.kinds.length, hazards: sim.events.filter((e) => e.kind === 'hazard' && e.other).map((e) => e.other!), fires: sim.events.filter((e) => e.kind === 'fire' && e.other).map((e) => e.other!) });
  }
  const b = sim.state(doc.goals[0]?.body ?? 'ball') ?? sim.state(mine[0] ?? '') ?? { x: 0, y: 0 };
  return { solved: judge.complete, time: judge.finishedAt ?? sim.time, ball: { x: b.x, y: b.y }, failed: judge.failed?.why ?? null, chain: [...chain.kinds] };
}
