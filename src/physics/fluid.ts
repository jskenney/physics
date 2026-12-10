import { AABB, type Body, type Chain, type Circle, type Fixture, type Polygon, type World } from 'planck';

/**
 * Loose water: many small drops that push on each other so that they pour, slosh, find their own
 * level and press on whatever is in them. The method is "double density relaxation" (Clavet,
 * Beaudoin and Poulin, 2005): each drop is nudged away from crowded neighbours and towards sparse
 * ones until the water is the same density everywhere, which is what makes it behave as a liquid.
 *
 * Drops are not bodies of the physics engine. They collide with its shapes here, and push back on
 * anything that can move, which is where floating, sinking and water wheels come from.
 */

/** How far apart drops sit at rest (m), and the area of water each stands for (they pack like a honeycomb). */
export const DROP_SPACING = 0.12;
export const DROP_AREA = DROP_SPACING * DROP_SPACING * 0.866;
/** How close the middle of a drop may come to a surface (m). */
export const DROP_RADIUS = 0.05;
/** The most drops there can be at once. More water than this is not made. */
export const MAX_DROPS = 900;

/** Drops feel each other within this distance. */
const REACH = 0.3;
/** The physics step is cut into this many for the water, which is what lets it be stiff without flying apart. */
const SUBSTEPS = 3;
/** How crowded water is at rest (the sum of (1 - distance/REACH)² over a drop's neighbours in a honeycomb). */
const REST = 2.97;
/** How hard crowded water pushes apart, and how hard drops that are nearly touching do. */
const STIFFNESS = 220;
const NEAR_STIFFNESS = 420;
/** How quickly neighbouring drops come to move together (per second): a little, so that water is not treacle. */
const VISCOSITY = 0.5;
/** No drop moves faster than this (m/s). */
const TOP_SPEED = 14;
/** How much of a drop's sliding along a surface is lost each step. */
const DRAG_ON_SURFACES = 0.02;
/**
 * Where water is thinner than at rest it pulls together, which is what keeps it as dense as water
 * and its surface in one piece: without it a blob of water swells up like a gas. A little less than
 * the full pull is used, because at full strength water clings so hard that it is slow through gaps.
 */
const CLING = 0.7;
/** The hardest a drop may push a body in one go (as a change of the drop's own speed, m/s). */
const HARDEST_PUSH = 4;

/** Things standing in water are steadied a little each step, as real water would steady them. */
const STEADY = 0.985;
const STEADY_TURN = 0.96;
/** The most a body's speed may be changed by water in one of the water's steps (m/s). */
const GENTLEST = 0.35;
/** Slower than this (m/s), water meeting a thing is pressing on it, not running into it. */
const CREEP = 0.6;

const CELLS = 4096;
const MAX_NEAR = 48;

export interface Pull {
  x: number;
  y: number;
  /** Acceleration is mu / distance², towards the point, and nothing beyond `reach`. */
  mu: number;
  near: number;
  reach: number;
}

export class Fluid {
  count = 0;
  readonly x = new Float32Array(MAX_DROPS);
  readonly y = new Float32Array(MAX_DROPS);
  readonly vx = new Float32Array(MAX_DROPS);
  readonly vy = new Float32Array(MAX_DROPS);
  /** How long each drop has left, in seconds, for water that does not stay (a splash thrown in from outside); 0 for water that does. */
  private life = new Float32Array(MAX_DROPS);
  private timed = 0;
  private px = new Float32Array(MAX_DROPS);
  private py = new Float32Array(MAX_DROPS);
  private head = new Int32Array(CELLS).fill(-1);
  /** The slots of that table that hold a drop. */
  private used = new Int32Array(MAX_DROPS);
  private usedCount = 0;
  private next = new Int32Array(MAX_DROPS);
  private nearIndex = new Int32Array(MAX_NEAR);
  private nearQ = new Float32Array(MAX_NEAR);
  private box = new AABB();
  /** What each body was pushed by in the latest step, gathered so that each is pushed once. */
  private pushes = new Map<Body, { x: number; y: number; turn: number; hits: number }>();
  /** How many drops touched each body in the latest step. */
  readonly touched = new Map<Body, number>();
  /** The weight of water one drop stands for (kg): water weighs 1 on the materials' scale. */
  mass = DROP_AREA;

