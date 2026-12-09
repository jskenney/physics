import { addStar, addZone, writeSetup } from '../levels/custom';
import { GRID, HARD_KICK, OBJECT_TOOLS, roleInfo, roleProps, type ObjectId, type Settings, type ToolId } from '../core/settings';
import { makeObject } from '../scene/objects';
import type { Store } from '../core/store';
import { makeCircle, makeLine, makePolygon, makeRect, processStroke, type StrokeResult } from '../drawing/stroke';
import type { Camera } from '../input/camera';
import type { PointerTool } from '../input/input';
import {
  addBody,
  addJoint,
  bodyBounds,
  bodyContains,
  connected,
  hitJoint,
  hitTest,
  MAX_BODIES,
  moveBody,
  nextId,
  nextJointId,
  removeBodies,
  removeJoints,
  rotateBody,
  scaleBody,
  selectionBounds,
  transformBodies,
  type Box,
} from '../scene/edit';
import type { BodyDef, JointDef, JointType, SceneDoc, Vec } from '../scene/schema';
import type { Simulation } from '../sim/simulation';

/** Things a tool wants drawn on top of the scene while it is in use. */
export type Overlay =
  | { type: 'path'; points: Vec[]; width: number; closed: boolean }
  | { type: 'circle'; c: Vec; r: number }
  | { type: 'rect'; a: Vec; b: Vec }
  | { type: 'dots'; points: Vec[] }
  | { type: 'marquee'; a: Vec; b: Vec }
  | { type: 'eraser'; at: Vec; r: number }
  /** A ready-made object, shown faintly where it is about to go. */
  | { type: 'ghost'; body: BodyDef };

export interface ToolContext {
  camera: Camera;
  store: Store;
  sim: Simulation;
  settings: Settings;
  toast(message: string): void;
  /** A drawing was too small or tangled to use; show it vanishing at this point. */
  poof(at: Vec): void;
  /** Sound and other feedback for a successful placement. */
  placed(what?: 'drawing' | 'part'): void;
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
    const kept = store.commit(
      addBody(store.doc, {
        id: nextId(store.doc),
        kind: settings.kind,
        material: settings.material,
        ...(settings.color ? { color: settings.color } : {}),
        shapes: result.shapes,
        pose: result.pose,
        ...(result.stroke ? { stroke: result.stroke } : {}),
        ...(settings.role ? { props: roleProps(settings.role, settings) } : {}),
      }),
    );
    if (kept) this.ctx.placed();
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
  private last: Vec | null = null;

