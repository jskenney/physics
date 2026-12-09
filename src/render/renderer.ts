import { bodyBounds } from '../scene/edit';
import { roleInfo, SIGNAL_COLORS, SIGNAL_NAMES } from '../core/settings';
import { drawLook } from './looks';
import { FORCE_COLOUR } from '../explain/explain';
import type { Force } from '../physics/adapter';
import { drawObject, drawPart, PART_COLOUR } from './parts';
import { isObject } from '../scene/objects';
import { CRAYON_COLORS, GRID } from '../core/settings';
import { seeded } from '../core/rng';
import type { Camera } from '../input/camera';
import { getMaterial } from '../materials/registry';
import { HEATER_REACH } from '../physics/melt';
import { FAN_RANGE } from '../physics/planck';
import { bodyContains, jointEnds, selectionBounds, toLocal, toWorld } from '../scene/edit';
import { DROP_SPACING } from '../physics/fluid';
import type { BodyDef, GoalDef, Pose, SceneDoc, ShapeDef, Vec } from '../scene/schema';
import { selectionHandles, type Overlay } from '../tools/tools';
import { paintSprite, type Sprite } from './crayon';
import { getTheme, type Theme } from './theme';

const SELECT = '#2f6fb3';
const MAX_REPAINTS_PER_FRAME = 4;

export interface Poof {
  at: Vec;
  born: number;
}

/** One droplet of spray: where and how fast it started (world), when (seconds of the run), and how big it is (m). */
export interface Spray {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  size: number;
  /** Shown as a still picture, for people who have asked for less movement. */
  still?: boolean;
}

/** A ripple running out along a pool's surface from where something went in. */
export interface Ripple {
  water: string;
  x: number;
  born: number;
  size: number;
}

export interface Frame {
  doc: SceneDoc;
  poseOf: (id: string) => Pose | undefined;
  /** The links of a rope while the simulation runs. */
  ropeOf?: (jointId: string) => [number, number][] | undefined;
  overlays: Overlay[];
  selection: Set<string>;
  previewColor: string;
  showGrid: boolean;
  showHandles: boolean;
  poofs: Poof[];
  sprays?: Spray[];
  /** How wet each wet thing is (0..1), and for one floating in a pool, the height it is wet up to. */
  wet?: Map<string, { amount: number; level?: number }>;
  ripples?: Ripple[];
  now: number;
  /** Level goals to show, with how far along each is. */
  goals?: GoalView[];
  /** A hint: faint outlines of one way to do it. */
  ghost?: { points: Vec[]; closed: boolean }[];
  still?: boolean;
  /** The selected part, if any. */
  joint?: string | null;
  /** Which signals are on, while the simulation runs; null while building, when the parts also show their names. */
  signals?: boolean[] | null;
  /** Seconds since Play, while the simulation runs. */
  time?: number | null;
  /** Level Creator: the object the goals are about, shown with a ring. */
  marked?: string | null;
  /** The only place the player may build, if a challenge limits it. */
  area?: { minX: number; minY: number; maxX: number; maxY: number } | null;
  /** Measurements to draw over the page. */
  measure?: MeasureView | null;
  /** Loose water: the first `count` entries of each list are drops. */
  drops?: { count: number; x: Float32Array; y: Float32Array; vx?: Float32Array; vy?: Float32Array } | null;
  /** Ice that has begun to melt in this run (null once it has melted away), for the drips under it. */
  melting?: Map<string, BodyDef | null> | null;
  /** What is on fire. */
  /** The forces on one object, to draw as arrows from its centre of mass. */
  forces?: { at: [number, number]; weight: number; list: Force[] } | null;
  burning?: string[];
  /** Drawn fires that water has put out. */
  doused?: string[];
  /** Where things have burnt away. */
  scorches?: { x: number; y: number; angle: number }[];
}

export interface MeasureView {
  velocity: boolean;
  centre: boolean;
  /** Where a body's centre of mass is and how it is moving, or undefined for things that are not in the physics. */
  stateOf: (id: string) => { cx: number; cy: number; vx: number; vy: number } | undefined;
  /** The path the followed object has taken. */
  trail: Vec[] | null;
  /** The object the trail and the graph are about. */
  followed: string | null;
}

/** How long a speed arrow is: the distance the thing would cover in this many seconds. */
const ARROW_SECONDS = 0.2;
const MEASURE = '#2f6fb3';
const MEASURE_DARK = '#9fd0ff';
const WATER = '74, 143, 199';
/** Water near its surface, where it is pale and clear, and far down, where it is dark. */
const WATER_LIGHT = '150, 205, 235';
const WATER_DEEP = '32, 88, 150';
/** Loose water starts to look churned at this speed (m/s), and is all foam at the second. */
/** The furthest a fast drop is drawn out each way along its path (m). */
const STREAM_REACH = 0.26;
/**
 * A drop's blob, looked up by how far from its middle a cell is (as a share of its reach, squared). It is
 * 85% solid in the middle, half solid at 45% of the way out, and nothing at the edge; kept as the logarithm
 * of what it lets through, so that blobs can be added.
 */
const BLOB_STEPS = 128;
const BLOB = Float32Array.from({ length: BLOB_STEPS + 1 }, (_, i) => {
  const r = Math.sqrt(i / BLOB_STEPS);
  const solid = r < 0.45 ? 0.85 - (0.35 * r) / 0.45 : (0.5 * (1 - r)) / 0.55;
  return -Math.log(1 - solid);
});
/** Drops in flight this close, one behind the other, are part of one stream (m). */
const STREAM_JOIN = 2.2;
/** How far above a water surface things are mirrored in it (m). */
const REFLECT_REACH = 1.8;
/** How long a floor stays visibly damp after loose water has run off it (s). */
const DAMP_FOR = 20;
/** If loose water takes longer than this to draw (ms a frame, on average), its refraction and reflection are dropped for a few seconds. */
const WATER_BUDGET = 7;
/** The same for one pool's refraction and reflection. */
const POOL_BUDGET = 3;
const FOAM_FROM = 3;
const FOAM_FULL = 7;

export interface GoalView {
  goal: GoalDef;
  done: boolean;
  fraction: number;
}

function paperTile(theme: Theme): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = theme.paper;
  g.fillRect(0, 0, 256, 256);
  const rnd = seeded(11);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rnd() > 0.5 ? theme.grain[0] : theme.grain[1];
    g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
  }
  g.strokeStyle = theme.grain[0];
  for (let i = 0; i < 46; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const a = rnd() * Math.PI;
    g.lineWidth = 0.6 + rnd() * 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * (6 + rnd() * 12), y + Math.sin(a) * (6 + rnd() * 12));
    g.stroke();
  }
  return c;
}