  /** Add a drop. False if there is no room for more. */
  add(x: number, y: number, vx = 0, vy = 0, life = 0): boolean {
    if (this.count >= MAX_DROPS) return false;
    const i = this.count++;
    this.life[i] = life;
    if (life > 0) this.timed++;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    return true;
  }

  /** Make room for `n` more drops, as far as passing water can give way: the oldest of it goes first. */
  makeRoom(n: number): void {
    while (MAX_DROPS - this.count < n && this.drain());
  }

  /** Take away the drop of passing water with the least time left. False if there is none. */
  private drain(): boolean {
    let oldest = -1;
    for (let i = 0; i < this.count; i++) if (this.life[i]! > 0 && (oldest < 0 || this.life[i]! < this.life[oldest]!)) oldest = i;
    if (oldest < 0) return false;
    this.remove(oldest);
    return true;
  }

  /** Passing water dries up when its time is over. */
  private dry(dt: number): void {
    for (let i = this.count - 1; i >= 0; i--) {
      if (this.life[i]! <= 0) continue;
      this.life[i] = this.life[i]! - dt;
      if (this.life[i]! <= 0) { this.life[i] = 1e-6; this.remove(i); }
    }
  }

  /** How many drops are passing water, which newer water may take the place of. */
  get passing(): number {
    return this.timed;
  }

  private remove(i: number): void {
    if (this.life[i]! > 0) this.timed--;
    const last = --this.count;
    this.life[i] = this.life[last]!;
    this.life[last] = 0;
    this.x[i] = this.x[last]!;
    this.y[i] = this.y[last]!;
    this.vx[i] = this.vx[last]!;
    this.vy[i] = this.vy[last]!;
  }

  /** Take away every drop for which this is true. */
  removeWhere(gone: (x: number, y: number) => boolean): number {
    let n = 0;
    for (let i = this.count - 1; i >= 0; i--) {
      if (!gone(this.x[i]!, this.y[i]!)) continue;
      this.remove(i);
      n++;
    }
    return n;
  }

  speedOf(i: number): number {
    return Math.hypot(this.vx[i]!, this.vy[i]!);
  }

  private cell(x: number, y: number): number {
    return ((Math.floor(x / REACH) * 73856093) ^ (Math.floor(y / REACH) * 19349663)) & (CELLS - 1);
  }

