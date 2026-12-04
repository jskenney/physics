import { GRID, type Settings, type ToolId } from '../core/settings';
import type { Store } from '../core/store';
import { makeCircle, makeLine, makePolygon, makeRect, processStroke, type StrokeResult } from '../drawing/stroke';
import type { Camera } from '../input/camera';
import type { PointerTool } from '../input/input';
import {
  addBody,
  bodyBounds,
  hitTest,
  MAX_BODIES,
  moveBody,
  nextId,
  removeBodies,
  rotateBody,
  scaleBody,
  selectionBounds,
  updateBodies,
  type Box,
} from '../scene/edit';
import type { SceneDoc, Vec } from '../scene/schema';
import type { Simulation } from '../sim/simulation';

/** Things a tool wants drawn on top of the scene while it is in use. */
export type Overlay =
  | { type: 'path'; points: Vec[]; width: number; closed: boolean }
  | { type: 'circle'; c: Vec; r: number }
  | { type: 'rect'; a: Vec; b: Vec }
  | { type: 'dots'; points: Vec[] }
  | { type: 'marquee'; a: Vec; b: Vec }
  | { type: 'eraser'; at: Vec; r: number };

export interface ToolContext {
  camera: Camera;
  store: Store;
  sim: Simulation;
  settings: Settings;
  toast(message: string): void;
  /** A drawing was too small or tangled to use; show it vanishing at this point. */
  poof(at: Vec): void;
  /** Sound and other feedback for a successful placement. */
  placed(): void;
}

export interface Tool extends PointerTool {
  overlay(): Overlay[];
  hover?(sx: number, sy: number): void;
  /** Enter pressed. */
  confirm?(): void;
  cursor: string;
}

const HANDLE_PX = 9;
const ROTATE_OFFSET_PX = 30;

abstract class BaseTool implements Tool {
  cursor = 'crosshair';
  constructor(protected ctx: ToolContext) {}

  protected world(sx: number, sy: number, snap = true): Vec {
    const p = this.ctx.camera.screenToWorld(sx, sy);
    if (snap && this.ctx.settings.snap) return [Math.round(p[0] / GRID) * GRID, Math.round(p[1] / GRID) * GRID];
    return p;
  }

  /** Add a finished drawing to the scene as one undoable edit. */
  protected place(result: StrokeResult, at: Vec): void {
    const { store, settings } = this.ctx;
    if (!result.ok) {
      this.ctx.poof(at);
      return;
    }
    if (store.doc.bodies.length >= MAX_BODIES) {
      this.ctx.toast('This page is full. Erase something to draw more.');
      return;
    }
    store.commit(
      addBody(store.doc, {
        id: nextId(store.doc),
        kind: settings.kind,
        material: settings.material,
        ...(settings.color ? { color: settings.color } : {}),
        shapes: result.shapes,
        pose: result.pose,
        ...(result.stroke ? { stroke: result.stroke } : {}),
      }),
    );
    this.ctx.placed();
  }

  abstract down(sx: number, sy: number, e: PointerEvent): void;
  abstract move(sx: number, sy: number, e: PointerEvent): void;
  abstract up(sx: number, sy: number, e: PointerEvent): void;
  abstract cancel(): void;
  abstract overlay(): Overlay[];
}

class CrayonTool extends BaseTool {
  private pts: Vec[] = [];
  private drawing = false;

  down(sx: number, sy: number) {
    this.drawing = true;
    this.pts = [this.world(sx, sy, false)];
  }
  move(sx: number, sy: number, e: PointerEvent) {
    if (!this.drawing) return;
    // Browsers batch fast pointer movement; the batched points keep quick strokes smooth.
    const batch = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const rect = (e.target as Element | null)?.getBoundingClientRect?.();
    if (batch.length > 1 && rect) {
      for (const c of batch) this.pts.push(this.world(c.clientX - rect.left, c.clientY - rect.top, false));
    } else {
      this.pts.push(this.world(sx, sy, false));
    }
  }
  up() {
    if (!this.drawing) return;
    this.drawing = false;
    const pts = this.pts;
    this.pts = [];
    const { settings, camera } = this.ctx;
    this.place(processStroke(pts, { thickness: settings.thickness, pxSize: 1 / camera.zoom, tidy: settings.tidy }), pts[pts.length - 1]!);
  }
  cancel() {
    this.drawing = false;
    this.pts = [];
  }
  overlay(): Overlay[] {
    return this.pts.length > 1 ? [{ type: 'path', points: this.pts, width: this.ctx.settings.thickness, closed: false }] : [];
  }
}

abstract class DragTool extends BaseTool {
  protected a: Vec | null = null;
  protected b: Vec | null = null;
  down(sx: number, sy: number) {
    this.a = this.b = this.world(sx, sy);
  }
  move(sx: number, sy: number, e: PointerEvent) {
    if (this.a) this.b = this.adjust(this.a, this.world(sx, sy), e.shiftKey);
  }
  up() {
    if (this.a && this.b) this.place(this.make(this.a, this.b), this.b);
    this.a = this.b = null;
  }
  cancel() {
    this.a = this.b = null;
  }
  protected adjust(_a: Vec, b: Vec, _shift: boolean): Vec {
    return b;
  }
  protected abstract make(a: Vec, b: Vec): StrokeResult;
}