/** Draws the scene with a crayon-on-paper look. Each body is painted once and reused. */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private paper!: CanvasPattern;
  private theme = getTheme('sketchbook');
  /** High contrast: heavier lines for parts and goals. */
  private bold = 1;
  private sprites = new WeakMap<ShapeDef[], Map<string, Sprite>>();
  /** A second sheet that loose water is painted on, so that drops run together into one body of water. */
  private wetSheet: HTMLCanvasElement | null = null;
  /** The soft blob each drop adds to that sheet, and the size it was made for. */
  /** How much water lies over each cell of that sheet, and how much of it is churned; and the picture made from them. */
  private field = new Float32Array(0);
  private foamField = new Float32Array(0);
  private foamBytes = new Uint8Array(0);
  private wetData: ImageData | null = null;
  /** A copy of part of the page, for bending light through water. */
  private scratch: HTMLCanvasElement | null = null;
  private scratch2: HTMLCanvasElement | null = null;
  private maskSheet: HTMLCanvasElement | null = null;
  private maskData: ImageData | null = null;
  /** How long loose water has been taking to draw (ms, smoothed), and until when its costlier effects are left out. */
  private poolCost = 0;
  private poolPlainUntil = 0;
  private waterCost = 0;
  /** May be raised when checking how the effects look on a machine too slow to keep them on. */
  waterBudget = WATER_BUDGET;
  private plainUntil = 0;
  /** Damp patches left on floors where loose water has lain: where, and when it was last wet. */
  private dampSpots = new Map<string, { x: number; y: number; at: number }>();
  private dryAir = new Set<string>();
  private splashed = new WeakSet<Ripple>();
  private puffs = new Map<string, HTMLCanvasElement>();
  private dampClock = -1;
  /** Where the drops of a drawing of loose water will start, in its own frame, worked out once per drawing. */
  private fills = new WeakMap<ShapeDef[], Vec[]>();

  constructor(
    private canvas: HTMLCanvasElement,
    private camera: Camera,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.setLook('sketchbook', false);
  }

  setLook(themeId: string, contrast: boolean): void {
    this.theme = getTheme(themeId);
    this.bold = contrast ? 1.7 : 1;
    this.paper = this.ctx.createPattern(paperTile(this.theme), 'repeat')!;
  }

  resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.camera.resize(w, h);
  }

  private spriteFor(body: BodyDef, budget: { left: number }): Sprite {
    // Shapes are shared between a body and its moved or rotated copies, so dragging does not repaint.
    let variants = this.sprites.get(body.shapes);
    if (!variants) this.sprites.set(body.shapes, (variants = new Map()));
    // A special part is painted in its own colour, not its material's, unless the player chose a colour.
    const skin = body.props?.role && !body.color ? PART_COLOUR[body.props.role] : undefined;
    if (skin) body = { ...body, color: skin };
    const key = `${body.id}|${body.material}|${body.kind}|${body.color ?? ''}|${body.locked ? 1 : 0}`;
    const want = 2 ** (Math.round(Math.log2(this.camera.zoom * this.dpr) * 2) / 2);
    let sprite = variants.get(key);
    const stale = sprite && Math.abs(Math.log2(sprite.scale / want)) > 0.3 && sprite.scale < want * 0.99;
    const tooSharp = sprite && sprite.scale > want * 2.1;
    if (!sprite || ((stale || tooSharp) && budget.left > 0)) {
      if (sprite) budget.left--;
      const fresh = paintSprite(body, want);
      // A capped sprite cannot get sharper; keep it rather than repainting forever.
      if (!sprite || Math.abs(fresh.scale - sprite.scale) > 1e-6) sprite = fresh;
      variants.clear();
      variants.set(key, sprite);
    }
    return sprite;
  }

  draw(f: Frame): void {
    const { ctx, camera: cam } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Paper moves with the world so the page feels physical.
    ctx.save();
    const ox = -((cam.x * cam.zoom) % 256);
    const oy = (cam.y * cam.zoom) % 256;
    ctx.translate(ox, oy);
    ctx.fillStyle = this.paper;
    ctx.fillRect(-ox - 256, -oy - 256, cam.width + 512, cam.height + 512);
    ctx.restore();
    if (f.showGrid) this.drawGrid(this.theme.grid, 1);
    else if (this.theme.ruled) this.drawGrid(this.theme.ruled, 0.55);

    ctx.save();
    ctx.translate(cam.width / 2, cam.height / 2);
    ctx.scale(cam.zoom, -cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const budget = { left: MAX_REPAINTS_PER_FRAME };
    const [vx0, vy1] = cam.screenToWorld(0, 0);
    const [vx1, vy0] = cam.screenToWorld(cam.width, cam.height);
    for (const body of f.doc.bodies) {
      const pose = f.poseOf(body.id) ?? body.pose;
      // Still water is laid over what is in it, further down, so that sunken things are seen through it.
      if (body.props?.role === 'water') continue;
      // Fire, smoke and fog are drawn over everything else, further down.
      if (body.props?.role === 'fire' || body.props?.role === 'smoke' || body.props?.role === 'fog') continue;
      // Loose water is drawn as the drops it will be; once running, it is the drops themselves.
      if (body.props?.role === 'liquid') continue;
      const sprite = this.spriteFor(body, budget);
      const b = sprite.box;
      const reach = Math.hypot(Math.max(-b.minX, b.maxX), Math.max(-b.minY, b.maxY));
      if (pose.x + reach < vx0 || pose.x - reach > vx1 || pose.y + reach < vy0 || pose.y - reach > vy1) continue;
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.scale(1, -1);
      // Glass lets the page show through.
      if (body.material === 'glass' && !body.color) ctx.globalAlpha = 0.72;
      // A sensor is not solid, and looks it.
      if (body.props?.role === 'sensor') ctx.globalAlpha = 0.4;
      // A ready-made object is drawn whole, further down: it is not a block of anything.
      if (!isObject(body)) {
        ctx.drawImage(sprite.canvas, b.minX, -b.maxY, b.maxX - b.minX, b.maxY - b.minY);
        // Wet things are darker and richer in colour, drying back over a few seconds.
        // Not a whole floor, which does not turn dark because one corner of it is under a puddle; anything smaller does.
        const small = body.kind === 'dynamic' || Math.max(b.maxX - b.minX, b.maxY - b.minY) <= 4;
        const wet = small ? f.wet?.get(body.id) : undefined;
        if (wet && wet.amount > 0.02) {
          ctx.save();
          if (wet.level !== undefined) {
            // Floating: only the part that is in the water is wet. The line is level with the pool, whichever way the thing is tilted.
            const local = ctx.getTransform();
            ctx.scale(1, -1);
            ctx.rotate(-pose.angle);
            ctx.translate(-pose.x, -pose.y);
            ctx.beginPath();
            ctx.rect(pose.x - 1e3, wet.level + 0.03 - 2e3, 2e3, 2e3);
            ctx.setTransform(local);
            ctx.clip();
          }
          ctx.globalCompositeOperation = 'multiply';
          ctx.globalAlpha *= 0.6 * wet.amount;
          ctx.drawImage(sprite.canvas, b.minX, -b.maxY, b.maxX - b.minX, b.maxY - b.minY);
          ctx.restore();
        }
      }
      const round = body.shapes[0];
      if (body.props?.role === 'gear' && round?.type === 'circle') {
        // Teeth round the rim: a gear is told from a wheel by its shape.
        const teeth = Math.max(8, Math.round((2 * Math.PI * round.r) / 0.32));
        const mat = getMaterial(body.material);
        ctx.fillStyle = mat.ink;
        ctx.translate(round.c?.[0] ?? 0, -(round.c?.[1] ?? 0));
        for (let i = 0; i < teeth; i++) {
          ctx.rotate((2 * Math.PI) / teeth);
          ctx.fillRect(round.r - 0.04, -0.055, 0.14, 0.11);
        }
        ctx.beginPath();
        ctx.arc(0, 0, round.r * 0.45, 0, Math.PI * 2);
        ctx.strokeStyle = mat.ink;
        ctx.lineWidth = 0.035;
        ctx.stroke();
      }
      ctx.restore();
    }
    // What each special part is, drawn on it: blades on a fan, a face on a timer, rollers on a belt.
    for (const body of f.doc.bodies) {
      const role = body.props?.role;
      if (!role || role === 'water' || role === 'liquid' || role === 'gear' || role === 'fire' || role === 'smoke' || role === 'fog') continue;
      const pose = f.poseOf(body.id) ?? body.pose;
      const signal = body.props?.signal;
      const powered = signal === undefined ? true : (f.signals?.[signal] ?? false);
      // "On" means doing its job: a switch pressed, a fan blowing, a heater hot.
      const on = role === 'switch' || role === 'sensor' || role === 'timer' || role === 'trapdoor' ? !!f.signals && signal !== undefined && !!f.signals[signal] : !!f.signals && powered;
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      const view = { now: f.now, time: f.time ?? null, on, still: !!f.still, px: 1 / cam.zoom };
      if (isObject(body)) {
        if (body.kind === 'decor') ctx.globalAlpha = 0.6;
        drawObject(ctx, body, view);
        // A wet object is dulled a little all over, having no picture of its own to darken.
        const wet = f.wet?.get(body.id);
        const sh = body.shapes[0];
        if (wet && wet.amount > 0.02 && sh && role !== 'sensor') {
          ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = `rgba(60, 90, 130, ${0.32 * wet.amount})`;
          ctx.beginPath();
          if (sh.type === 'circle') ctx.arc(0, 0, sh.r, 0, Math.PI * 2);
          else if (sh.type === 'box') ctx.rect(-sh.hw, -sh.hh, sh.hw * 2, sh.hh * 2);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        }
      } else {
        if (role === 'sensor') ctx.globalAlpha = 0.75;
        drawPart(ctx, body, view);
      }
      ctx.restore();
    }
    // Characters go on top, so that wheels and trays put on them do not hide their faces.
    for (const body of f.doc.bodies) {
      if (!body.look) continue;
      const pose = f.poseOf(body.id) ?? body.pose;
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      drawLook(ctx, body, 1 / cam.zoom);
      ctx.restore();
    }
    const marked = f.marked ? f.doc.bodies.find((b) => b.id === f.marked) : null;
    if (marked) {
      const pose = f.poseOf(marked.id) ?? marked.pose;
      const bb = bodyBounds(marked);
      const px = 1 / cam.zoom;
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.strokeStyle = '#c49a2c';
      ctx.lineWidth = 3 * px * this.bold;
      ctx.setLineDash([6 * px, 5 * px]);
      ctx.beginPath();
      ctx.ellipse((bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2, (bb.maxX - bb.minX) / 2 + 8 * px, (bb.maxY - bb.minY) / 2 + 8 * px, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (f.area) {
      // Where building is allowed, when a challenge limits it.
      const a = f.area;
      const px = 1 / cam.zoom;
      ctx.save();
      ctx.strokeStyle = this.theme.dark ? 'rgba(150, 205, 255, 0.9)' : 'rgba(47, 111, 179, 0.8)';
      ctx.fillStyle = this.theme.dark ? 'rgba(150, 205, 255, 0.07)' : 'rgba(47, 111, 179, 0.06)';
      ctx.lineWidth = 2.5 * px * this.bold;
      ctx.setLineDash([3 * px, 7 * px]);
      ctx.fillRect(a.minX, a.minY, a.maxX - a.minX, a.maxY - a.minY);
      ctx.strokeRect(a.minX, a.minY, a.maxX - a.minX, a.maxY - a.minY);
      ctx.restore();
    }

    this.drawWet(f);
    this.drawDamp(f);
    this.drawSpray(f);
    for (const body of f.doc.bodies) if (body.props?.role === 'water') this.drawWater(body, f.poseOf(body.id) ?? body.pose, f);
    this.drawDrops(f);
    this.drawJoints(f);
    this.drawGoals(f);
    this.drawFire(f);
    this.drawAiry(f);
    this.drawAir(f);
    if (f.measure) this.drawMeasure(f, f.measure);
    if (f.forces) this.drawForces(f.forces);
    this.drawOverlays(f);
    ctx.restore();

    this.drawRoles(f);
    this.drawSelection(f);
    this.drawPoofs(f);
  }

  /** Water fills the box around its drawing, which is what the physics uses too. */
  private drawWater(body: BodyDef, pose: Pose, f: Frame): void {
    const { ctx } = this;
    const b = bodyBounds(body, pose);
    const px = 1 / this.camera.zoom;
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;
    const faint = body.kind === 'decor' ? 0.6 : 1;
    const t = f.still || !f.signals ? 0 : f.now / 1000;
    // The surface: two slow ripples running against each other, never more than a few centimetres high.
    const rings = (f.ripples ?? []).filter((r) => r.water === body.id).map((r) => ({ x: r.x, age: (f.time ?? 0) - r.born, size: r.size }));
    const top = (x: number) => {
      let y = (Math.sin(x * 3.1 + t * 1.7) * 0.022 + Math.sin(x * 7.3 - t * 2.3) * 0.012) * Math.min(1, h / 0.3);
      // Each splash sends a little train of waves out both ways, spreading and dying down.
      for (const r of rings) {
        const d = Math.abs(x - r.x) - 1.5 * r.age;
        y += r.size * Math.exp(-r.age * 1.4) * Math.exp(-(d * d) / 0.18) * Math.cos(d * 14);
      }
      return b.maxY + y;
    };
    const n = Math.max(8, Math.min(240, Math.round(w / Math.max(0.06, 4 * px))));
    const surface = () => {
      for (let i = 0; i <= n; i++) {
        const x = b.minX + (w * i) / n;
        if (i) ctx.lineTo(x, top(x));
        else ctx.moveTo(x, top(x));
      }
    };
    // Bending light is the costly part of a pool. If pools have been slow to draw, it is left out for a while.
    if (f.now >= this.poolPlainUntil) {
      const began = performance.now();
      this.bendLight(b, t);
      this.poolCost += (performance.now() - began - this.poolCost) * 0.1;
      if (this.poolCost > POOL_BUDGET) {
        this.poolPlainUntil = f.now + 4000;
        this.poolCost = 0;
      }
    }
    ctx.save();
    // Clear and pale at the top, deeper and bluer further down, as light is lost on the way.
    const deep = ctx.createLinearGradient(0, b.maxY, 0, b.maxY - Math.max(h, 1.5));
    deep.addColorStop(0, `rgba(${WATER_LIGHT}, ${0.42 * faint})`);
    deep.addColorStop(0.35, `rgba(${WATER}, ${0.5 * faint})`);
    deep.addColorStop(1, `rgba(${WATER_DEEP}, ${0.66 * faint})`);
    ctx.fillStyle = deep;
    ctx.beginPath();
    surface();
    ctx.lineTo(b.maxX, b.minY);
    ctx.lineTo(b.minX, b.minY);
    ctx.closePath();
    ctx.fill();
    // Light let in through the ripples: pale bands just under the surface that drift along.
    if (h > 0.4) {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.1 * faint})`;
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      for (const k of [0.12, 0.26]) {
        for (let i = 0; i <= n; i++) {
          const x = b.minX + (w * i) / n;
          const y = b.maxY - k - Math.sin(x * 2.2 - t * 0.9 + k * 20) * 0.03;
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
    // The surface itself: a darker line with a bright glint riding on it.
    ctx.lineJoin = 'round';
    ctx.strokeStyle = `rgba(${WATER_DEEP}, ${0.9 * faint})`;
    ctx.lineWidth = 2.5 * px * this.bold;
    ctx.beginPath();
    surface();
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.7 * faint})`;
    ctx.lineWidth = 1.2 * px * this.bold;
    ctx.translate(0, -2 * px);
    ctx.beginPath();
    surface();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * What water does to light, for a pool: things under it are seen a little out of place, shifting
   * as the surface moves (refraction), and the surface carries a faint upside-down picture of
   * whatever stands just above it (reflection). Both are made from what has already been painted.
   */
  private bendLight(b: { minX: number; minY: number; maxX: number; maxY: number }, t: number): void {
    const { ctx, camera: cam, dpr } = this;
    const [sx0, sy0] = cam.worldToScreen(b.minX, b.maxY);
    const [sx1, sy1] = cam.worldToScreen(b.maxX, b.minY);
    const X = Math.max(0, Math.floor(sx0 * dpr));
    const Y = Math.max(0, Math.floor(sy0 * dpr));
    const W = Math.min(this.canvas.width, Math.ceil(sx1 * dpr)) - X;
    const H = Math.min(this.canvas.height, Math.ceil(sy1 * dpr)) - Y;
    if (W < 8 || H < 8) return;
    // As much above the surface as can be mirrored: about a metre.
    const R = Math.max(0, Math.min(Y, Math.round(REFLECT_REACH * cam.zoom * dpr), Math.round(H / 0.55)));
    const scratch = (this.scratch ??= document.createElement('canvas'));
    if (scratch.width < W || scratch.height < H + R) {
      scratch.width = Math.max(scratch.width, W);
      scratch.height = Math.max(scratch.height, H + R);
    }
    const sg = scratch.getContext('2d')!;
    sg.clearRect(0, 0, W, H + R);
    sg.drawImage(this.canvas, X, Y - R, W, H + R, 0, 0, W, H + R);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(X, Y, W, H);
    ctx.clip();
    // Refraction: each thin band of the picture under the water is nudged sideways, more the deeper it lies.
    const band = Math.max(2, Math.round(2 * dpr));
    const most = 2.4 * dpr;
    for (let y = 0; y < H; y += band) {
      const deep = Math.min(1, y / (0.6 * cam.zoom * dpr));
      const off = Math.sin(y / (9 * dpr) + t * 2.1) * most * deep;
      if (Math.abs(off) < 0.3) continue;
      ctx.drawImage(scratch, 0, R + y, W, band, X + off, Y + y, W, band);
    }
    // Reflection: what is above, upside down and squashed, strongest at the surface and gone a little way down.
    if (R > 4) {
      const parts = 5;
      for (let i = 0; i < parts; i++) {
        const from = R - ((i + 1) * R) / parts;
        const tall = R / parts;
        ctx.globalAlpha = 0.5 * (1 - i / (parts + 1));
        ctx.setTransform(1, 0, 0, -0.55, X + Math.sin(i * 1.7 + t * 1.6) * 1.2 * dpr, Y);
        ctx.drawImage(scratch, 0, from, W, tall, 0, -(R - from), W, tall);
      }
    }
    ctx.restore();
  }

  /** Scorch marks, the drips falling from ice that is melting, and the glow of each heater that is on. */
  private drawWet(f: Frame): void {
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    for (const k of f.scorches ?? []) {
      // What a fire leaves: a dark smudge and a few flecks of ash.
      ctx.save();
      ctx.translate(k.x, k.y);
      ctx.rotate(k.angle);
      ctx.fillStyle = 'rgba(40, 34, 30, 0.55)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.45, 0.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(90, 84, 78, 0.8)';
      for (const [dx, r] of [[-0.25, 0.05], [0.05, 0.07], [0.28, 0.045]] as const) {
        ctx.beginPath();
        ctx.arc(dx, 0.05, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    const burning = new Set(f.burning ?? []);
    if (f.melting && !f.still) {
      ctx.fillStyle = `rgba(${WATER}, 0.9)`;
      for (const [id, now] of f.melting) {
        if (!now || burning.has(id)) continue;
        const pose = f.poseOf(id) ?? now.pose;
        const bb = bodyBounds(now, pose);
        // Two drops at a time fall from under it, a little apart.
        for (let k = 0; k < 2; k++) {
          const t = (f.now / 700 + k * 0.5 + (pose.x % 1)) % 1;
          const x = bb.minX + (bb.maxX - bb.minX) * (0.3 + 0.4 * k);
          ctx.beginPath();
          ctx.arc(x, bb.minY - t * t * 0.5, Math.max(0.025, 2.5 * px) * (1 - t * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (!f.signals) return;
    for (const body of f.doc.bodies) {
      if (body.props?.role !== 'heater') continue;
      if (body.props.signal !== undefined && !f.signals[body.props.signal]) continue;
      const pose = f.poseOf(body.id) ?? body.pose;
      const bb = bodyBounds(body, pose);
      const cx = (bb.minX + bb.maxX) / 2;
      const cy = (bb.minY + bb.maxY) / 2;
      const beat = f.still ? 0.5 : (f.now / 1400) % 1;
      ctx.save();
      ctx.lineWidth = 2 * px * this.bold;
      // Rings of warmth spreading out to as far as it reaches.
      for (let k = 0; k < 3; k++) {
        const t = (beat + k / 3) % 1;
        ctx.strokeStyle = `rgba(214, 90, 50, ${0.5 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, 0.4 + t * (HEATER_REACH - 0.4), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** For checking: how long loose water takes to draw, whether its costly effects are on, and how many damp patches there are. */
  waterStats(now: number): { ms: number; fancy: boolean; damp: number } {
    return { ms: this.waterCost, fancy: now >= this.plainUntil, damp: this.dampSpots.size };
  }

  /** Note that loose water is lying at this point, if there is a floor just under it. */
  private dampen(f: Frame, x: number, y: number): boolean {
    const gx = Math.round(x / 0.12);
    const gy = Math.round(y / 0.12);
    const key = `${gx},${gy}`;
    const spot = this.dampSpots.get(key);
    if (spot) {
      spot.at = f.time!;
      return true;
    }
    if (this.dryAir.has(key) || this.dampSpots.size > 900) return false;
    // A floor: something fixed, a hand's breadth below. Looked for once for each place.
    const under: Vec = [gx * 0.12, gy * 0.12 - 0.1];
    const floor = f.doc.bodies.some((b) => b.kind === 'fixed' && !b.props?.role && bodyContains(b, f.poseOf(b.id) ?? b.pose, under));
    if (!floor) {
      this.dryAir.add(key);
      return false;
    }
    // Find the top of that floor, so that the patch sits on it and not above.
    let top = under[1];
    for (let k = 0; k < 6; k++) {
      const up: Vec = [under[0], top + 0.03];
      if (!f.doc.bodies.some((b) => b.kind === 'fixed' && !b.props?.role && bodyContains(b, f.poseOf(b.id) ?? b.pose, up))) break;
      top += 0.03;
    }
    this.dampSpots.set(key, { x: gx * 0.12, y: top, at: f.time! });
    return true;
  }

  /** A splash in a pool throws water over its sides: whatever floor lies beside the pool there is left damp. */
  private dampenBesidePools(f: Frame): void {
    for (const r of f.ripples ?? []) {
      if (!r.water || this.splashed.has(r)) continue;
      this.splashed.add(r);
      const pool = f.doc.bodies.find((b) => b.id === r.water);
      if (!pool) continue;
      const box = bodyBounds(pool, f.poseOf(pool.id) ?? pool.pose);
      // The harder the splash, the further it reaches; and only over a side it is near.
      const reach = Math.min(1.6, r.size * 14);
      for (const [edge, out] of [[box.minX, -1], [box.maxX, 1]] as const) {
        if (Math.abs(r.x - edge) > 2.5) continue;
        for (let dx = 0.06; dx <= reach; dx += 0.12) {
          // The first floor found, looking down from the pool's surface to its bed.
          for (let y = box.maxY + 0.1; y >= box.minY - 0.05; y -= 0.12) if (this.dampen(f, edge + out * dx, y)) break;
        }
      }
    }
  }

  /** Floors that loose water has lain on are darker for a while after it has gone. */
  private drawDamp(f: Frame): void {
    // A new run starts dry.
    if (f.time == null || f.time < this.dampClock) {
      this.dampSpots.clear();
      this.dryAir.clear();
    }
    this.dampClock = f.time ?? -1;
    if (f.time != null) this.dampenBesidePools(f);
    if (f.time == null || this.dampSpots.size === 0) return;
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    // Patches of the same dampness are painted as one shape, so that where they overlap is no darker than the rest.
    const shades = 6;
    const paths: Path2D[] = Array.from({ length: shades }, () => new Path2D());
    for (const [key, s] of this.dampSpots) {
      const age = f.time - s.at;
      if (age > DAMP_FOR) {
        this.dampSpots.delete(key);
        continue;
      }
      // Dark for the first half of its time, then drying away.
      const strength = Math.min(1, 2 * (1 - age / DAMP_FOR));
      const path = paths[Math.min(shades - 1, Math.floor(strength * shades))]!;
      path.moveTo(s.x + 0.14, s.y - 0.06);
      path.ellipse(s.x, s.y - 0.06, 0.14, 0.08, 0, 0, Math.PI * 2);
    }
    paths.forEach((path, i) => {
      ctx.fillStyle = `rgba(55, 80, 115, ${(0.7 * (i + 1)) / shades})`;
      ctx.fill(path);
    });
    ctx.restore();
  }

  /** Droplets thrown up by a splash: each flies as a thrown thing does, shrinking and fading as it goes. */
  private drawSpray(f: Frame): void {
    if (!f.sprays?.length) return;
    const { ctx } = this;
    const gx = f.doc.world.gravity[0];
    const gy = f.doc.world.gravity[1];
    ctx.save();
    for (const p of f.sprays) {
      const age = (f.time ?? 0) - p.born;
      if (age < 0 || age > (p.still ? 0.5 : 0.9)) continue;
      // As a still picture the droplets hang where they would be a moment after the splash.
      const t = p.still ? 0.2 : age;
      const left = p.still ? 1 - age / 0.5 : 1 - t / 0.9;
      const x = p.x + p.vx * t + 0.5 * gx * t * t;
      const y = p.y + p.vy * t + 0.5 * gy * t * t;
      ctx.globalAlpha = Math.min(1, left * 1.6);
      ctx.fillStyle = `rgb(${WATER_LIGHT})`;
      ctx.beginPath();
      ctx.arc(x, y, p.size * (0.6 + 0.4 * left), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(x - p.size * 0.2, y + p.size * 0.2, p.size * 0.3 * left, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Loose water. The drops are too small and too many to look like water one by one, so they are
   * blended: each adds a soft blob to a coarse sheet, and wherever enough blobs overlap there is
   * water. That gives one smooth body with a real surface. It is then shaded like still water:
   * a bright line along the top, paler near the surface, deeper blue further down.
   */
  private drawDrops(f: Frame): void {
    const began = performance.now();
    this.paintDrops(f);
    this.waterCost += (performance.now() - began - this.waterCost) * 0.1;
    if (this.waterCost > this.waterBudget && f.now >= this.plainUntil) {
      this.plainUntil = f.now + 4000;
      this.waterCost = 0;
    }
  }

  private paintDrops(f: Frame): void {
    const { ctx, camera: cam } = this;
    const live = f.drops && f.drops.count > 0;
    const still = !f.signals ? f.doc.bodies.filter((b) => b.props?.role === 'liquid') : [];
    if (!live && still.length === 0) return;
    // One cell of the sheet is about three screen pixels: fine enough to look smooth once stretched, coarse enough to be quick.
    const cell = Math.max(2, Math.round(3 * this.dpr));
    const fw = Math.ceil(this.canvas.width / cell);
    const fh = Math.ceil(this.canvas.height / cell);
    const sheet = (this.wetSheet ??= document.createElement('canvas'));
    if (sheet.width !== fw || sheet.height !== fh) {
      sheet.width = fw;
      sheet.height = fh;
    }
    const g = sheet.getContext('2d')!;
    // The blob every drop adds: strong in the middle, fading to nothing. The blobs are added up in a plain list of
    // numbers, one for each cell, which is many times quicker than painting nine hundred little pictures and reading
    // the result back. Each cell holds how much light the water there lets through, as a logarithm, so that
    // adding is the same as laying one see-through blob over another.
    const reach = Math.max(2, (DROP_SPACING * 1.55 * cam.zoom * this.dpr) / cell);
    const cells = fw * fh;
    if (this.field.length !== cells) {
      this.field = new Float32Array(cells);
      this.foamField = new Float32Array(cells);
      this.wetData = null;
    }
    const field = this.field;
    const foamField = this.foamField;
    field.fill(0);
    const half = reach + 1;
    const k = (cam.zoom * this.dpr) / cell;
    const ox = (cam.width * this.dpr) / 2 / cell;
    const oy = (cam.height * this.dpr) / 2 / cell;
    const inv = 1 / (reach * reach);
    const splat = (into: Float32Array, sx: number, sy: number, weight: number) => {
      const x0 = Math.max(0, Math.ceil(sx - reach - 0.5));
      const x1 = Math.min(fw - 1, Math.floor(sx + reach - 0.5));
      const y0 = Math.max(0, Math.ceil(sy - reach - 0.5));
      const y1 = Math.min(fh - 1, Math.floor(sy + reach - 0.5));
      for (let y = y0; y <= y1; y++) {
        const dy = y + 0.5 - sy;
        const row = y * fw;
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - sx;
          const q = (dx * dx + dy * dy) * inv;
          if (q < 1) into[row + x] = into[row + x]! + BLOB[(q * BLOB_STEPS) | 0]! * weight;
        }
      }
    };
    const put = (x: number, y: number) => {
      const sx = ox + (x - cam.x) * k;
      const sy = oy - (y - cam.y) * k;
      if (sx < -half || sy < -half || sx > fw + half || sy > fh + half) return;
      splat(field, sx, sy, 1);
    };
    // A second list, of the water that is moving fast: that is where it is churned white.
    let churned = false;
    /** Drops in flight, to be joined up into streams. */
    const flying: number[] = [];
    if (live) {
      const d = f.drops!;
      for (let i = 0; i < d.count; i++) {
        put(d.x[i]!, d.y[i]!);
        const speed = d.vx && d.vy ? Math.hypot(d.vx[i]!, d.vy[i]!) : 0;
        // Water lying on a floor leaves it damp.
        if (speed < 3 && f.time != null) this.dampen(f, d.x[i]!, d.y[i]!);
        // Water in flight is drawn out along its path, so that a falling stream is a stream and not a string of beads.
        if (speed > 2) {
          // Falling water gathers into beads as it goes (so does a real stream). Each is drawn out both ways along
          // its path, further the faster it falls, so that the beads join up into one stream.
          const step = Math.min(STREAM_REACH, speed * 0.05) / speed / 3;
          for (let n = 1; n <= 3; n++) {
            put(d.x[i]! - d.vx![i]! * step * n, d.y[i]! - d.vy![i]! * step * n);
            put(d.x[i]! + d.vx![i]! * step * n, d.y[i]! + d.vy![i]! * step * n);
          }
          if (flying.length < 160) flying.push(i);
        }
        if (speed > FOAM_FROM) {
          const sx = ox + (d.x[i]! - cam.x) * k;
          const sy = oy - (d.y[i]! - cam.y) * k;
          if (sx < -half || sy < -half || sx > fw + half || sy > fh + half) continue;
          if (!churned) foamField.fill(0);
          splat(foamField, sx, sy, Math.min(1, (speed - FOAM_FROM) / (FOAM_FULL - FOAM_FROM)));
          churned = true;
        }
      }
    }
    // A stream is one thing, though the drops in it travel in bunches. Each drop in flight is joined to the nearest
    // one ahead of it on the same path and going the same way, by filling the gap between them with water.
    if (live && flying.length > 1) {
      const d = f.drops!;
      for (const i of flying) {
        const vx = d.vx![i]!;
        const vy = d.vy![i]!;
        const v = Math.hypot(vx, vy);
        let best = -1;
        let near = STREAM_JOIN;
        let crowded = false;
        for (const j of flying) {
          if (j === i) continue;
          const dx = d.x[j]! - d.x[i]!;
          const dy = d.y[j]! - d.y[i]!;
          const gap = Math.hypot(dx, dy);
          if (gap >= STREAM_JOIN) continue;
          // Ahead of it, nearly dead ahead, and moving nearly as it does.
          if ((dx * vx + dy * vy) / (gap * v) < 0.95) continue;
          // With another close in front, this drop is inside a bunch; only the one at the front of a bunch reaches for the next bunch.
          if (gap < DROP_SPACING * 1.6) {
            crowded = true;
            break;
          }
          // Further along it will be going faster, having fallen further: allow for that, but not for a drop on some other errand.
          if (gap >= near || Math.hypot(d.vx![j]! - vx, d.vy![j]! - vy) > 2 + 2.2 * gap) continue;
          near = gap;
          best = j;
        }
        if (crowded) continue;
        if (best < 0) continue;
        const n = Math.ceil(near / (DROP_SPACING * 0.5));
        for (let k = 1; k < n; k++) put(d.x[i]! + ((d.x[best]! - d.x[i]!) * k) / n, d.y[i]! + ((d.y[best]! - d.y[i]!) * k) / n);
      }
    }
    for (const body of still) {
      let spots = this.fills.get(body.shapes);
      if (!spots) {
        // The same honeycomb the physics fills it with.
        spots = [];
        const zero = { x: 0, y: 0, angle: 0 };
        const bb = bodyBounds(body);
        let row = 0;
        for (let y = bb.minY + DROP_SPACING / 2; y < bb.maxY && spots.length < 900; y += DROP_SPACING * 0.866, row++) {
          for (let x = bb.minX + DROP_SPACING / 2 + (row % 2 ? DROP_SPACING / 2 : 0); x < bb.maxX; x += DROP_SPACING) if (bodyContains(body, zero, [x, y])) spots.push([x, y]);
        }
        this.fills.set(body.shapes, spots);
      }
      const pose = body.pose;
      const c = Math.cos(pose.angle);
      const sn = Math.sin(pose.angle);
      for (const [lx, ly] of spots) put(pose.x + lx * c - ly * sn, pose.y + lx * sn + ly * c);
    }
    // Wherever the blobs add up to enough, there is water; shade it by how far below its own surface each point is.
    const img = (this.wetData ??= g.createImageData(fw, fh));
    const px = img.data;
    for (let i = 0; i < cells; i++) {
      const v = field[i]!;
      px[i * 4 + 3] = v > 0 ? 255 * (1 - Math.exp(-v)) : 0;
    }
    let foam: Uint8Array | null = null;
    if (churned) {
      foam = this.foamBytes.length === cells ? this.foamBytes : (this.foamBytes = new Uint8Array(cells));
      for (let i = 0; i < cells; i++) foam[i] = foamField[i]! > 0 ? 255 * (1 - Math.exp(-foamField[i]!)) : 0;
    }
    const tick = f.still ? 0 : Math.floor(((f.time ?? 0) * 1000) / 120);
    const EDGE = 96;
    const FULL = 132;
    // How many cells down the water reaches its deepest colour (about a metre).
    const fathom = Math.max(6, (1.1 * cam.zoom * this.dpr) / cell);
    const [lr, lg, lb] = WATER_LIGHT.split(',').map(Number) as [number, number, number];
    const [mr, mg, mb] = WATER.split(',').map(Number) as [number, number, number];
    const [dr, dg, db] = WATER_DEEP.split(',').map(Number) as [number, number, number];
    // Where the water's surface is in each column, evened out along its length so that the shading has no stripes.
    const top = new Float32Array(fw).fill(-1);
    for (let x = 0; x < fw; x++) {
      for (let y = 0; y < fh; y++) {
        if (px[(y * fw + x) * 4 + 3]! >= EDGE) {
          top[x] = y;
          break;
        }
      }
    }
    const level = new Float32Array(fw).fill(-1);
    for (let x = 0; x < fw; x++) {
      if (top[x]! < 0) continue;
      let sum = 0;
      let n = 0;
      for (let dx = -5; dx <= 5; dx++) {
        const t = top[x + dx];
        // Only neighbours at about the same height are part of the same surface.
        if (t !== undefined && t >= 0 && Math.abs(t - top[x]!) < fathom * 0.5) {
          sum += t;
          n++;
        }
      }
      level[x] = sum / n;
    }
    // Water at rest is flat. Where the outline is only a little off its own evened-out level, that is the
    // lumpiness of the drops and not a wave: fill the dips and shave the bumps, so that still water lies level.
    // Real waves and splashes are further off the level than that, and are left as they are.
    const CALM = 3;
    for (let x = 0; x < fw; x++) {
      if (top[x]! < 0) continue;
      const flat = Math.round(level[x]!);
      const off = flat - top[x]!;
      if (off === 0 || Math.abs(off) > CALM) continue;
      // Level with its neighbours on both sides: the edge of the water, where it meets a wall, keeps its shape.
      if ((top[x - 1] ?? -1) < 0 || (top[x + 1] ?? -1) < 0) continue;
      if (off < 0) for (let y = flat; y < top[x]!; y++) px[(y * fw + x) * 4 + 3] = 255;
      else for (let y = top[x]!; y < flat; y++) px[(y * fw + x) * 4 + 3] = 0;
      top[x] = flat;
    }
    // A gap this tall in a column (a metre or so) means separate water below, with a surface of its own; less is a thing sitting in the water.
    const apart = Math.max(8, (1.2 * cam.zoom * this.dpr) / cell);
    /** The lowest water in each column. */
    const bot = new Int32Array(fw).fill(-1);
    const inside = new Uint8Array(fw * fh);
    for (let x = 0; x < fw; x++) {
      let from = level[x]!;
      let last = -1;
      let dry = true;
      for (let y = top[x]! < 0 ? fh : top[x]!; y < fh; y++) {
        const o = (y * fw + x) * 4;
        const a = px[o + 3]!;
        if (a < EDGE) {
          px[o + 3] = 0;
          dry = true;
          continue;
        }
        // Well inside the water, away from its edges and from the walls that hold it: where light is bent.
        if (a >= 235) inside[y * fw + x] = 255;
        if (dry && last >= 0 && y - last > apart) from = y;
        // The glint is only on water open to the air: the very top of each separate body.
        const surface = dry && (last < 0 || from === y);
        dry = false;
        last = y;
        bot[x] = y;
        const depth = Math.max(0, y - from);
        // A soft edge, so that the outline is smooth and not stepped.
        const solid = a >= FULL ? 1 : (a - EDGE) / (FULL - EDGE);
        // A wisp of water in the air (a stream, a droplet) is too thin to have a bright top: it is simply water-coloured.
        const thin = (surface || depth < 1.2) && (y + 4 >= fh || px[((y + 4) * fw + x) * 4 + 3]! < EDGE);
        if (thin) {
          px[o] = mr + (lr - mr) * 0.35;
          px[o + 1] = mg + (lg - mg) * 0.35;
          px[o + 2] = mb + (lb - mb) * 0.35;
          px[o + 3] = 200 * solid;
        } else if (surface || depth < 1.2) {
          // The top of the water catches the light.
          px[o] = 232;
          px[o + 1] = 245;
          px[o + 2] = 252;
          px[o + 3] = 225 * solid;
        } else {
          const u = Math.min(1, depth / fathom);
          const near = Math.min(1, u * 3);
          const far = Math.max(0, (u - 1 / 3) * 1.5);
          px[o] = lr + (mr - lr) * near + (dr - mr) * far;
          px[o + 1] = lg + (mg - lg) * near + (dg - mg) * far;
          px[o + 2] = lb + (mb - lb) * near + (db - mb) * far;
          px[o + 3] = (115 + 60 * u) * solid;
        }
        // Churned water is white with air: the faster it moves, the whiter.
        if (foam) {
          // Only a body of water foams: a thin stream in the air stays clear.
          // Froth is bubbles, not paint: it is broken up, and the pattern shifts a few times a second.
          const fleck = (((x * 73856093) ^ (y * 19349663) ^ (tick * 83492791)) >>> 0) % 256 / 255;
          // And only in water that is broad: a stream in the air does not froth.
          const broad = x >= 6 && x + 6 < fw && px[o - 24 + 3]! > 0 && px[o + 24 + 3]! >= EDGE ? 1 : 0;
          const w = broad * Math.min(0.62, foam[o >> 2]! / 200) * Math.max(0, Math.min(1, (a - 215) / 35)) * (0.35 + 0.65 * fleck);
          if (w > 0.02) {
            px[o] = px[o]! + (246 - px[o]!) * w;
            px[o + 1] = px[o + 1]! + (250 - px[o + 1]!) * w;
            px[o + 2] = px[o + 2]! + (253 - px[o + 2]!) * w;
            px[o + 3] = px[o + 3]! + (235 * solid - px[o + 3]!) * w;
          }
        }
      }
    }
    // Anything above a column's first water is clear.
    for (let x = 0; x < fw; x++) for (let y = 0, end = top[x]! < 0 ? fh : top[x]!; y < end; y++) px[(y * fw + x) * 4 + 3] = 0;
    g.putImageData(img, 0, 0);
    const runs: [number, number][] = [];
    for (let x = 1, from = -1; x <= fw; x++) {
      const joined = x < fw && top[x]! >= 0 && top[x - 1]! >= 0 && Math.abs(top[x]! - top[x - 1]!) <= 1 && !(foam && foam[top[x]! * fw + x]! > 60);
      if (joined && from < 0) from = x - 1;
      if (!joined && from >= 0) {
        // Short stretches are streams and spray, which have no surface to speak of.
        if (x - 1 - from >= 8) runs.push([from, x - 1]);
        from = -1;
      }
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // The sheet is already soft-edged; the quickest smooth stretch is all it needs.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    // What water does to light, as in a pool. First refraction: the picture of whatever lies under the water is
    // redrawn in thin bands nudged sideways, and kept only where there is water.
    let c0 = fw;
    let c1 = -1;
    let r0 = fh;
    let r1 = -1;
    for (let x = 0; x < fw; x++) {
      if (top[x]! < 0) continue;
      c0 = Math.min(c0, x);
      c1 = Math.max(c1, x);
      r0 = Math.min(r0, top[x]!);
      r1 = Math.max(r1, bot[x]!);
    }
    const tt = f.still || !f.signals ? 0 : f.now / 1000;
    // Bending and mirroring the picture is the costly part. If water has been slow to draw, it is left out for a while.
    if (c1 >= c0 && r1 > r0 && f.now >= this.plainUntil) {
      const X = c0 * cell;
      const Y = r0 * cell;
      const W = Math.min(this.canvas.width - X, (c1 - c0 + 1) * cell);
      const H = Math.min(this.canvas.height - Y, (r1 - r0 + 1) * cell);
      const copy = (this.scratch ??= document.createElement('canvas'));
      const work = (this.scratch2 ??= document.createElement('canvas'));
      for (const c of [copy, work]) {
        if (c.width < W) c.width = W;
        if (c.height < H) c.height = H;
      }
      const cg = copy.getContext('2d')!;
      cg.clearRect(0, 0, W, H);
      cg.drawImage(this.canvas, X, Y, W, H, 0, 0, W, H);
      const wg = work.getContext('2d')!;
      wg.globalCompositeOperation = 'source-over';
      wg.clearRect(0, 0, work.width, work.height);
      const band = Math.max(3, Math.round(3 * this.dpr));
      for (let y = 0; y < H; y += band) wg.drawImage(copy, 0, y, W, band, Math.sin((Y + y) / (9 * this.dpr) + tt * 2.1) * 2.2 * this.dpr, y, W, band);
      // Keep it only well inside the water, so that the walls and floor that hold the water stay straight.
      const maskSheet = (this.maskSheet ??= document.createElement('canvas'));
      if (maskSheet.width !== fw || maskSheet.height !== fh) {
        maskSheet.width = fw;
        maskSheet.height = fh;
      }
      const mg = maskSheet.getContext('2d')!;
      // The same picture is written over each frame, not made afresh.
      const mask = this.maskData && this.maskData.width === fw && this.maskData.height === fh ? this.maskData : (this.maskData = mg.createImageData(fw, fh));
      for (let i = 0; i < inside.length; i++) mask.data[i * 4 + 3] = inside[i]!;
      mg.putImageData(mask, 0, 0);
      wg.globalCompositeOperation = 'destination-in';
      wg.imageSmoothingEnabled = true;
      wg.drawImage(maskSheet, c0, r0, c1 - c0 + 1, r1 - r0 + 1, 0, 0, (c1 - c0 + 1) * cell, (r1 - r0 + 1) * cell);
      wg.globalCompositeOperation = 'source-over';
      ctx.drawImage(work, 0, 0, W, H, X, Y, W, H);
      // Then reflection: along each level stretch of surface, what is above it, upside down and squashed, no deeper than the water is.
      for (const [a0, a1] of runs) {
        let hi = fh;
        let lo = -1;
        let shallow = fh;
        for (let x = a0; x <= a1; x++) {
          hi = Math.min(hi, top[x]!);
          lo = Math.max(lo, top[x]!);
          shallow = Math.min(shallow, bot[x]! - top[x]!);
        }
        if (lo - hi > 2) continue;
        const sy = Math.round(((hi + lo) / 2 + 0.5) * cell);
        const sx = a0 * cell;
        const sw = (a1 - a0 + 1) * cell;
        const R = Math.min(sy, Math.round(REFLECT_REACH * cam.zoom * this.dpr), Math.round((shallow * cell) / 0.55));
        if (R < 6) continue;
        cg.clearRect(0, 0, copy.width, copy.height);
        if (copy.width < sw) copy.width = sw;
        if (copy.height < R) copy.height = R;
        cg.drawImage(this.canvas, sx, sy - R, sw, R, 0, 0, sw, R);
        ctx.save();
        ctx.beginPath();
        ctx.rect(sx, sy, sw, R * 0.55);
        ctx.clip();
        const parts = 5;
        for (let i = 0; i < parts; i++) {
          const from = R - ((i + 1) * R) / parts;
          ctx.globalAlpha = 0.5 * (1 - i / (parts + 1));
          ctx.setTransform(1, 0, 0, -0.55, sx + Math.sin(i * 1.7 + tt * 1.6) * 1.2 * this.dpr, sy);
          ctx.drawImage(copy, 0, from, sw, R / parts, 0, -(R - from), sw, R / parts);
        }
        ctx.restore();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(sheet, 0, 0, fw * cell, fh * cell);
    // The surface itself, as on a pool: a darker line with a glint on it, gently rippling, wherever the water lies open and level.
    const t = tt;
    const rings = (f.ripples ?? []).filter((r) => r.water === '').map((r) => ({ x: r.x, age: (f.time ?? 0) - r.born, size: r.size }));
    const unit = cam.zoom * this.dpr;
    const lift = (x: number) => {
      const wx = cam.x + ((x + 0.5) * cell - (cam.width * this.dpr) / 2) / unit;
      let y = Math.sin(wx * 3.1 + t * 1.7) * 0.018 + Math.sin(wx * 7.3 - t * 2.3) * 0.01;
      for (const r of rings) {
        const dist = Math.abs(wx - r.x) - 1.5 * r.age;
        y += r.size * Math.exp(-r.age * 1.4) * Math.exp(-(dist * dist) / 0.18) * Math.cos(dist * 14);
      }
      return -y * unit;
    };
    for (const [colour, width, dy] of [[`rgba(${WATER_DEEP}, 0.75)`, 2.2, 0], ['rgba(255, 255, 255, 0.65)', 1.1, -1.8]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width * this.dpr * this.bold;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const [a0, a1] of runs) {
        for (let x = a0; x <= a1; x++) {
          const yy = (top[x]! + 0.5) * cell + lift(x) + dy * this.dpr;
          if (x === a0) ctx.moveTo((x + 0.5) * cell, yy);
          else ctx.lineTo((x + 0.5) * cell, yy);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Cartoon flames on whatever is burning, with a little smoke. Drawn over the objects. */
  private drawFire(f: Frame): void {
    if (!f.burning?.length) return;
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    const on = new Set(f.burning);
    for (const body of f.doc.bodies) {
      if (!on.has(body.id)) continue;
      const pose = f.poseOf(body.id) ?? body.pose;
      const bb = bodyBounds(body, pose);
      const w = bb.maxX - bb.minX;
      const h = bb.maxY - bb.minY;
      // Charred: a dark wash over the whole thing.
      ctx.fillStyle = 'rgba(40, 30, 24, 0.35)';
      ctx.fillRect(bb.minX, bb.minY, w, h);
      // Flames stand along its top, taller in the middle, each one flickering in its own time.
      const n = Math.max(2, Math.min(9, Math.round(w / 0.3)));
      for (let i = 0; i < n; i++) {
        const x = bb.minX + (w * (i + 0.5)) / n;
        const flick = f.still ? 0.8 : 0.7 + 0.3 * Math.sin(f.now / 90 + i * 2.1 + pose.x);
        const tall = (0.35 + 0.25 * Math.sin((Math.PI * (i + 0.5)) / n)) * flick + Math.min(0.3, h * 0.3);
        const wide = Math.max(0.1, (w / n) * 0.6);
        for (const [scale, colour] of [[1, '#e2562f'], [0.62, '#f2a33a'], [0.3, '#fde27a']] as const) {
          ctx.fillStyle = colour;
          ctx.beginPath();
          ctx.moveTo(x - wide * scale, bb.maxY - 0.05);
          ctx.quadraticCurveTo(x - wide * scale, bb.maxY + tall * scale * 0.5, x + (f.still ? 0 : Math.sin(f.now / 140 + i) * 0.04), bb.maxY + tall * scale);
          ctx.quadraticCurveTo(x + wide * scale, bb.maxY + tall * scale * 0.5, x + wide * scale, bb.maxY - 0.05);
          ctx.closePath();
          ctx.fill();
        }
        ctx.strokeStyle = '#8f3020';
        ctx.lineWidth = 1.2 * px * this.bold;
      }
      if (!f.still) {
        // Puffs of smoke drifting up and thinning out.
        for (let k = 0; k < 3; k++) {
          const t = (f.now / 1600 + k / 3 + (pose.x % 1)) % 1;
          ctx.fillStyle = `rgba(90, 88, 86, ${0.35 * (1 - t)})`;
          ctx.beginPath();
          ctx.arc((bb.minX + bb.maxX) / 2 + Math.sin(t * 5 + k) * 0.15, bb.maxY + 0.7 + t * 1.4, 0.12 + t * 0.18, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  /** Drawings that are fire, smoke or fog: each fills the box round its drawing, over whatever is inside. */
  private drawAiry(f: Frame): void {
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    const out = new Set(f.doused ?? []);
    for (const body of f.doc.bodies) {
      const role = body.props?.role;
      if (role !== 'fire' && role !== 'smoke' && role !== 'fog') continue;
      const pose = f.poseOf(body.id) ?? body.pose;
      const bb = bodyBounds(body, pose);
      const w = bb.maxX - bb.minX;
      const h = bb.maxY - bb.minY;
      const faint = body.kind === 'decor' ? 0.6 : 1;
      const rnd = seeded(body.id.split('').reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 7));
      const t = f.still ? 0 : f.now / 1000;
      ctx.save();
      if (role === 'fire' && out.has(body.id)) {
        // Put out: a damp, charred patch and a last wisp of steam.
        ctx.fillStyle = 'rgba(40, 30, 24, 0.3)';
        ctx.fillRect(bb.minX, bb.minY, w, Math.min(h, 0.12));
        for (let k = 0; k < 3 && !f.still; k++) {
          const u = (t / 2.2 + k / 3) % 1;
          ctx.fillStyle = `rgba(200, 205, 210, ${0.35 * (1 - u)})`;
          ctx.beginPath();
          ctx.arc(bb.minX + w * (0.3 + 0.2 * k) + Math.sin(u * 5 + k) * 0.1, bb.minY + 0.2 + u * Math.max(0.8, h), 0.1 + u * 0.15, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (role === 'fire') {
        // A glow, then tongues of flame standing from the bottom to the top of the drawing.
        ctx.globalAlpha = faint;
        ctx.fillStyle = 'rgba(242, 163, 58, 0.22)';
        ctx.fillRect(bb.minX, bb.minY, w, h);
        const n = Math.max(2, Math.min(24, Math.round(w / 0.28)));
        for (const [scale, colour] of [[1, '#e2562f'], [0.66, '#f2a33a'], [0.34, '#fde27a']] as const) {
          ctx.fillStyle = colour;
          for (let i = 0; i < n; i++) {
            const x = bb.minX + (w * (i + 0.5)) / n;
            const flick = f.still ? 0.9 : 0.78 + 0.22 * Math.sin(t * 11 + i * 2.1 + pose.x);
            const tall = h * (0.8 + 0.25 * Math.sin((Math.PI * (i + 0.5)) / n)) * flick * scale;
            const wide = (w / n) * 0.62 * scale;
            // The flames lean with the page's wind.
            const lean = (f.still ? 0 : Math.sin(t * 7 + i) * 0.05) + Math.max(-0.5, Math.min(0.5, (f.doc.world.wind ?? 0) * 0.12)) * tall;
            ctx.beginPath();
            ctx.moveTo(x - wide, bb.minY);
            ctx.quadraticCurveTo(x - wide, bb.minY + tall * 0.5, x + lean, bb.minY + tall);
            ctx.quadraticCurveTo(x + wide, bb.minY + tall * 0.5, x + wide, bb.minY);
            ctx.closePath();
            ctx.fill();
          }
        }
      } else {
        // Soft round puffs. Smoke is grey and climbs; fog is pale and barely stirs.
        const smoke = role === 'smoke';
        const size = smoke ? 0.34 : 0.5;
        // Fog is thick enough to hide what is in it; smoke lets a little through.
        const n = Math.max(8, Math.min(180, Math.round((w * h) / (size * size * (smoke ? 0.55 : 0.3)))));
        // Smoke is dark on a light page and pale on a dark one, so that it shows on both; fog is white with a little grey in it.
        const shade = smoke ? (this.theme.dark ? '168, 163, 158' : '78, 76, 74') : this.theme.dark ? '214, 221, 228' : '208, 214, 221';
        for (let i = 0; i < n; i++) {
          const u = rnd();
          const v = rnd();
          const r = size * (0.7 + 0.6 * rnd());
          const rise = smoke ? (v + t * (0.08 + 0.06 * u)) % 1 : v;
          const x = bb.minX + u * w + Math.sin(t * (smoke ? 0.9 : 0.35) + i) * (smoke ? 0.08 : 0.14);
          const y = bb.minY + rise * h;
          // Smoke thins out as it nears the top, where it starts again from the bottom.
          const thin = smoke ? Math.sin(Math.PI * rise) : 1;
          // Each puff is soft all the way to its edge, so that they melt into one cloud and no outlines show.
          ctx.globalAlpha = (smoke ? 0.6 : 1) * faint * (0.4 + 0.6 * thin);
          ctx.drawImage(this.puff(shade), x - r * 1.35, y - r * 1.35, r * 2.7, r * 2.7);
        }
      }
      // While building, a dashed edge shows how far it reaches.
      if (!f.signals) {
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = role === 'fire' ? '#8f3020' : this.theme.dark ? '#d8dee4' : '#5d5a57';
        ctx.lineWidth = 1.5 * px * this.bold;
        ctx.setLineDash([6 * px, 5 * px]);
        ctx.strokeRect(bb.minX, bb.minY, w, h);
      }
      ctx.restore();
    }
  }

  /** A soft round puff of one colour: dense in the middle, fading smoothly to nothing. Made once for each colour. */
  private puff(shade: string): HTMLCanvasElement {
    let c = this.puffs.get(shade);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = 96;
      const g = c.getContext('2d')!;
      const fade = g.createRadialGradient(48, 48, 0, 48, 48, 48);
      fade.addColorStop(0, `rgba(${shade}, 0.9)`);
      fade.addColorStop(0.35, `rgba(${shade}, 0.62)`);
      fade.addColorStop(0.7, `rgba(${shade}, 0.2)`);
      fade.addColorStop(1, `rgba(${shade}, 0)`);
      g.fillStyle = fade;
      g.fillRect(0, 0, 96, 96);
      this.puffs.set(shade, c);
    }
    return c;
  }

  /** While running: the stream of air from each fan and the flame of each thruster. */
  private drawAir(f: Frame): void {
    if (!f.signals) return;
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    const dark = this.theme.dark;
    for (const body of f.doc.bodies) {
      const role = body.props?.role;
      if (role !== 'fan' && !(role === 'thruster' && body.kind === 'dynamic')) continue;
      // One told to work on a signal shows nothing while the signal is off.
      if (body.props?.signal !== undefined && !f.signals[body.props.signal]) continue;
      const pose = f.poseOf(body.id) ?? body.pose;
      const bb = bodyBounds(body);
      const dir = body.props?.dir ?? 0;
      const across = dir % 2 === 0 ? bb.maxY - bb.minY : bb.maxX - bb.minX;
      const along = dir % 2 === 0 ? bb.maxX - bb.minX : bb.maxY - bb.minY;
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.translate((bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2);
      ctx.rotate((dir * Math.PI) / 2);
      if (role === 'fan') {
        // Dashes that travel with the air and thin out as it slows.
        const half = Math.max(0.4, across / 2);
        const t = f.still ? 0 : (f.now / 1000) % 1;
        ctx.lineWidth = 2 * px * this.bold;
        ctx.lineCap = 'round';
        for (let lane = -1; lane <= 1; lane++) {
          for (let k = 0; k < 5; k++) {
            const at = along / 2 + ((k + t + (lane ? 0.5 : 0)) % 5) * (FAN_RANGE / 5);
            const fade = 1 - at / FAN_RANGE;
            if (fade <= 0) continue;
            ctx.strokeStyle = dark ? `rgba(243, 239, 228, ${0.55 * fade})` : `rgba(47, 42, 37, ${0.45 * fade})`;
            ctx.beginPath();
            ctx.moveTo(at, lane * half * 0.7);
            ctx.lineTo(at + 0.35 * fade + 0.1, lane * half * 0.7);
            ctx.stroke();
          }
        }
      } else {
        const flick = f.still ? 1 : 0.85 + 0.15 * Math.sin(f.now / 45 + pose.x);
        const len = Math.max(0.3, across) * 1.2 * flick;
        ctx.fillStyle = 'rgba(231, 154, 60, 0.9)';
        ctx.strokeStyle = '#a5402d';
        ctx.lineWidth = 1.5 * px * this.bold;
        ctx.beginPath();
        ctx.moveTo(-along / 2, across * 0.4);
        ctx.lineTo(-along / 2 - len, 0);
        ctx.lineTo(-along / 2, -across * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Speed arrows, balance points, and the trail and ring of the followed object. In world coordinates. */
  /** An arrow for each force on the explained object, as long as the force is big; its weight is always 1.2 m long. */
  private drawForces(v: { at: [number, number]; weight: number; list: Force[] }): void {
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    const unit = 1.2 / Math.max(v.weight, 1e-3, ...(v.weight > 0 ? [] : v.list.map((f) => Math.hypot(f.fx, f.fy))));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const arrow = (fx: number, fy: number, colour: string, width: number) => {
      const size = Math.hypot(fx, fy);
      const len = Math.min(4, size * unit);
      if (len < 10 * px) return;
      const ux = fx / size;
      const uy = fy / size;
      const [x0, y0] = v.at;
      const x1 = x0 + ux * len;
      const y1 = y0 + uy * len;
      const head = Math.min(len * 0.45, 11 * px);
      // A pale edge under the arrow keeps it readable over anything.
      for (const [c, w] of [[this.theme.dark ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.85)', width + 3], [colour, width]] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w * px * this.bold;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.moveTo(x1 - ux * head - uy * head * 0.6, y1 - uy * head + ux * head * 0.6);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x1 - ux * head + uy * head * 0.6, y1 - uy * head - ux * head * 0.6);
        ctx.stroke();
      }
    };
    for (const f of v.list) arrow(f.fx, f.fy, FORCE_COLOUR[f.kind], 3.5);
    ctx.fillStyle = FORCE_COLOUR.net;
    ctx.beginPath();
    ctx.arc(v.at[0], v.at[1], 3.5 * px, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawMeasure(f: Frame, m: MeasureView): void {
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    const colour = this.theme.dark ? MEASURE_DARK : MEASURE;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (m.trail && m.trail.length > 1) {
      ctx.strokeStyle = colour;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 2 * px * this.bold;
      ctx.setLineDash([2 * px, 5 * px]);
      ctx.beginPath();
      m.trail.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    for (const body of f.doc.bodies) {
      if (body.kind !== 'dynamic') continue;
      const s = m.stateOf(body.id);
      if (!s) continue;
      if (body.id === m.followed) {
        const bb = bodyBounds(body);
        const r = Math.hypot(bb.maxX - bb.minX, bb.maxY - bb.minY) / 2 + 7 * px;
        const pose = f.poseOf(body.id) ?? body.pose;
        const lx = (bb.minX + bb.maxX) / 2;
        const ly = (bb.minY + bb.maxY) / 2;
        ctx.strokeStyle = colour;
        ctx.lineWidth = 2.5 * px * this.bold;
        ctx.setLineDash([7 * px, 5 * px]);
        ctx.beginPath();
        ctx.arc(pose.x + lx * Math.cos(pose.angle) - ly * Math.sin(pose.angle), pose.y + lx * Math.sin(pose.angle) + ly * Math.cos(pose.angle), r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (m.centre) {
        // The usual sign for a centre of mass: a circle in quarters, two of them filled.
        const r = 6 * px;
        ctx.lineWidth = 1.5 * px * this.bold;
        ctx.strokeStyle = '#2f2a25';
        ctx.fillStyle = '#fffaf0';
        ctx.beginPath();
        ctx.arc(s.cx, s.cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2f2a25';
        for (const a of [0, Math.PI]) {
          ctx.beginPath();
          ctx.moveTo(s.cx, s.cy);
          ctx.arc(s.cx, s.cy, r, a, a + Math.PI / 2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(s.cx, s.cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      const speed = Math.hypot(s.vx, s.vy);
      if (m.velocity && f.signals && speed > 0.25) {
        const ex = s.cx + s.vx * ARROW_SECONDS;
        const ey = s.cy + s.vy * ARROW_SECONDS;
        const head = Math.min(9 * px, speed * ARROW_SECONDS * 0.5);
        const ux = s.vx / speed;
        const uy = s.vy / speed;
        ctx.strokeStyle = ctx.fillStyle = colour;
        ctx.lineWidth = 3 * px * this.bold;
        ctx.beginPath();
        ctx.moveTo(s.cx, s.cy);
        ctx.lineTo(ex - ux * head, ey - uy * head);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - ux * head * 1.6 - uy * head * 0.7, ey - uy * head * 1.6 + ux * head * 0.7);
        ctx.lineTo(ex - ux * head * 1.6 + uy * head * 0.7, ey - uy * head * 1.6 - ux * head * 0.7);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** While building: a dashed line in a signal's colour from everything that turns it on to everything that works on it. */
  private drawLinks(f: Frame): void {
    if (f.signals) return;
    const { ctx, camera: cam } = this;
    const from: Vec[][] = SIGNAL_NAMES.map(() => []);
    const to: Vec[][] = SIGNAL_NAMES.map(() => []);
    for (const body of f.doc.bodies) {
      const role = body.props?.role;
      const signal = body.props?.signal;
      if (!role || signal === undefined) continue;
      const info = roleInfo(role);
      const bb = bodyBounds(body, body.pose);
      const at: Vec = [(bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2];
      if (role === 'switch' || role === 'sensor' || role === 'timer') from[signal]?.push(at);
      else if (role === 'trapdoor' || info.power) to[signal]?.push(at);
    }
    for (const j of f.doc.joints) if (j.params?.motor && j.params.waitFor !== undefined) to[j.params.waitFor]?.push(j.anchor);
    ctx.save();
    ctx.lineWidth = 1.6 * this.bold;
    ctx.setLineDash([2, 6]);
    ctx.lineCap = 'round';
    from.forEach((sources, s) => {
      if (sources.length * to[s]!.length > 24) return;
      ctx.strokeStyle = SIGNAL_COLORS[s]!;
      for (const a of sources) {
        for (const b of to[s]!) {
          const p = cam.worldToScreen(a[0], a[1]);
          const q = cam.worldToScreen(b[0], b[1]);
          ctx.beginPath();
          ctx.moveTo(p[0], p[1]);
          ctx.lineTo(q[0], q[1]);
          ctx.stroke();
        }
      }
    });
    ctx.restore();
  }

  /** The letter of its signal beside every motor and slider that works on one, lit while the signal is on. */
  private drawWaits(f: Frame): void {
    const { ctx, camera: cam } = this;
    for (const j of f.doc.joints) {
      const signal = j.params?.waitFor;
      if (!j.params?.motor || signal === undefined) continue;
      const body = f.doc.bodies.find((b) => b.id === j.a);
      const at = body ? toWorld(f.poseOf(body.id) ?? body.pose, toLocal(body.pose, j.anchor)) : j.anchor;
      const [x, y] = cam.worldToScreen(at[0], at[1]);
      if (x < -30 || y < -30 || x > cam.width + 30 || y > cam.height + 30) continue;
      const lit = f.signals?.[signal] ?? false;
      const colour = SIGNAL_COLORS[signal]!;
      ctx.save();
      ctx.translate(x + 13, y - 13);
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fillStyle = lit ? colour : '#fffaf0';
      ctx.fill();
      ctx.lineWidth = 2 * this.bold;
      ctx.strokeStyle = lit ? '#fffaf0' : colour;
      ctx.stroke();
      ctx.fillStyle = lit ? '#fffaf0' : colour;
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(SIGNAL_NAMES[signal]!, 0, 0.5);
      ctx.restore();
    }
  }

  /** A badge on every special part: its arrow or its signal letter, and its name while building. */
  private drawRoles(f: Frame): void {
    this.drawLinks(f);
    this.drawWaits(f);
    const { ctx, camera: cam } = this;
    const dark = this.theme.dark;
    for (const body of f.doc.bodies) {
      const role = body.props?.role;
      if (!role) continue;
      const info = roleInfo(role);
      if (((role === 'water' || role === 'liquid' || role === 'fire' || role === 'smoke' || role === 'fog') && f.signals) || role === 'gear') continue;
      if (role === 'planet') {
        // Faint rings round a planet: where its pull is half, and a tenth, of Earth's.
        const mu = (9.8 / Math.PI) * Math.max(0.01, (bodyBounds(body).maxX - bodyBounds(body).minX) * (bodyBounds(body).maxY - bodyBounds(body).minY) * (body.shapes[0]?.type === 'circle' ? Math.PI / 4 : 1));
        const pose = f.poseOf(body.id) ?? body.pose;
        const bb = bodyBounds(body, pose);
        const [px, py] = cam.worldToScreen((bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2);
        ctx.save();
        ctx.strokeStyle = dark ? 'rgba(243, 239, 228, 0.35)' : 'rgba(47, 42, 37, 0.28)';
        ctx.lineWidth = 1.2 * this.bold;
        ctx.setLineDash([3, 7]);
        for (const g of [4.9, 0.98]) {
          ctx.beginPath();
          ctx.arc(px, py, Math.sqrt(mu / g) * cam.zoom, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        if (f.signals) continue;
      }
      const pose = f.poseOf(body.id) ?? body.pose;
      const bb = bodyBounds(body);
      const lx = (bb.minX + bb.maxX) / 2;
      const ly = (bb.minY + bb.maxY) / 2;
      const [x, y] = cam.worldToScreen(pose.x + lx * Math.cos(pose.angle) - ly * Math.sin(pose.angle), pose.y + lx * Math.sin(pose.angle) + ly * Math.cos(pose.angle));
      if (x < -40 || y < -40 || x > cam.width + 40 || y > cam.height + 40) continue;
      const signal = body.props?.signal ?? 0;
      // A fan, thruster or magnet told to work on a signal shows that signal's colour, and lights with it.
      const wired = info.signal || (info.power && body.props?.signal !== undefined);
      // The picture on the part says what it is and which way it points; the badge is for its signal letter.
      const badge = !!wired;
      const lit = wired ? (f.signals?.[signal] ?? false) : false;
      const colour = wired ? SIGNAL_COLORS[signal]! : role === 'hazard' || role === 'heater' ? '#a5402d' : '#2f2a25';
      const R = 9;
      // Where the part reaches to on screen, so that the badge sits on its corner and the name under it.
      const halfW = Math.min(70, ((bb.maxX - bb.minX) * cam.zoom) / 2);
      const halfH = Math.min(70, ((bb.maxY - bb.minY) * cam.zoom) / 2);
      if (badge) {
        ctx.save();
        ctx.translate(x + halfW, y - halfH);
        ctx.beginPath();
        ctx.arc(0, 0, R, 0, Math.PI * 2);
        ctx.fillStyle = lit ? colour : '#fffaf0';
        ctx.fill();
        ctx.lineWidth = (lit ? 4 : 2.2) * this.bold;
        ctx.strokeStyle = lit ? '#fffaf0' : colour;
        ctx.stroke();
        if (lit) {
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = colour;
          ctx.beginPath();
          ctx.arc(0, 0, R + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = lit ? '#fffaf0' : colour;
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(SIGNAL_NAMES[signal]!, 0, 1);
        ctx.restore();
      }
      if (f.signals) continue;
      const label = `${info.label}${role === 'timer' ? ` ${body.props?.seconds ?? 2} s` : ''}${role === 'launcher' && body.props?.kick ? (body.props.kick <= 3 ? ', gentle' : ', medium') : ''}${info.power && wired ? ` on ${SIGNAL_NAMES[signal]}` : ''}`;
      ctx.save();
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineWidth = 3;
      ctx.strokeStyle = dark ? 'rgba(30, 40, 36, 0.85)' : 'rgba(255, 250, 240, 0.9)';
      ctx.strokeText(label, x, y + halfH + 5);
      ctx.fillStyle = dark ? '#f3efe4' : '#2f2a25';
      ctx.fillText(label, x, y + halfH + 5);
      ctx.restore();
    }
  }

  private drawGrid(rgb: string, strength: number): void {
    const { ctx, camera: cam } = this;
    const step = cam.zoom >= 60 && strength === 1 ? GRID : cam.zoom >= 22 ? 1 : 5;
    const [x0, y1] = cam.screenToWorld(0, 0);
    const [x1, y0] = cam.screenToWorld(cam.width, cam.height);
    ctx.lineWidth = 1;
    const style = (v: number) => `rgba(${rgb}, ${(Math.abs(v / 5 - Math.round(v / 5)) < 1e-6 ? 0.3 : Math.abs(v - Math.round(v)) < 1e-6 ? 0.17 : 0.08) * strength * this.bold})`;
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
      const sx = Math.round(cam.worldToScreen(x, 0)[0]) + 0.5;
      ctx.strokeStyle = style(x);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, cam.height);
      ctx.stroke();
    }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
      const sy = Math.round(cam.worldToScreen(0, y)[1]) + 0.5;
      ctx.strokeStyle = style(y);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(cam.width, sy);
      ctx.stroke();
    }
  }

  /** Pins, glue, motors, springs and ropes, drawn where their bodies have carried them. */
  private drawJoints(f: Frame): void {
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    const ink = this.theme.ink;
    for (const j of f.doc.joints) {
      // The level's own machinery is drawn smaller, so it does not hide what it drives.
      const r = Math.max(0.1, 6 * px) * (j.locked ? 0.6 : 1);
      const e = jointEnds(f.doc, j, (b) => f.poseOf(b.id) ?? b.pose);
      const picked = f.joint === j.id;
      ctx.save();
      ctx.lineWidth = Math.max(0.035, 2 * px) * this.bold;
      ctx.strokeStyle = picked ? SELECT : ink;
      if (j.type === 'slider' && e.b) {
        // The track, with a stop at each end, and a runner where the thing has got to along it.
        const dx = e.b[0] - e.a[0];
        const dy = e.b[1] - e.a[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * r * 0.9;
        const ny = (dx / len) * r * 0.9;
        ctx.lineWidth = Math.max(0.05, 2.5 * px) * this.bold;
        ctx.beginPath();
        ctx.moveTo(e.a[0], e.a[1]);
        ctx.lineTo(e.b[0], e.b[1]);
        for (const p of [e.a, e.b]) {
          ctx.moveTo(p[0] - nx, p[1] - ny);
          ctx.lineTo(p[0] + nx, p[1] + ny);
        }
        ctx.stroke();
        const rider = f.doc.bodies.find((b) => b.id === j.a);
        const at = rider ? toWorld(f.poseOf(rider.id) ?? rider.pose, toLocal(rider.pose, j.anchor)) : j.anchor;
        ctx.translate(at[0], at[1]);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.fillStyle = j.params?.motor ? '#d2553f' : this.theme.hub;
        ctx.fillRect(-r * 0.9, -r * 0.7, r * 1.8, r * 1.4);
        ctx.strokeRect(-r * 0.9, -r * 0.7, r * 1.8, r * 1.4);
        if (j.params?.motor) {
          // An arrow for a pusher; an arrow each way for a piston.
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = Math.max(0.03, 1.5 * px);
          const back = (j.params.motorSpeed ?? 1) < 0;
          ctx.beginPath();
          ctx.moveTo(-r * 0.5, 0);
          ctx.lineTo(r * 0.5, 0);
          if (j.params.piston || !back) {
            ctx.moveTo(r * 0.15, -r * 0.35);
            ctx.lineTo(r * 0.5, 0);
            ctx.lineTo(r * 0.15, r * 0.35);
          }
          if (j.params.piston || back) {
            ctx.moveTo(-r * 0.15, -r * 0.35);
            ctx.lineTo(-r * 0.5, 0);
            ctx.lineTo(-r * 0.15, r * 0.35);
          }
          ctx.stroke();
        }
      } else if (j.type === 'pulley' && e.b && j.params?.wheel) {
        const w = j.params.wheel;
        const R = Math.max(0.18, 8 * px);
        ctx.lineWidth = Math.max(0.06, 3 * px) * this.bold;
        ctx.strokeStyle = picked ? SELECT : this.theme.rope;
        ctx.beginPath();
        ctx.moveTo(e.a[0], e.a[1]);
        ctx.lineTo(w[0], w[1]);
        ctx.lineTo(e.b[0], e.b[1]);
        ctx.stroke();
        ctx.lineWidth = Math.max(0.035, 2 * px) * this.bold;
        ctx.strokeStyle = picked ? SELECT : ink;
        ctx.fillStyle = this.theme.hub;
        ctx.beginPath();
        ctx.arc(w[0], w[1], R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ink;
        for (const [p, size] of [[w, 0.3], [e.a, 0.55], [e.b, 0.55]] as const) {
          ctx.beginPath();
          ctx.arc(p[0], p[1], (p === w ? R : r) * size, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (e.b) {
        const dx = e.b[0] - e.a[0];
        const dy = e.b[1] - e.a[1];
        const len = Math.hypot(dx, dy) || 1;
        ctx.beginPath();
        ctx.moveTo(e.a[0], e.a[1]);
        if (j.type === 'spring') {
          const coils = Math.max(4, Math.round(len / 0.22));
          for (let i = 1; i < coils; i++) {
            const t = i / coils;
            const side = (i % 2 ? 1 : -1) * 0.14;
            ctx.lineTo(e.a[0] + dx * t - (dy / len) * side, e.a[1] + dy * t + (dx / len) * side);
          }
          ctx.strokeStyle = picked ? SELECT : this.theme.spring;
          ctx.lineTo(e.b[0], e.b[1]);
        } else {
          ctx.lineWidth = Math.max(0.06, 3 * px) * this.bold;
          ctx.strokeStyle = picked ? SELECT : this.theme.rope;
          const links = f.ropeOf?.(j.id);
          if (links && links.length > 1) {
            // Through the middle of every link, rounding the corners between them.
            const pts = [e.a, ...links, e.b];
            for (let i = 1; i < pts.length - 1; i++) {
              const p = pts[i]!;
              const q = pts[i + 1]!;
              if (i === pts.length - 2) ctx.quadraticCurveTo(p[0], p[1], q[0], q[1]);
              else ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
            }
          } else {
            // A short rope has no links: when its ends are closer than its length it hangs slack.
            const full = j.anchorB ? Math.hypot(j.anchorB[0] - j.anchor[0], j.anchorB[1] - j.anchor[1]) : len;
            const sag = full > len ? Math.sqrt(full * full - len * len) * 0.6 : 0;
            ctx.quadraticCurveTo((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2 - sag, e.b[0], e.b[1]);
          }
        }
        ctx.stroke();
        ctx.fillStyle = ink;
        for (const p of [e.a, e.b]) {
          ctx.beginPath();
          ctx.arc(p[0], p[1], r * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (j.type === 'weld') {
        ctx.translate(e.a[0], e.a[1]);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#e3c43d';
        ctx.fillRect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
        ctx.strokeRect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
      } else {
        const motor = j.params?.motor ?? false;
        ctx.fillStyle = motor ? '#d2553f' : this.theme.hub;
        ctx.beginPath();
        ctx.arc(e.a[0], e.a[1], r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = motor ? '#fff' : ink;
        ctx.beginPath();
        ctx.arc(e.a[0], e.a[1], r * 0.35, 0, Math.PI * 2);
        ctx.fill();
        if (motor) {
          // An arrow round the hub shows which way it turns.
          const ccw = (j.params?.motorSpeed ?? 0) > 0;
          const R = r * 1.9;
          const a0 = Math.PI * 0.15;
          const a1 = Math.PI * 1.1;
          ctx.strokeStyle = picked ? SELECT : this.theme.dark ? '#ff9d8a' : '#8f3020';
          ctx.beginPath();
          ctx.arc(e.a[0], e.a[1], R, a0, a1);
          ctx.stroke();
          const tip = ccw ? a1 : a0;
          const dir = ccw ? 1 : -1;
          const tx = e.a[0] + Math.cos(tip) * R;
          const ty = e.a[1] + Math.sin(tip) * R;
          const tang = tip + (dir * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(tx + Math.cos(tang) * r * 0.9, ty + Math.sin(tang) * r * 0.9);
          ctx.lineTo(tx + Math.cos(tip) * r * 0.6, ty + Math.sin(tip) * r * 0.6);
          ctx.lineTo(tx - Math.cos(tip) * r * 0.6, ty - Math.sin(tip) * r * 0.6);
          ctx.closePath();
          ctx.fillStyle = picked ? SELECT : this.theme.dark ? '#ff9d8a' : '#8f3020';
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  /** Stars, target zones and hint sketches, in world coordinates. */
  /** A tick mark centred on a point, in world units. */
  private tick(x: number, y: number, size: number, dark: boolean): void {
    const { ctx } = this;
    ctx.save();
    ctx.setLineDash([]);
    ctx.strokeStyle = dark ? '#d9ffd4' : '#2c6a27';
    ctx.lineWidth = Math.max(size * 0.28, 3 / this.camera.zoom) * Math.min(this.bold, 1.3);
    ctx.beginPath();
    ctx.moveTo(x - size, y);
    ctx.lineTo(x - size * 0.3, y - size * 0.7);
    ctx.lineTo(x + size, y + size * 0.8);
    ctx.stroke();
    ctx.restore();
  }

  private drawGoals(f: Frame): void {
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    for (const g of f.ghost ?? []) {
      ctx.save();
      ctx.strokeStyle = this.theme.dark ? 'rgba(150, 205, 255, 0.9)' : 'rgba(47, 111, 179, 0.75)';
      ctx.lineWidth = 3 * px * this.bold;
      ctx.setLineDash([9 * px, 7 * px]);
      ctx.beginPath();
      g.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (g.closed) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    const dark = this.theme.dark;
    for (const { goal, done, fraction } of f.goals ?? []) {
      // A chain-reaction count has no place on the page; it is shown in the bar.
      if (goal.type === 'events') continue;
      const z = goal.zone;
      ctx.save();
      if (goal.type === 'reach' && z.shape === 'circle') {
        const bob = done || f.still ? 0 : Math.sin(f.now / 420 + z.x) * 0.05;
        const R = z.r * 0.95;
        ctx.translate(z.x, z.y + bob);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 ? R * 0.46 : R;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.globalAlpha = done ? 0.35 : 1;
        ctx.fillStyle = done ? '#fff6cf' : '#f4c531';
        ctx.strokeStyle = dark ? '#ffe9a6' : '#8a6410';
        ctx.lineWidth = 2.5 * px * this.bold;
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;
        if (done) this.tick(0, 0, R * 0.55, dark);
      } else {
        const b = z.shape === 'circle' ? { minX: z.x - z.r, maxX: z.x + z.r, minY: z.y - z.r, maxY: z.y + z.r } : z;
        const w = b.maxX - b.minX;
        ctx.fillStyle = done ? 'rgba(95, 165, 90, 0.4)' : 'rgba(244, 197, 49, 0.16)';
        ctx.fillRect(b.minX, b.minY, w, b.maxY - b.minY);
        if (!done && fraction > 0) {
          ctx.fillStyle = 'rgba(95, 165, 90, 0.45)';
          ctx.fillRect(b.minX, b.minY, w * fraction, b.maxY - b.minY);
        }
        ctx.strokeStyle = done ? (dark ? '#a8e6a1' : '#3f7a3a') : dark ? '#ffe9a6' : '#8a6410';
        ctx.lineWidth = 2.5 * px * this.bold;
        // Finished goals change shape as well as colour: a solid edge and a tick.
        if (!done) ctx.setLineDash([8 * px, 6 * px]);
        ctx.strokeRect(b.minX, b.minY, w, b.maxY - b.minY);
        if (done) this.tick((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, Math.min(w, b.maxY - b.minY) * 0.28, dark);
      }
      ctx.restore();
    }
  }

  /** In-progress drawings, in world coordinates. */
  private drawOverlays(f: Frame): void {
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    const trace = (pts: Vec[], closed: boolean) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (closed) ctx.closePath();
    };
    for (const o of f.overlays) {
      ctx.save();
      ctx.strokeStyle = f.previewColor;
      ctx.fillStyle = f.previewColor;
      if (o.type === 'path') {
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = o.width;
        trace(o.points, o.closed);
        ctx.stroke();
      } else if (o.type === 'rect') {
        ctx.globalAlpha = 0.35;
        ctx.fillRect(Math.min(o.a[0], o.b[0]), Math.min(o.a[1], o.b[1]), Math.abs(o.a[0] - o.b[0]), Math.abs(o.a[1] - o.b[1]));
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 2 * px;
        ctx.strokeRect(Math.min(o.a[0], o.b[0]), Math.min(o.a[1], o.b[1]), Math.abs(o.a[0] - o.b[0]), Math.abs(o.a[1] - o.b[1]));
      } else if (o.type === 'circle') {
        ctx.beginPath();
        ctx.arc(o.c[0], o.c[1], o.r, 0, Math.PI * 2);
        ctx.globalAlpha = 0.35;
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 2 * px;
        ctx.stroke();
      } else if (o.type === 'ghost') {
        ctx.globalAlpha = 0.55;
        ctx.translate(o.body.pose.x, o.body.pose.y);
        ctx.rotate(o.body.pose.angle);
        drawObject(ctx, o.body, { now: f.now, time: null, on: false, still: true, px });
      } else if (o.type === 'dots') {
        o.points.forEach((p, i) => {
          ctx.beginPath();
          ctx.arc(p[0], p[1], (i === 0 ? 7 : 4) * px, 0, Math.PI * 2);
          ctx.fillStyle = i === 0 ? '#fff' : f.previewColor;
          ctx.fill();
          ctx.lineWidth = 2 * px;
          ctx.stroke();
        });
      } else if (o.type === 'marquee') {
        ctx.strokeStyle = SELECT;
        ctx.fillStyle = 'rgba(47, 111, 179, 0.08)';
        ctx.lineWidth = 1.5 * px;
        ctx.setLineDash([6 * px, 4 * px]);
        const x = Math.min(o.a[0], o.b[0]);
        const y = Math.min(o.a[1], o.b[1]);
        ctx.fillRect(x, y, Math.abs(o.a[0] - o.b[0]), Math.abs(o.a[1] - o.b[1]));
        ctx.strokeRect(x, y, Math.abs(o.a[0] - o.b[0]), Math.abs(o.a[1] - o.b[1]));
      } else if (o.type === 'eraser') {
        ctx.strokeStyle = '#6b6258';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 1.5 * px;
        ctx.beginPath();
        ctx.arc(o.at[0], o.at[1], o.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawSelection(f: Frame): void {
    if (f.selection.size === 0) return;
    const { ctx, camera: cam } = this;
    const box = selectionBounds(f.doc, f.selection);
    if (!box) return;
    const [x0, y0] = cam.worldToScreen(box.minX, box.maxY);
    const [x1, y1] = cam.worldToScreen(box.maxX, box.minY);
    ctx.save();
    ctx.strokeStyle = SELECT;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x0 - 3, y0 - 3, x1 - x0 + 6, y1 - y0 + 6);
    ctx.setLineDash([]);
    if (f.showHandles) {
      const h = selectionHandles(box, cam.zoom);
      const knob = cam.worldToScreen(h.rotate[0], h.rotate[1]);
      ctx.beginPath();
      ctx.moveTo((x0 + x1) / 2, y0 - 3);
      ctx.lineTo(knob[0], knob[1]);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.lineWidth = 2;
      for (const c of h.corners) {
        const [sx, sy] = cam.worldToScreen(c[0], c[1]);
        ctx.beginPath();
        ctx.rect(sx - 6, sy - 6, 12, 12);
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(knob[0], knob[1], 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /** A rejected scribble disappears in a little puff of crayon dust. */
  private drawPoofs(f: Frame): void {
    const { ctx, camera: cam } = this;
    for (const p of f.poofs) {
      const t = (f.now - p.born) / 450;
      if (t < 0 || t > 1) continue;
      const [sx, sy] = cam.worldToScreen(p.at[0], p.at[1]);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.4;
        ctx.fillStyle = CRAYON_COLORS[i % CRAYON_COLORS.length]!;
        ctx.beginPath();
        ctx.arc(sx + Math.cos(a) * (6 + t * 22), sy + Math.sin(a) * (6 + t * 22), 3.5 * (1 - t) + 1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

/** Colour used to preview what is about to be drawn. */
export function previewColorFor(material: string, color: string | null): string {
  return color ?? getMaterial(material).ink;
}