  private sort(): void {
    // Only the slots that held a drop last time need emptying, not the whole table: there are far more slots than drops.
    const used = this.used;
    for (let k = 0; k < this.usedCount; k++) this.head[used[k]!] = -1;
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      const c = this.cell(this.x[i]!, this.y[i]!);
      if (this.head[c]! < 0) used[n++] = c;
      this.next[i] = this.head[c]!;
      this.head[c] = i;
    }
    this.usedCount = n;
  }

  /** How many drops are within a distance of a point (as the drops lay after the latest step). */
  near(x: number, y: number, within: number): number {
    let n = 0;
    const cx = Math.floor(x / REACH);
    const cy = Math.floor(y / REACH);
    const span = Math.ceil(within / REACH);
    for (let gx = cx - span; gx <= cx + span; gx++) {
      for (let gy = cy - span; gy <= cy + span; gy++) {
        for (let j = this.head[((gx * 73856093) ^ (gy * 19349663)) & (CELLS - 1)]!; j >= 0; j = this.next[j]!) {
          if (Math.hypot(this.x[j]! - x, this.y[j]! - y) <= within) n++;
        }
      }
    }
    return n;
  }

  /**
   * The level of the water in a region: the height below which most of the drops there lie (a few
   * splashes above it are ignored). Null if there are fewer than `least` drops there.
   */
  levelIn(minX: number, maxX: number, minY: number, maxY: number, least: number): number | null {
    const ys: number[] = [];
    for (let i = 0; i < this.count; i++) {
      const x = this.x[i]!;
      const y = this.y[i]!;
      if (x >= minX && x <= maxX && y >= minY && y <= maxY) ys.push(y);
    }
    if (ys.length < least) return null;
    ys.sort((a, b) => a - b);
    return ys[Math.min(ys.length - 1, Math.floor(ys.length * 0.9))]! + DROP_SPACING / 2;
  }

  /** Gather the neighbours of drop i into nearIndex / nearQ. Returns how many. */
  private neighbours(i: number): number {
    const xi = this.x[i]!;
    const yi = this.y[i]!;
    const cx = Math.floor(xi / REACH);
    const cy = Math.floor(yi / REACH);
    let n = 0;
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        for (let j = this.head[((gx * 73856093) ^ (gy * 19349663)) & (CELLS - 1)]!; j >= 0; j = this.next[j]!) {
          if (j === i) continue;
          const dx = this.x[j]! - xi;
          const dy = this.y[j]! - yi;
          const d2 = dx * dx + dy * dy;
          if (d2 >= REACH * REACH || n >= MAX_NEAR) continue;
          // Two cells can share a slot in the table; the distance check has already dealt with that.
          this.nearIndex[n] = j;
          this.nearQ[n] = Math.sqrt(d2) / REACH;
          n++;
        }
      }
    }
    return n;
  }

  /**
   * Move the water on by one physics step. `gx, gy` is the page's gravity; `pulls` are planets.
   * `solid` says which of the engine's shapes water cannot pass through.
   */
  step(dt: number, world: World, gx: number, gy: number, pulls: Pull[], solid: (f: Fixture) => boolean): void {
    this.touched.clear();
    if (this.timed > 0) this.dry(dt);
    if (this.count === 0) return;
    const h = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      this.sort();
      for (let i = 0; i < this.count; i++) {
        let ax = gx;
        let ay = gy;
        for (const p of pulls) {
          const rx = p.x - this.x[i]!;
          const ry = p.y - this.y[i]!;
          const d = Math.hypot(rx, ry);
          if (d >= p.reach || d < 1e-6) continue;
          const pull = p.mu / Math.max(d, p.near) ** 2 / d;
          ax += rx * pull;
          ay += ry * pull;
        }
        this.vx[i]! += ax * h;
        this.vy[i]! += ay * h;
        // Neighbours drag each other along a little.
        const n = this.neighbours(i);
        for (let k = 0; k < n; k++) {
          const j = this.nearIndex[k]!;
          if (j < i) continue;
          const w = (1 - this.nearQ[k]!) * VISCOSITY * h * 0.5;
          const dvx = (this.vx[i]! - this.vx[j]!) * w;
          const dvy = (this.vy[i]! - this.vy[j]!) * w;
          this.vx[i]! -= dvx;
          this.vy[i]! -= dvy;
          this.vx[j]! += dvx;
          this.vy[j]! += dvy;
        }
      }
      for (let i = 0; i < this.count; i++) {
        this.px[i] = this.x[i]!;
        this.py[i] = this.y[i]!;
        this.x[i]! += this.vx[i]! * h;
        this.y[i]! += this.vy[i]! * h;
      }
      this.sort();
      // Even the water out: away from where it is crowded, towards where it is thin.
      const h2 = h * h;
      for (let i = 0; i < this.count; i++) {
        const n = this.neighbours(i);
        let dense = 0;
        let close = 0;
        for (let k = 0; k < n; k++) {
          const a = 1 - this.nearQ[k]!;
          dense += a * a;
          close += a * a * a;
        }
        const press = STIFFNESS * (dense - REST) * (dense < REST ? CLING : 1);
        const pressNear = NEAR_STIFFNESS * close;
        let mx = 0;
        let my = 0;
        for (let k = 0; k < n; k++) {
          const j = this.nearIndex[k]!;
          const q = this.nearQ[k]!;
          const a = 1 - q;
          const dist = q * REACH;
          if (dist < 1e-6) continue;
          const move = (h2 * (press * a + pressNear * a * a)) / 2 / dist;
          const ux = (this.x[j]! - this.x[i]!) * move;
          const uy = (this.y[j]! - this.y[i]!) * move;
          this.x[j]! += ux;
          this.y[j]! += uy;
          mx -= ux;
          my -= uy;
        }
        this.x[i]! += mx;
        this.y[i]! += my;
      }
      this.collide(world, h, solid);
      for (let i = 0; i < this.count; i++) {
        let vx = (this.x[i]! - this.px[i]!) / h;
        let vy = (this.y[i]! - this.py[i]!) / h;
        const speed = Math.hypot(vx, vy);
        if (speed > TOP_SPEED) {
          vx *= TOP_SPEED / speed;
          vy *= TOP_SPEED / speed;
        }
        this.vx[i] = vx;
        this.vy[i] = vy;
      }
    }
    this.sort();
  }

  /** Keep every drop out of solid things, and push back on the things that can move. */
  private collide(world: World, h: number, solid: (f: Fixture) => boolean): void {
    this.pushes.clear();
    const hits: Fixture[] = [];
    const collect = (f: Fixture): boolean => {
      hits.push(f);
      return true;
    };
    const out = { d: 0, nx: 0, ny: 0 };
    for (let i = 0; i < this.count; i++) {
      const x = this.x[i]!;
      const y = this.y[i]!;
      this.box.lowerBound.x = x - DROP_RADIUS;
      this.box.lowerBound.y = y - DROP_RADIUS;
      this.box.upperBound.x = x + DROP_RADIUS;
      this.box.upperBound.y = y + DROP_RADIUS;
      hits.length = 0;
      world.queryAABB(this.box, collect);
      for (const f of hits) {
        if (!solid(f)) continue;
        const body = f.getBody();
        const xf = body.getTransform();
        const c = xf.q.c;
        const s = xf.q.s;
        // Where the drop is in the body's own frame.
        const wx = this.x[i]! - xf.p.x;
        const wy = this.y[i]! - xf.p.y;
        const lx = c * wx + s * wy;
        const ly = -s * wx + c * wy;
        if (!distanceTo(f, lx, ly, out) || out.d >= DROP_RADIUS) continue;
        const nx = c * out.nx - s * out.ny;
        const ny = s * out.nx + c * out.ny;
        const depth = DROP_RADIUS - out.d;
        // How the surface itself is moving where the drop meets it.
        const moving = body.isDynamic() || body.isKinematic();
        let bvx = 0;
        let bvy = 0;
        if (moving) {
          const v = body.getLinearVelocity();
          const w = body.getAngularVelocity();
          const cm = body.getWorldCenter();
          bvx = v.x - w * (this.y[i]! - cm.y);
          bvy = v.y + w * (this.x[i]! - cm.x);
        }
        // How fast the drop was coming at the surface, before it is stopped.
        const coming = -(((this.x[i]! - this.px[i]!) / h - bvx) * nx + ((this.y[i]! - this.py[i]!) / h - bvy) * ny);
        this.x[i]! += nx * depth;
        this.y[i]! += ny * depth;
        // Sliding along a surface is slowed a little.
        const relx = this.x[i]! - this.px[i]! - bvx * h;
        const rely = this.y[i]! - this.py[i]! - bvy * h;
        const along = relx * -ny + rely * nx;
        this.x[i]! -= -ny * along * DRAG_ON_SURFACES;
        this.y[i]! -= nx * along * DRAG_ON_SURFACES;
        this.touched.set(body, (this.touched.get(body) ?? 0) + 1);
        if (!body.isDynamic()) continue;
        // The body takes the push of the water that ran into it: moving water pushes, still water does not.
        // (Still water holds things up too, but that is worked out from the water level, by whoever owns the bodies.)
        // (Water that is only being pressed against it creeps a little each step; that is not counted.)
        if (coming <= CREEP) continue;
        const push = Math.min(coming - CREEP, HARDEST_PUSH) * this.mass;
        let p = this.pushes.get(body);
        if (!p) this.pushes.set(body, (p = { x: 0, y: 0, turn: 0, hits: 0 }));
        const cm = body.getWorldCenter();
        p.x -= nx * push;
        p.y -= ny * push;
        p.turn += (this.x[i]! - cm.x) * -ny * push - (this.y[i]! - cm.y) * -nx * push;
        p.hits++;
      }
    }
    for (const [body, p] of this.pushes) {
      const v = body.getLinearVelocity();
      const m = body.getMass();
      const inertia = body.getInertia();
      if (m <= 0) continue;
      body.setAwake(true);
      const calm = p.hits >= 3;
      // Water never throws a thing: however light it is, one step changes its speed only so much.
      let dvx = p.x / m;
      let dvy = p.y / m;
      const dv = Math.hypot(dvx, dvy);
      if (dv > GENTLEST) {
        dvx *= GENTLEST / dv;
        dvy *= GENTLEST / dv;
      }
      body.setLinearVelocity({ x: (v.x + dvx) * (calm ? STEADY : 1), y: (v.y + dvy) * (calm ? STEADY : 1) });
      if (inertia > 0) body.setAngularVelocity((body.getAngularVelocity() + p.turn / inertia) * (calm ? STEADY_TURN : 1));
    }
  }
}

