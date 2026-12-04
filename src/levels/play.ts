import { Evaluator } from '../objectives/evaluator';
import type { PhysicsFactory } from '../physics/adapter';
import type { BodyDef, SceneDoc } from '../scene/schema';
import { Simulation, STEP } from '../sim/simulation';
import type { LevelDef } from './kit';

export interface Attempt {
  solved: boolean;
  /** Simulated seconds until every goal was met (or the time limit). */
  time: number;
  ball: { x: number; y: number };
}

/** A level's scene with the player's objects added. */
export function withPieces(level: LevelDef, bodies: BodyDef[]): SceneDoc {
  const doc = level.scene();
  return { ...doc, bodies: [...doc.bodies, ...bodies] };
}

/** Run an attempt at a level with no display: the same physics and the same judge as the game. */
export function attempt(level: LevelDef, bodies: BodyDef[], factory: PhysicsFactory, seconds = 30): Attempt {
  const doc = withPieces(level, bodies);
  const sim = new Simulation(doc, factory);
  const judge = new Evaluator(doc.goals, doc);
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps && !judge.complete; i++) {
    sim.stepOnce();
    judge.step((id) => sim.state(id), STEP, sim.time);
  }
  const b = sim.state('ball')!;
  return { solved: judge.complete, time: judge.finishedAt ?? sim.time, ball: { x: b.x, y: b.y } };
}
