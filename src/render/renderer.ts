import { CRAYON_COLORS, GRID } from '../core/settings';
import { seeded } from '../core/rng';
import type { Camera } from '../input/camera';
import { getMaterial } from '../materials/registry';
import { jointEnds, selectionBounds } from '../scene/edit';
import type { BodyDef, GoalDef, Pose, SceneDoc, ShapeDef, Vec } from '../scene/schema';
import { selectionHandles, type Overlay } from '../tools/tools';
import { paintSprite, type Sprite } from './crayon';

const PAPER = '#f6f1e4';
const SELECT = '#2f6fb3';
const MAX_REPAINTS_PER_FRAME = 4;

export interface Poof {
  at: Vec;
  born: number;
}

export interface Frame {
  doc: SceneDoc;
  poseOf: (id: string) => Pose | undefined;
  overlays: Overlay[];
  selection: Set<string>;
  previewColor: string;
  showGrid: boolean;
  showHandles: boolean;
  poofs: Poof[];
  now: number;
  /** Level goals to show, with how far along each is. */
  goals?: GoalView[];
  /** A hint: faint outlines of one way to do it. */
  ghost?: { points: Vec[]; closed: boolean }[];
  still?: boolean;
  /** The selected part, if any. */
  joint?: string | null;
}

export interface GoalView {
  goal: GoalDef;
  done: boolean;
  fraction: number;
}

function paperTile(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, 256, 256);
  const rnd = seeded(11);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(120, 96, 60, 0.05)' : 'rgba(255, 255, 255, 0.35)';
    g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
  }
  g.strokeStyle = 'rgba(120, 96, 60, 0.045)';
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
  private paper: CanvasPattern;
  private sprites = new WeakMap<ShapeDef[], Map<string, Sprite>>();

  constructor(
    private canvas: HTMLCanvasElement,
    private camera: Camera,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.paper = this.ctx.createPattern(paperTile(), 'repeat')!;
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
    if (f.showGrid) this.drawGrid();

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
      const sprite = this.spriteFor(body, budget);
      const b = sprite.box;
      const reach = Math.hypot(Math.max(-b.minX, b.maxX), Math.max(-b.minY, b.maxY));
      if (pose.x + reach < vx0 || pose.x - reach > vx1 || pose.y + reach < vy0 || pose.y - reach > vy1) continue;
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.scale(1, -1);
      ctx.drawImage(sprite.canvas, b.minX, -b.maxY, b.maxX - b.minX, b.maxY - b.minY);
      ctx.restore();
    }

    this.drawJoints(f);
    this.drawGoals(f);
    this.drawOverlays(f);
    ctx.restore();

    this.drawSelection(f);
    this.drawPoofs(f);
  }

  private drawGrid(): void {
    const { ctx, camera: cam } = this;
    const step = cam.zoom >= 60 ? GRID : cam.zoom >= 22 ? 1 : 5;
    const [x0, y1] = cam.screenToWorld(0, 0);
    const [x1, y0] = cam.screenToWorld(cam.width, cam.height);
    ctx.lineWidth = 1;
    const style = (v: number) => (Math.abs(v / 5 - Math.round(v / 5)) < 1e-6 ? 'rgba(74, 110, 150, 0.3)' : Math.abs(v - Math.round(v)) < 1e-6 ? 'rgba(74, 110, 150, 0.17)' : 'rgba(74, 110, 150, 0.08)');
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
    const r = Math.max(0.1, 6 * px);
    for (const j of f.doc.joints) {
      const e = jointEnds(f.doc, j, (b) => f.poseOf(b.id) ?? b.pose);
      const picked = f.joint === j.id;
      ctx.save();
      ctx.lineWidth = Math.max(0.035, 2 * px);
      ctx.strokeStyle = picked ? SELECT : '#2f2a25';
      if (e.b) {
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
          ctx.strokeStyle = picked ? SELECT : '#47525d';
          ctx.lineTo(e.b[0], e.b[1]);
        } else {
          ctx.lineWidth = Math.max(0.06, 3 * px);
          ctx.strokeStyle = picked ? SELECT : '#8a5a2b';
          // A rope shorter than its length hangs slack.
          const full = j.anchorB ? Math.hypot(j.anchorB[0] - j.anchor[0], j.anchorB[1] - j.anchor[1]) : len;
          const sag = full > len ? Math.sqrt(full * full - len * len) * 0.6 : 0;
          ctx.quadraticCurveTo((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2 - sag, e.b[0], e.b[1]);
        }
        ctx.stroke();
        ctx.fillStyle = '#2f2a25';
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
        ctx.fillStyle = motor ? '#d2553f' : '#fff';
        ctx.beginPath();
        ctx.arc(e.a[0], e.a[1], r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = motor ? '#fff' : '#2f2a25';
        ctx.beginPath();
        ctx.arc(e.a[0], e.a[1], r * 0.35, 0, Math.PI * 2);
        ctx.fill();
        if (motor) {
          // An arrow round the hub shows which way it turns.
          const ccw = (j.params?.motorSpeed ?? 0) > 0;
          const R = r * 1.9;
          const a0 = Math.PI * 0.15;
          const a1 = Math.PI * 1.1;
          ctx.strokeStyle = picked ? SELECT : '#8f3020';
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
          ctx.fillStyle = picked ? SELECT : '#8f3020';
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  /** Stars, target zones and hint sketches, in world coordinates. */
  private drawGoals(f: Frame): void {
    const { ctx } = this;
    const px = 1 / this.camera.zoom;
    for (const g of f.ghost ?? []) {
      ctx.save();
      ctx.strokeStyle = 'rgba(47, 111, 179, 0.75)';
      ctx.lineWidth = 3 * px;
      ctx.setLineDash([9 * px, 7 * px]);
      ctx.beginPath();
      g.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (g.closed) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    for (const { goal, done, fraction } of f.goals ?? []) {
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
        ctx.strokeStyle = '#8a6410';
        ctx.lineWidth = 2.5 * px;
        ctx.fill();
        ctx.stroke();
      } else {
        const b = z.shape === 'circle' ? { minX: z.x - z.r, maxX: z.x + z.r, minY: z.y - z.r, maxY: z.y + z.r } : z;
        const w = b.maxX - b.minX;
        ctx.fillStyle = done ? 'rgba(95, 165, 90, 0.4)' : 'rgba(244, 197, 49, 0.16)';
        ctx.fillRect(b.minX, b.minY, w, b.maxY - b.minY);
        if (!done && fraction > 0) {
          ctx.fillStyle = 'rgba(95, 165, 90, 0.45)';
          ctx.fillRect(b.minX, b.minY, w * fraction, b.maxY - b.minY);
        }
        ctx.strokeStyle = done ? '#3f7a3a' : '#8a6410';
        ctx.lineWidth = 2.5 * px;
        ctx.setLineDash([8 * px, 6 * px]);
        ctx.strokeRect(b.minX, b.minY, w, b.maxY - b.minY);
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