/**
 * How far a point (in a body's own frame) is from the outside of one of its shapes, and which way
 * is out. Negative inside. False for shapes water takes no notice of.
 */
function distanceTo(f: Fixture, x: number, y: number, out: { d: number; nx: number; ny: number }): boolean {
  const shape = f.getShape();
  const type = shape.getType();
  if (type === 'circle') {
    const c = shape as Circle;
    const dx = x - c.m_p.x;
    const dy = y - c.m_p.y;
    const len = Math.hypot(dx, dy);
    out.d = len - c.m_radius;
    out.nx = len > 1e-9 ? dx / len : 0;
    out.ny = len > 1e-9 ? dy / len : 1;
    return true;
  }
  if (type === 'polygon') {
    const p = shape as Polygon;
    let best = -Infinity;
    let at = 0;
    for (let i = 0; i < p.m_count; i++) {
      const n = p.m_normals[i]!;
      const v = p.m_vertices[i]!;
      const s = n.x * (x - v.x) + n.y * (y - v.y);
      if (s > best) {
        best = s;
        at = i;
      }
    }
    out.d = best;
    out.nx = p.m_normals[at]!.x;
    out.ny = p.m_normals[at]!.y;
    return true;
  }
  if (type === 'chain') {
    // A closed outline (every fixed line is one): inside or outside by crossings, then the nearest edge.
    const ch = shape as Chain;
    const v = ch.m_vertices;
    const n = ch.m_count;
    let inside = false;
    let bestD2 = Infinity;
    let bx = 0;
    let by = 0;
    for (let i = 0; i + 1 < n; i++) {
      const a = v[i]!;
      const b = v[i + 1]!;
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len2 = ex * ex + ey * ey;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / len2)) : 0;
      const qx = a.x + ex * t;
      const qy = a.y + ey * t;
      const d2 = (x - qx) * (x - qx) + (y - qy) * (y - qy);
      if (d2 < bestD2) {
        bestD2 = d2;
        bx = qx;
        by = qy;
      }
    }
    const dist = Math.sqrt(bestD2);
    if (dist < 1e-9) {
      out.d = 0;
      out.nx = 0;
      out.ny = 1;
      return true;
    }
    out.d = inside ? -dist : dist;
    out.nx = ((x - bx) / dist) * (inside ? -1 : 1);
    out.ny = ((y - by) / dist) * (inside ? -1 : 1);
    return true;
  }
  return false;
}
