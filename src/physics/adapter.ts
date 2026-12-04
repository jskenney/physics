import type { BodyDef, Pose, SceneDoc } from '../scene/schema';

/** Live state of one body in a running simulation. */
export interface BodyState extends Pose {
  vx: number;
  vy: number;
  omega: number;
  awake: boolean;
}

/**
 * Everything the game needs from a physics engine. The rest of the code
 * depends on this interface only, so the engine can be replaced in one place.
 */
export interface PhysicsWorld {
  step(dt: number): void;
  /** State of a body by scene id, or undefined for decor / unknown ids. */
  get(id: string): BodyState | undefined;
  ids(): string[];
  /** Add a body to the running world (Live Draw). */
  add(def: BodyDef): void;
  remove(id: string): void;
  /** Hardest knock (closing speed, m/s) since this was last asked; asking clears it. */
  takeImpact(): number;
  destroy(): void;
}

export type PhysicsFactory = (doc: SceneDoc) => PhysicsWorld;