class LineTool extends DragTool {
  protected adjust(a: Vec, b: Vec, shift: boolean): Vec {
    if (!shift) return b;
    // Hold shift to lock to 15° steps.
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const step = Math.PI / 12;
    const ang = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / step) * step;
    return [a[0] + len * Math.cos(ang), a[1] + len * Math.sin(ang)];
  }
  protected make(a: Vec, b: Vec) {
    return makeLine(a, b, this.ctx.settings.thickness);
  }
  overlay(): Overlay[] {
    return this.a && this.b ? [{ type: 'path', points: [this.a, this.b], width: this.ctx.settings.thickness, closed: false }] : [];
  }
}

class RectTool extends DragTool {
  protected adjust(a: Vec, b: Vec, shift: boolean): Vec {
    if (!shift) return b;
    const s = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    return [a[0] + Math.sign(b[0] - a[0] || 1) * s, a[1] + Math.sign(b[1] - a[1] || 1) * s];
  }
  protected make(a: Vec, b: Vec) {
    return makeRect(a, b);
  }
  overlay(): Overlay[] {
    return this.a && this.b ? [{ type: 'rect', a: this.a, b: this.b }] : [];
  }
}

class CircleTool extends DragTool {
  protected make(a: Vec, b: Vec) {
    return makeCircle(a, b);
  }
  overlay(): Overlay[] {
    return this.a && this.b ? [{ type: 'circle', c: this.a, r: Math.hypot(this.b[0] - this.a[0], this.b[1] - this.a[1]) }] : [];
  }
}

/** Click to place corners; click the first corner, double-click or press Enter to finish. */
class PolygonTool extends BaseTool {
  private pts: Vec[] = [];
  private cursorAt: Vec | null = null;

  down() {}
  move(sx: number, sy: number) {
    this.cursorAt = this.world(sx, sy);
  }
  hover(sx: number, sy: number) {
    this.cursorAt = this.world(sx, sy);
  }
  up(sx: number, sy: number) {
    const p = this.world(sx, sy);
    const px = 1 / this.ctx.camera.zoom;
    const first = this.pts[0];
    const last = this.pts[this.pts.length - 1];
    if (this.pts.length >= 3 && first && Math.hypot(p[0] - first[0], p[1] - first[1]) < 14 * px) return this.confirm();
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 6 * px) {
      if (this.pts.length >= 3) this.confirm();
      return;
    }
    this.pts.push(p);
  }
  confirm() {
    if (this.pts.length === 0) return;
    const pts = this.pts;
    this.cancel();
    this.place(makePolygon(pts, this.ctx.settings.thickness), pts[pts.length - 1]!);
  }
  cancel() {
    this.pts = [];
    this.cursorAt = null;
  }
  overlay(): Overlay[] {
    if (this.pts.length === 0) return [];
    const path = this.cursorAt ? [...this.pts, this.cursorAt] : this.pts;
    return [
      { type: 'path', points: path, width: 0.04, closed: false },
      { type: 'dots', points: this.pts },
    ];
  }
}

class EraserTool extends BaseTool {
  cursor = 'cell';
  private at: Vec | null = null;
  private erasing = false;
  private base: SceneDoc | null = null;

  private get radius() {
    return 12 / this.ctx.camera.zoom;
  }
  private eraseAt(p: Vec) {
    const { store, sim } = this.ctx;
    const hit = hitTest(store.doc, p, this.radius, (b) => sim.renderPose(b.id) ?? b.pose);
    if (hit) store.preview(removeBodies(store.doc, new Set([hit.id])));
  }
  down(sx: number, sy: number) {
    this.erasing = true;
    this.base = this.ctx.store.doc;
    this.at = this.world(sx, sy, false);
    this.eraseAt(this.at);
  }
  move(sx: number, sy: number) {
    this.at = this.world(sx, sy, false);
    if (this.erasing) this.eraseAt(this.at);
  }
  hover(sx: number, sy: number) {
    this.at = this.world(sx, sy, false);
  }
  up() {
    if (!this.erasing) return;
    this.erasing = false;
    const { store } = this.ctx;
    if (store.doc !== this.base) store.commit(store.doc);
    this.base = null;
  }
  cancel() {
    if (this.erasing) this.ctx.store.cancelPreview();
    this.erasing = false;
    this.base = null;
  }
  overlay(): Overlay[] {
    return this.at ? [{ type: 'eraser', at: this.at, r: this.radius }] : [];
  }
}

type Drag =
  | { type: 'move'; start: Vec; base: SceneDoc; moved: boolean }
  | { type: 'rotate'; pivot: Vec; startAngle: number; base: SceneDoc }
  | { type: 'scale'; pivot: Vec; startDist: number; base: SceneDoc }
  | { type: 'marquee'; a: Vec; b: Vec; add: boolean };

