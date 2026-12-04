import type { PhysicsFactory, PhysicsWorld } from '../physics/adapter';
import type { Pose, SceneDoc } from '../scene/schema';

export const STEP = 1 / 60;
const MAX_FRAME = 0.1;
const MAX_STEPS_PER_FRAME = 8;

/**
 * Runs physics at a fixed timestep regardless of display refresh rate.
 * The world is derived from the scene document, so reset() simply derives it
 * again and can never lose the player's construction.
 */
export class Simulation {
  playing = false;
  speed = 1;
  steps = 0;
  private world: PhysicsWorld;
  private accumulator = 0;
  private prev = new Map<string, Pose>();

  constructor(
    private doc: SceneDoc,
    private factory: PhysicsFactory,
  ) {
    this.world = factory(doc);
  }

  get time(): number {
    return this.steps * STEP;
  }

  /** Replace the construction (after an edit) and rebuild the world. */
  setScene(doc: SceneDoc): void {
    this.doc = doc;
    this.reset();
  }

  reset(): void {
    this.world.destroy();
    this.world = this.factory(this.doc);
    this.playing = false;
    this.steps = 0;
    this.accumulator = 0;
    this.prev.clear();
  }

  /** Call once per rendered frame with real elapsed seconds. */
  advance(realDt: number): void {
    if (!this.playing) return;
    this.accumulator += Math.min(realDt, MAX_FRAME) * this.speed;
    let n = 0;
    while (this.accumulator >= STEP && n < MAX_STEPS_PER_FRAME) {
      this.stepOnce();
      this.accumulator -= STEP;
      n++;
    }
    // Drop time we could not simulate rather than spiralling.
    if (this.accumulator >= STEP) this.accumulator = 0;
  }

  stepOnce(): void {
    for (const id of this.world.ids()) {
      const s = this.world.get(id)!;
      this.prev.set(id, { x: s.x, y: s.y, angle: s.angle });
    }
    this.world.step(STEP);
    this.steps++;
  }

  state(id: string) {
    return this.world.get(id);
  }

  /** Pose for drawing, blended between the last two physics steps. */
  renderPose(id: string): Pose | undefined {
    const cur = this.world.get(id);
    if (!cur) return undefined;
    const prev = this.prev.get(id);
    if (!prev || !this.playing) return cur;
    const t = this.accumulator / STEP;
    return {
      x: prev.x + (cur.x - prev.x) * t,
      y: prev.y + (cur.y - prev.y) * t,
      angle: prev.angle + (cur.angle - prev.angle) * t,
    };
  }
}
