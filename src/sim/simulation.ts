import type { Force, PartEvent, PhysicsFactory, PhysicsWorld } from '../physics/adapter';
import type { BodyDef, Pose, SceneDoc } from '../scene/schema';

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
  private watching: string | null = null;
  private watchAwake = false;
  private accumulator = 0;
  private prev = new Map<string, Pose>();
  private dirty = false;
  /** Called after every physics step, and after every reset. */
  onStep: (() => void) | null = null;
  onReset: (() => void) | null = null;
  /** Things that have broken in this run, and the loose pieces that replaced each. */
  readonly broken = new Map<string, BodyDef[]>();
  /** Ice that has melted in this run: each piece as it is now, or null once it has melted away. */
  readonly melted = new Map<string, BodyDef | null>();
  /** Goes up every time any ice changes shape. */
  meltCount = 0;
  /** What the special parts did in the latest step. */
  events: PartEvent[] = [];
  /** Called when something breaks. */
  onBreak: ((id: string) => void) | null = null;

  constructor(
    private doc: SceneDoc,
    private factory: PhysicsFactory,
  ) {
    this.world = factory(doc);
  }

  get time(): number {
    return this.steps * STEP;
  }

  /** True once the simulation has moved on from the construction as built. */
  get live(): boolean {
    return this.playing || this.steps > 0;
  }

  /**
   * Follow an edit to the construction. Before the simulation has started the
   * world is simply rebuilt. While it is running (Live Draw), new bodies are
   * dropped into the running world and removed ones are taken out.
   */
  setScene(doc: SceneDoc): void {
    const prev = this.doc;
    this.doc = doc;
    if (!this.live) {
      this.dirty = true;
      return;
    }
    const now = new Set(doc.bodies.map((b) => b.id));
    for (const b of prev.bodies) {
      if (now.has(b.id)) continue;
      this.world.remove(b.id);
      // Erasing something that had already broken sweeps up its pieces too.
      for (const piece of this.broken.get(b.id) ?? []) this.world.remove(piece.id);
      this.broken.delete(b.id);
      this.melted.delete(b.id);
    }
    const had = new Set(prev.bodies.map((b) => b.id));
    for (const b of doc.bodies) if (!had.has(b.id)) this.world.add(b);
  }

  private rebuildIfNeeded(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.broken.clear();
    this.melted.clear();
    this.world.destroy();
    this.world = this.factory(this.doc);
    this.world.watch(this.watching, this.watchAwake);
  }

  reset(): void {
    this.dirty = true;
    this.rebuildIfNeeded();
    this.playing = false;
    this.steps = 0;
    this.events = [];
    this.accumulator = 0;
    this.prev.clear();
    this.onReset?.();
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
    this.rebuildIfNeeded();
    for (const id of this.world.ids()) {
      const s = this.world.get(id)!;
      this.prev.set(id, { x: s.x, y: s.y, angle: s.angle });
    }
    this.world.step(STEP);
    this.steps++;
    this.events = this.world.takeEvents();
    for (const m of this.world.takeMelts()) {
      this.melted.set(m.id, m.now);
      this.meltCount++;
    }
    for (const b of this.world.takeBreaks()) {
      // A piece of a piece never breaks, so every break is of something in the construction.
      this.broken.set(b.id, b.pieces);
      this.onBreak?.(b.id);
    }
    this.onStep?.();
  }

  /** Everything in the physics right now, loose pieces and passing bodies included. */
  ids(): string[] {
    this.rebuildIfNeeded();
    return this.world.ids();
  }

  /** Choose the body whose forces are listed (null for none). */
  watch(id: string | null, awake = false): void {
    this.watching = id;
    this.watchAwake = awake;
    this.world.watch(id, awake);
  }

  /** Every force on the watched body in the latest step. */
  forces(): Force[] {
    return this.live ? this.world.forces() : [];
  }

  /** What is on fire now. */
  burning(): string[] {
    return this.live ? this.world.burning() : [];
  }

  /** What is wet, and how wet. */
  wetness(): { id: string; amount: number; level?: number }[] {
    return this.live ? this.world.wetness() : [];
  }

  /** Drawn fires that water has put out. */
  doused(): string[] {
    return this.live ? this.world.doused() : [];
  }

  /** Scorch marks where things have burnt away. */
  scorches() {
    return this.live ? this.world.scorches() : [];
  }

  /** Loose water, drop by drop. None is shown until the simulation has started. */
  drops(): { count: number; x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array } | null {
    return this.live ? this.world.drops() : null;
  }

  /** How warm it is at a point (degrees Fahrenheit). */
  warmth(x: number, y: number): number {
    this.rebuildIfNeeded();
    return this.world.warmth(x, y);
  }

  /** Which signals are on. */
  signals(): boolean[] {
    return this.world.signals();
  }

  takeImpact(): number {
    return this.world.takeImpact();
  }

  /**
   * Drop a passing body into the running world. It is not part of the
   * construction, so the next reset clears it away.
   */
  spawn(def: BodyDef): void {
    this.rebuildIfNeeded();
    this.world.add(def);
  }

  ropePath(jointId: string) {
    this.rebuildIfNeeded();
    return this.world.ropePath(jointId);
  }

  state(id: string) {
    this.rebuildIfNeeded();
    return this.world.get(id);
  }

  /** Pose for drawing, blended between the last two physics steps. */
  renderPose(id: string): Pose | undefined {
    this.rebuildIfNeeded();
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