/** Where the resize and rotate handles of a selection box sit, in world space. */
export function selectionHandles(box: Box, zoom: number): { corners: Vec[]; rotate: Vec } {
  return {
    corners: [[box.minX, box.minY], [box.maxX, box.minY], [box.maxX, box.maxY], [box.minX, box.maxY]],
    rotate: [(box.minX + box.maxX) / 2, box.maxY + ROTATE_OFFSET_PX / zoom],
  };
}

class SelectTool extends BaseTool {
  cursor = 'default';
  private drag: Drag | null = null;
  private warned = false;

  down(sx: number, sy: number, e: PointerEvent) {
    const { store, sim, camera } = this.ctx;
    if (sim.live) {
      if (!this.warned) this.ctx.toast('Press Reset to move or change things.');
      this.warned = true;
      return;
    }
    this.warned = false;
    const p = this.world(sx, sy, false);
    const px = 1 / camera.zoom;
    const box = selectionBounds(store.doc, store.selection);
    if (box) {
      const h = selectionHandles(box, camera.zoom);
      const pivot: Vec = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2];
      const near = (q: Vec) => Math.hypot(p[0] - q[0], p[1] - q[1]) < (HANDLE_PX + 4) * px;
      if (near(h.rotate)) {
        this.drag = { type: 'rotate', pivot, startAngle: Math.atan2(p[1] - pivot[1], p[0] - pivot[0]), base: store.doc };
        return;
      }
      if (h.corners.some(near)) {
        this.drag = { type: 'scale', pivot, startDist: Math.max(1e-3, Math.hypot(p[0] - pivot[0], p[1] - pivot[1])), base: store.doc };
        return;
      }
    }
    const hit = hitTest(store.doc, p, 6 * px);
    if (hit) {
      if (e.shiftKey) {
        const next = new Set(store.selection);
        if (next.has(hit.id)) next.delete(hit.id);
        else next.add(hit.id);
        store.select(next);
      } else if (!store.selection.has(hit.id)) {
        store.select([hit.id]);
      }
      if (store.selection.has(hit.id)) this.drag = { type: 'move', start: this.world(sx, sy), base: store.doc, moved: false };
      return;
    }
    if (!e.shiftKey) store.select([]);
    this.drag = { type: 'marquee', a: p, b: p, add: e.shiftKey };
  }

  move(sx: number, sy: number, e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    const { store } = this.ctx;
    const ids = store.selection;
    if (d.type === 'move') {
      const p = this.world(sx, sy);
      const dx = p[0] - d.start[0];
      const dy = p[1] - d.start[1];
      if (!d.moved && Math.hypot(dx, dy) * this.ctx.camera.zoom < 3) return;
      d.moved = true;
      store.preview(updateBodies(d.base, ids, (b) => moveBody(b, dx, dy)));
    } else if (d.type === 'rotate') {
      const p = this.world(sx, sy, false);
      let turn = Math.atan2(p[1] - d.pivot[1], p[0] - d.pivot[0]) - d.startAngle;
      if (e.shiftKey || this.ctx.settings.snap) turn = Math.round(turn / (Math.PI / 12)) * (Math.PI / 12);
      store.preview(updateBodies(d.base, ids, (b) => rotateBody(b, d.pivot, turn)));
    } else if (d.type === 'scale') {
      const p = this.world(sx, sy, false);
      const k = Math.min(20, Math.max(0.05, Math.hypot(p[0] - d.pivot[0], p[1] - d.pivot[1]) / d.startDist));
      store.preview(updateBodies(d.base, ids, (b) => scaleBody(b, d.pivot, k)));
    } else {
      d.b = this.world(sx, sy, false);
    }
  }

  up() {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    const { store } = this.ctx;
    if (d.type === 'marquee') {
      const minX = Math.min(d.a[0], d.b[0]);
      const maxX = Math.max(d.a[0], d.b[0]);
      const minY = Math.min(d.a[1], d.b[1]);
      const maxY = Math.max(d.a[1], d.b[1]);
      const inside = store.doc.bodies
        .filter((b) => {
          if (b.locked) return false;
          const bb = bodyBounds(b, b.pose);
          return bb.minX >= minX && bb.maxX <= maxX && bb.minY >= minY && bb.maxY <= maxY;
        })
        .map((b) => b.id);
      store.select(d.add ? [...store.selection, ...inside] : inside);
      return;
    }
    if (store.doc !== d.base) store.commit(store.doc);
  }

  cancel() {
    if (this.drag && this.drag.type !== 'marquee') this.ctx.store.cancelPreview();
    this.drag = null;
  }

  overlay(): Overlay[] {
    return this.drag?.type === 'marquee' ? [{ type: 'marquee', a: this.drag.a, b: this.drag.b }] : [];
  }
}

export function createTools(ctx: ToolContext): Record<ToolId, Tool> {
  return {
    crayon: new CrayonTool(ctx),
    line: new LineTool(ctx),
    rect: new RectTool(ctx),
    circle: new CircleTool(ctx),
    polygon: new PolygonTool(ctx),
    select: new SelectTool(ctx),
    eraser: new EraserTool(ctx),
  };
}
