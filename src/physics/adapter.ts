import type { BodyDef, Pose, SceneDoc } from '../scene/schema';

/** Live state of one body in a running simulation. */
export interface BodyState extends Pose {
  vx: number;
  vy: number;
  omega: number;
  awake: boolean;
  /** The hardest knock the body took in the latest step, as the sudden change of speed (m/s) it would cause. */
  knock: number;
  /** Mass (kg; 0 for a fixed thing) and where its centre of mass is now. */
  mass: number;
  cx: number;
  cy: number;
  /** How hard it is to set spinning, about its centre of mass (kg·m²). */
  inertia: number;
}

/** Something a special part did, or had done to it, during a step. */
export interface PartEvent {
  kind: 'switch' | 'sensor' | 'timer' | 'trapdoor' | 'launch' | 'bounce' | 'conveyor' | 'gate' | 'hazard' | 'splash' | 'rule' | 'melt' | 'burn' | 'fire' | 'pour' | 'douse';
  /** The special part. */
  body: string;
  /** What touched it, if anything did. */
  other?: string;
}

/**
 * One force on a body (newtons), for explaining what is going on. `press` is a thing it touches
 * pushing back on it (the ground holding it up, a wall stopping it, another thing knocking it);
 * `friction` is the same touch rubbing along it.
 */
export interface Force {
  /** `motor` and `gear` turn without pushing: they have a torque and no force. */
  kind: 'gravity' | 'press' | 'friction' | 'wind' | 'fan' | 'magnet' | 'planet' | 'float' | 'drag' | 'thrust' | 'pin' | 'glue' | 'spring' | 'rope' | 'pulley' | 'slider' | 'motor' | 'gear';
  fx: number;
  fy: number;
  /** The other thing, where there is one. */
  other?: string;
  /** Its turning effect about the body's centre of mass (N·m, anticlockwise positive): the force times how far off-centre it acts. */
  torque?: number;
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
  /**
   * Move a body from outside the simulation: something a game steers by its own rules, such as
   * a character. It is carried to the given place over the coming step at whatever speed that
   * takes, so it pushes what is in its way and cannot itself be pushed. The body should be `fixed`.
   */
  steer(id: string, x: number, y: number, dt: number): void;
  /** Put a body somewhere else, at rest, keeping whatever it is joined to (as loading a saved game does). */
  move(id: string, x: number, y: number, angle: number): void;
  /** Press on a body with a force (N) at a point in the world for the coming step, or at its centre. */
  push(id: string, fx: number, fy: number, at?: { x: number; y: number }): void;
  /** Hardest knock (closing speed, m/s) since this was last asked; asking clears it. */
  takeImpact(): number;
  /** Bodies that broke since this was last asked, with the pieces that replaced them; asking clears it. */
  takeBreaks(): { id: string; pieces: BodyDef[] }[];
  /** Ice that has melted smaller since this was last asked, as it is now, or null if it has melted away; asking clears it. */
  takeMelts(): { id: string; now: BodyDef | null }[];
  /** Choose the body to keep a list of forces for (null for none), and read that list for the latest step. */
  watch(id: string | null, awake?: boolean): void;
  forces(): Force[];
  /** What is on fire now. */
  burning(): string[];
  /** Drawn fires that water has put out. */
  doused(): string[];
  /** What is wet, and how wet: 1 just out of the water, fading to 0 as it dries. */
  /** `level`: floating in a pool, it is wet only up to this height (m). */
  wetness(): { id: string; amount: number; level?: number }[];
  /** Where things have burnt away, leaving a scorch mark. */
  scorches(): { x: number; y: number; angle: number }[];
  /** Loose water: how many drops there are, and where each is (only the first `count` of each list are drops). */
  drops(): { count: number; x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array };
  /**
   * Set a thing alight from outside, as a spark or a fire spell would. Only something that can burn
   * catches, and not while it is wet. True if it has caught or was already burning.
   */
  kindle(id: string): boolean;
  /**
   * Turn a signal on or off from outside, as a game's own lever or pressure plate would. (The engine's
   * own switches only ever turn one on.) Fans, taps, magnets, heaters and motors that wait for it follow.
   */
  signal(signal: number, on: boolean): void;
  /** Make every magnet this many times as strong as usual (1 is usual). For a game whose scale makes the usual pull feel weak. */
  magnetism(times: number): void;
  /** Keep room for this many drops of loose water: taps stop pouring before the world is quite full. */
  reserve(drops: number): void;
  /** Light again a drawn fire that water has put out. It goes straight out again if it is still wet. True if it is alight afterwards. */
  relight(id: string): boolean;
  /**
   * A gust: hurry the loose water within `radius` of a point towards moving at (vx, vy), most at the
   * middle. Returns how many drops felt it.
   */
  blow(x: number, y: number, radius: number, vx: number, vy: number): number;
  /**
   * Throw some loose water into the world at a point: up to `n` drops in a small cluster, moving at
   * (vx, vy). Returns how many were added, which is fewer when the world is full of water. With
   * `life`, the water dries up after that many seconds, and gives way to newer water when the world is full.
   */
  spray(x: number, y: number, vx: number, vy: number, n: number, life?: number): number;
  /** How the air is moving at a point (m/s): the page's wind and any fans blowing there. */
  air(x: number, y: number): { x: number; y: number };
  /** How warm it is at a point, in degrees Fahrenheit: the page's temperature and any heaters near. */
  warmth(x: number, y: number): number;
  /** What the special parts did since this was last asked; asking clears it. */
  takeEvents(): PartEvent[];
  /** Which signals are on. */
  signals(): boolean[];
  /** Where the middle of each link of a rope is now, end to end; undefined for a rope too short to have links. */
  ropePath(jointId: string): [number, number][] | undefined;
  destroy(): void;
}

export type PhysicsFactory = (doc: SceneDoc) => PhysicsWorld;