  private get radius() {
    return 12 / this.ctx.camera.zoom;
  }
  private eraseAt(p: Vec) {
    const { store, sim } = this.ctx;
    // Holding still takes one thing, not everything stacked underneath it.
    if (this.last && Math.hypot(p[0] - this.last[0], p[1] - this.last[1]) < this.radius * 0.6) return;
    const before = store.doc;
    // Parts sit on top of drawings, so the eraser takes a part first.
    const part = sim.live ? undefined : hitJoint(store.doc, p, this.radius);
    if (part && !part.locked) {
      store.preview(removeJoints(store.doc, new Set([part.id])));
      this.last = p;
      return;
    }
    const hit = hitTest(store.doc, p, this.radius, (b) => sim.renderPose(b.id) ?? b.pose);
    if (hit) store.preview(removeBodies(store.doc, new Set([hit.id])));
    if (store.doc !== before) this.last = p;
  }
  down(sx: number, sy: number) {
    this.erasing = true;
    this.last = null;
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
    const part = hitJoint(store.doc, p, 9 * px);
    if (part && !part.locked && !e.shiftKey) {
      store.selectJoint(part.id);
      return;
    }
    const hit = hitTest(store.doc, p, 6 * px);
    if (hit) {
      // Things joined together are picked up together, so machines stay in one piece.
      if (e.shiftKey) {
        const group = connected(store.doc, [hit.id]);
        const next = new Set(store.selection);
        for (const id of group) {
          if (store.selection.has(hit.id)) next.delete(id);
          else next.add(id);
        }
        store.select(next);
      } else if (!store.selection.has(hit.id)) {
        store.select(connected(store.doc, [hit.id]));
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
      store.preview(transformBodies(d.base, ids, (b) => moveBody(b, dx, dy), (q) => [q[0] + dx, q[1] + dy]));
    } else if (d.type === 'rotate') {
      const p = this.world(sx, sy, false);
      let turn = Math.atan2(p[1] - d.pivot[1], p[0] - d.pivot[0]) - d.startAngle;
      if (e.shiftKey || this.ctx.settings.snap) turn = Math.round(turn / (Math.PI / 12)) * (Math.PI / 12);
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      store.preview(transformBodies(d.base, ids, (b) => rotateBody(b, d.pivot, turn), (q) => [d.pivot[0] + (q[0] - d.pivot[0]) * c - (q[1] - d.pivot[1]) * s, d.pivot[1] + (q[0] - d.pivot[0]) * s + (q[1] - d.pivot[1]) * c]));
    } else if (d.type === 'scale') {
      const p = this.world(sx, sy, false);
      const k = Math.min(20, Math.max(0.05, Math.hypot(p[0] - d.pivot[0], p[1] - d.pivot[1]) / d.startDist));
      store.preview(transformBodies(d.base, ids, (b) => scaleBody(b, d.pivot, k), (q) => [d.pivot[0] + (q[0] - d.pivot[0]) * k, d.pivot[1] + (q[1] - d.pivot[1]) * k]));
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
      store.select(connected(store.doc, d.add ? [...store.selection, ...inside] : inside));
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

/** Most parts a scene may hold. */
export const MAX_JOINTS = 300;
export const MOTOR_SPEEDS = [2.5, 5, 10] as const;
/** A new gear's rim is pulled to meet a nearby gear's when it is within this share of meeting it. */
const GEAR_SNAP = 0.3;
const MOTOR_TORQUE = 60;

/** Everything solid under a point, topmost first. */
function bodiesAt(doc: SceneDoc, p: Vec, slack: number): BodyDef[] {
  const out: BodyDef[] = [];
  for (let i = doc.bodies.length - 1; i >= 0; i--) {
    const b = doc.bodies[i]!;
    if (b.kind !== 'decor' && bodyContains(b, b.pose, p, slack)) out.push(b);
  }
  return out;
}

abstract class PartTool extends BaseTool {
  cursor = 'copy';
  protected at: Vec | null = null;

  /** Parts are fitted to the construction as built, not to a machine in motion. */
  protected ready(): boolean {
    if (!this.ctx.sim.live) return true;
    this.ctx.toast('Press Reset to attach parts.');
    return false;
  }
  protected slack() {
    return 5 / this.ctx.camera.zoom;
  }
  protected add(doc: SceneDoc, joint: Omit<JointDef, 'id'>): SceneDoc | null {
    if (doc.joints.length >= MAX_JOINTS) {
      this.ctx.toast('This page has all the parts it can hold. Erase one to add more.');
      return null;
    }
    return addJoint(doc, { ...joint, id: nextJointId(doc) });
  }
  hover(sx: number, sy: number) {
    this.at = this.world(sx, sy);
  }
  move(sx: number, sy: number, _e: PointerEvent) {
    this.at = this.world(sx, sy);
  }
  up() {}
  cancel() {}
}

/** Pin, glue and motor: one click joins the two things under the cursor, or one thing to the page. */
class PinTool extends PartTool {
  constructor(ctx: ToolContext, private kind: 'pin' | 'weld' | 'motor') {
    super(ctx);
  }

  down(sx: number, sy: number) {
    if (!this.ready()) return;
    const { store } = this.ctx;
    const p = (this.at = this.world(sx, sy));
    if (this.kind === 'motor') {
      // A motor goes onto a pin that is already there, if there is one.
      const pinned = store.doc.joints.find((j) => j.type === 'revolute' && Math.hypot(j.anchor[0] - p[0], j.anchor[1] - p[1]) <= this.slack() * 2);
      if (pinned && !pinned.locked) {
        const speed = pinned.params?.motor ? -(pinned.params.motorSpeed ?? MOTOR_SPEEDS[1]) : -MOTOR_SPEEDS[1];
        store.commit({ ...store.doc, joints: store.doc.joints.map((j) => (j === pinned ? { ...j, params: { ...j.params, motor: true, motorSpeed: speed, maxTorque: MOTOR_TORQUE } } : j)) });
        store.selectJoint(pinned.id);
        this.ctx.placed('part');
        return;
      }
      if (pinned) {
        const next = this.add(store.doc, { type: 'revolute', a: pinned.a, b: pinned.b, anchor: pinned.anchor, params: { motor: true, motorSpeed: -MOTOR_SPEEDS[1], maxTorque: MOTOR_TORQUE } });
        if (next) this.finish(next);
        return;
      }
    }
    const under = bodiesAt(store.doc, p, this.slack());
    const a = under.find((b) => b.kind === 'dynamic');
    if (!a) {
      this.ctx.poof(p);
      this.ctx.toast(under.length ? 'That is fixed in place already. Put this on something that moves.' : 'Click on a drawing to put this on it.');
      return;
    }
    const b = under.find((x) => x !== a) ?? null;
    const type: JointType = this.kind === 'weld' ? 'weld' : 'revolute';
    const next = this.add(store.doc, { type, a: a.id, b: b?.id ?? null, anchor: p, ...(this.kind === 'motor' ? { params: { motor: true, motorSpeed: -MOTOR_SPEEDS[1], maxTorque: MOTOR_TORQUE } } : {}) });
    if (next) this.finish(next);
  }

  private finish(next: SceneDoc) {
    if (!this.ctx.store.commit(next)) return;
    this.ctx.store.selectJoint(next.joints[next.joints.length - 1]!.id);
    this.ctx.placed('part');
  }

  overlay(): Overlay[] {
    return this.at && bodiesAt(this.ctx.store.doc, this.at, this.slack()).length ? [{ type: 'dots', points: [this.at] }] : [];
  }
}

/** Springs and ropes: drag from one thing to another, or to the empty page. */
class LinkTool extends PartTool {
  private from: Vec | null = null;
  constructor(ctx: ToolContext, private kind: 'spring' | 'rope') {
    super(ctx);
  }

  down(sx: number, sy: number) {
    if (!this.ready()) return;
    this.from = this.at = this.world(sx, sy);
  }
  up() {
    const from = this.from;
    const to = this.at;
    this.from = null;
    if (!from || !to) return;
    const { store } = this.ctx;
    const one = bodiesAt(store.doc, from, this.slack())[0];
    const two = bodiesAt(store.doc, to, this.slack()).find((b) => b !== one);
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.2) {
      this.ctx.poof(to);
      this.ctx.toast(`Drag from one thing to another to stretch a ${this.kind} between them.`);
      return;
    }
    // The moving end is "a"; the other end may be anything, or the empty page.
    const ends = one?.kind === 'dynamic' ? { a: one, pa: from, b: two, pb: to } : two?.kind === 'dynamic' ? { a: two, pa: to, b: one, pb: from } : null;
    if (!ends) {
      this.ctx.poof(to);
      this.ctx.toast(`Hook at least one end of the ${this.kind} onto something that moves.`);
      return;
    }
    const next = this.add(store.doc, { type: this.kind, a: ends.a.id, b: ends.b?.id ?? null, anchor: ends.pa, anchorB: ends.pb });
    if (!next) return;
    if (!store.commit(next)) return;
    store.selectJoint(next.joints[next.joints.length - 1]!.id);
    this.ctx.placed('part');
  }
  cancel() {
    this.from = null;
  }
  overlay(): Overlay[] {
    if (this.from && this.at) return [{ type: 'path', points: [this.from, this.at], width: 0.06, closed: false }, { type: 'dots', points: [this.from, this.at] }];
    return this.at && bodiesAt(this.ctx.store.doc, this.at, this.slack()).length ? [{ type: 'dots', points: [this.at] }] : [];
  }
}

/** A wheel is a circle that pins itself to whatever it is drawn on. A gear is a wheel with teeth, which also pins itself to the empty page. */
class WheelTool extends PartTool {
  private c: Vec | null = null;
  constructor(ctx: ToolContext, private gear = false) {
    super(ctx);
  }

  /** Where the rim is: for a gear, pulled out or in to meet the nearest gear so the two mesh. */
  private rim(): Vec | null {
    const c = this.c;
    const at = this.at;
    if (!c || !at || !this.gear) return at;
    const r = Math.hypot(at[0] - c[0], at[1] - c[1]);
    let best: number | null = null;
    for (const b of this.ctx.store.doc.bodies) {
      const s = b.shapes[0];
      if (b.props?.role !== 'gear' || s?.type !== 'circle') continue;
      const meet = Math.hypot(b.pose.x - c[0], b.pose.y - c[1]) - s.r;
      if (meet > 0.12 && Math.abs(meet - r) < GEAR_SNAP * (r + s.r) && (best === null || Math.abs(meet - r) < Math.abs(best - r))) best = meet;
    }
    if (best === null) return at;
    const k = r > 1e-6 ? best / r : 0;
    return k ? [c[0] + (at[0] - c[0]) * k, c[1] + (at[1] - c[1]) * k] : [c[0] + best, c[1]];
  }

  down(sx: number, sy: number) {
    if (!this.ready()) return;
    this.c = this.at = this.world(sx, sy);
  }
  up() {
    const c = this.c;
    const edge = this.rim();
    this.c = null;
    if (!c || !edge) return;
    const { store, settings } = this.ctx;
    const made = makeCircle(c, edge);
    if (!made.ok) {
      this.ctx.poof(edge);
      return;
    }
    if (store.doc.bodies.length >= MAX_BODIES) {
      this.ctx.toast('This page is full. Erase something to draw more.');
      return;
    }
    // A wheel goes on the moving thing under it if there is one (a crate on a road, say), else on what is fixed there.
    const under = bodiesAt(store.doc, c, this.slack());
    const on = under.find((b) => b.kind === 'dynamic') ?? under[0];
    const id = nextId(store.doc);
    let next = addBody(store.doc, { id, kind: 'dynamic', material: settings.material, ...(settings.color ? { color: settings.color } : {}), shapes: made.shapes, pose: made.pose, ...(this.gear ? { props: { role: 'gear' as const } } : {}) });
    if (on || this.gear) next = this.add(next, { type: 'revolute', a: id, b: on?.id ?? null, anchor: [made.pose.x, made.pose.y] }) ?? next;
    else this.ctx.toast('This wheel is loose. Draw wheels on top of something to attach them.');
    if (!store.commit(next)) return;
    this.ctx.placed('drawing');
    if (on || this.gear) this.ctx.placed('part');
  }
  cancel() {
    this.c = null;
  }
  overlay(): Overlay[] {
    const edge = this.rim();
    return this.c && edge ? [{ type: 'circle', c: this.c, r: Math.hypot(edge[0] - this.c[0], edge[1] - this.c[1]) }, { type: 'dots', points: [this.c] }] : [];
  }
}

/**
 * A pulley: drag from one thing up to where the wheel should be, then click the thing for the other end.
 * The rope runs from the first, over the wheel, to the second.
 */
class PulleyTool extends PartTool {
  private from: Vec | null = null;
  /** The first end and the wheel, once the first drag is done. */
  private leg: { a: BodyDef; at: Vec; wheel: Vec } | null = null;

  down(sx: number, sy: number) {
    if (!this.ready()) return;
    const { store } = this.ctx;
    const p = (this.at = this.world(sx, sy));
    const leg = this.leg;
    if (!leg) {
      this.from = p;
      return;
    }
    this.leg = null;
    // The page may have changed since the first end was hooked on.
    if (!store.doc.bodies.includes(leg.a)) return;
    const b = bodiesAt(store.doc, p, this.slack()).find((x) => x.kind === 'dynamic' && x !== leg.a);
    if (!b) {
      this.ctx.poof(p);
      this.ctx.toast('Click a second thing that moves to hang it from the other end.');
      return;
    }
    const next = this.add(store.doc, { type: 'pulley', a: leg.a.id, b: b.id, anchor: leg.at, anchorB: p, params: { wheel: leg.wheel } });
    if (!next || !store.commit(next)) return;
    store.selectJoint(next.joints[next.joints.length - 1]!.id);
    this.ctx.placed('part');
  }
  up() {
    const from = this.from;
    const to = this.at;
    this.from = null;
    if (!from || !to) return;
    const a = bodiesAt(this.ctx.store.doc, from, this.slack()).find((b) => b.kind === 'dynamic');
    if (!a || Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.4) {
      this.ctx.poof(to);
      this.ctx.toast('Drag from something that moves up to where the pulley wheel should be.');
      return;
    }
    this.leg = { a, at: from, wheel: to };
    this.ctx.toast('Now click the thing to hang from the other end.');
  }
  cancel() {
    this.from = null;
    this.leg = null;
  }
  overlay(): Overlay[] {
    if (this.leg) return [{ type: 'path', points: [this.leg.at, this.leg.wheel, ...(this.at ? [this.at] : [])], width: 0.06, closed: false }, { type: 'circle', c: this.leg.wheel, r: 0.18 }, { type: 'dots', points: [this.leg.at] }];
    if (this.from && this.at) return [{ type: 'path', points: [this.from, this.at], width: 0.06, closed: false }, { type: 'circle', c: this.at, r: 0.18 }, { type: 'dots', points: [this.from] }];
    return this.at && bodiesAt(this.ctx.store.doc, this.at, this.slack()).length ? [{ type: 'dots', points: [this.at] }] : [];
  }
}

/** A slider: drag from a thing along the line it should move on. The track is laid on whatever is under it, or on the page. */
class SliderTool extends PartTool {
  private from: Vec | null = null;

  down(sx: number, sy: number) {
    if (!this.ready()) return;
    this.from = this.at = this.world(sx, sy);
  }
  up() {
    const from = this.from;
    const to = this.at;
    this.from = null;
    if (!from || !to) return;
    const { store } = this.ctx;
    const under = bodiesAt(store.doc, from, this.slack());
    const a = under.find((b) => b.kind === 'dynamic');
    if (!a || Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.3) {
      this.ctx.poof(to);
      this.ctx.toast(a ? 'Drag further: the track runs from where you press to where you let go.' : 'Start the drag on something that moves.');
      return;
    }
    const b = under.find((x) => x !== a) ?? null;
    const next = this.add(store.doc, { type: 'slider', a: a.id, b: b?.id ?? null, anchor: from, anchorB: to });
    if (!next || !store.commit(next)) return;
    store.selectJoint(next.joints[next.joints.length - 1]!.id);
    this.ctx.placed('part');
  }
  cancel() {
    this.from = null;
  }
  overlay(): Overlay[] {
    if (this.from && this.at) return [{ type: 'path', points: [this.from, this.at], width: 0.08, closed: false }, { type: 'dots', points: [this.from, this.at] }];
    return this.at && bodiesAt(this.ctx.store.doc, this.at, this.slack()).length ? [{ type: 'dots', points: [this.at] }] : [];
  }
}

/** Level Creator: mark a star, a place to rest in, or the space the player may build in. */
class LevelTool extends BaseTool {
  private from: Vec | null = null;
  private at: Vec | null = null;
  constructor(ctx: ToolContext, private kind: 'star' | 'zone' | 'area') {
    super(ctx);
  }
  down(sx: number, sy: number) {
    if (this.ctx.sim.live) return this.ctx.toast('Press Reset to change the level.');
    this.from = this.at = this.world(sx, sy);
  }
  move(sx: number, sy: number) {
    this.at = this.world(sx, sy);
  }
  hover(sx: number, sy: number) {
    this.at = this.world(sx, sy);
  }
  up() {
    const a = this.from;
    const b = this.at;
    this.from = null;
    if (!a || !b) return;
    const { store } = this.ctx;
    if (this.kind === 'star') {
      store.commit(addStar(store.doc, b));
      return;
    }
    if (Math.abs(a[0] - b[0]) < 0.5 || Math.abs(a[1] - b[1]) < 0.5) {
      this.ctx.poof(b);
      this.ctx.toast('Drag out a box at least half a square wide and tall.');
      return;
    }
    if (this.kind === 'zone') store.commit(addZone(store.doc, a, b));
    else store.commit(writeSetup(store.doc, { area: { minX: Math.min(a[0], b[0]), minY: Math.min(a[1], b[1]), maxX: Math.max(a[0], b[0]), maxY: Math.max(a[1], b[1]) } }));
  }
  cancel() {
    this.from = null;
  }
  overlay(): Overlay[] {
    if (this.kind === 'star') return this.at ? [{ type: 'circle', c: this.at, r: 0.45 }] : [];
    return this.from && this.at ? [{ type: 'rect', a: this.from, b: this.at }] : [];
  }
}

/** Puts a ready-made object on the page: click for one as it comes, or drag to aim, stretch or size it. */
class ObjectTool extends BaseTool {
  private a: Vec | null = null;
  private b: Vec | null = null;
  private at: Vec | null = null;
  constructor(ctx: ToolContext, private what: ObjectId) {
    super(ctx);
  }
  private make(a: Vec, b: Vec, id = 'ghost'): BodyDef {
    const { settings } = this.ctx;
    const info = roleInfo(this.what);
    const props = {
      ...(info.signal ? { signal: settings.signal } : info.power && settings.power != null ? { signal: settings.power } : {}),
      ...(info.seconds ? { seconds: settings.seconds } : {}),
      ...(info.kick && settings.kick !== HARD_KICK ? { kick: settings.kick } : {}),
    };
    return makeObject(id, this.what, a, b, { kind: settings.kind, props });
  }
  down(sx: number, sy: number) {
    this.a = this.b = this.world(sx, sy);
  }
  move(sx: number, sy: number) {
    if (this.a) this.b = this.world(sx, sy);
  }
  hover(sx: number, sy: number) {
    this.at = this.world(sx, sy);
  }
  up() {
    const { store } = this.ctx;
    const [a, b] = [this.a, this.b];
    this.a = this.b = null;
    if (!a || !b) return;
    if (store.doc.bodies.length >= MAX_BODIES) return this.ctx.toast('This page is full. Erase something to draw more.');
    if (store.commit(addBody(store.doc, this.make(a, b, nextId(store.doc))))) this.ctx.placed();
  }
  cancel() {
    this.a = this.b = this.at = null;
  }
  overlay(): Overlay[] {
    if (this.a && this.b) return [{ type: 'ghost', body: this.make(this.a, this.b) }];
    return this.at ? [{ type: 'ghost', body: this.make(this.at, this.at) }] : [];
  }
}

export function createTools(ctx: ToolContext): Record<ToolId, Tool> {
  return {
    ...(Object.fromEntries(OBJECT_TOOLS.map((o) => [o, new ObjectTool(ctx, o)])) as unknown as Record<ObjectId, Tool>),
    crayon: new CrayonTool(ctx),
    line: new LineTool(ctx),
    rect: new RectTool(ctx),
    circle: new CircleTool(ctx),
    polygon: new PolygonTool(ctx),
    select: new SelectTool(ctx),
    eraser: new EraserTool(ctx),
    wheel: new WheelTool(ctx),
    pin: new PinTool(ctx, 'pin'),
    weld: new PinTool(ctx, 'weld'),
    motor: new PinTool(ctx, 'motor'),
    spring: new LinkTool(ctx, 'spring'),
    rope: new LinkTool(ctx, 'rope'),
    gear: new WheelTool(ctx, true),
    pulley: new PulleyTool(ctx),
    slider: new SliderTool(ctx),
    star: new LevelTool(ctx, 'star'),
    zone: new LevelTool(ctx, 'zone'),
    area: new LevelTool(ctx, 'area'),
  };
}
