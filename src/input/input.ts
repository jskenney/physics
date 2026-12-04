import type { Camera } from './camera';

/** A tool receives primary-pointer gestures in screen pixels. */
export interface PointerTool {
  down(sx: number, sy: number, e: PointerEvent): void;
  move(sx: number, sy: number, e: PointerEvent): void;
  up(sx: number, sy: number, e: PointerEvent): void;
  /** The gesture was taken over by a camera move; discard it. */
  cancel(): void;
}

/**
 * Turns raw pointer, wheel and touch input into camera moves and tool gestures.
 * Mouse: left = tool, middle / right / space-drag = pan, wheel = zoom.
 * With no tool active, a left drag pans too.
 * Touch: one finger = tool, two fingers = pan and pinch-zoom.
 */
export class InputManager {
  tool: PointerTool | null = null;
  /** Pointer moved with no button held (mouse only). */
  onHover: (sx: number, sy: number) => void = () => {};
  onChange: () => void = () => {};

  private pointers = new Map<number, { x: number; y: number }>();
  private mode: 'idle' | 'tool' | 'pan' | 'pinch' = 'idle';
  private spaceHeld = false;
  /** True if the current space-bar hold was used to pan (so it is not a play/pause tap). */
  spacePanned = false;
  private pinchDist = 0;
  private pinchMid = { x: 0, y: 0 };

  constructor(
    private el: HTMLElement,
    private camera: Camera,
  ) {
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !e.repeat) {
        this.spaceHeld = true;
        this.spacePanned = false;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.spaceHeld = false;
    });
  }

  private local(e: { clientX: number; clientY: number }) {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown = (e: PointerEvent) => {
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    this.el.setPointerCapture(e.pointerId);

    if (e.pointerType === 'touch' && this.pointers.size === 2) {
      if (this.mode === 'tool') this.tool?.cancel();
      this.mode = 'pinch';
      this.startPinch();
      return;
    }
    if (this.mode !== 'idle') return;

    const wantsPan = e.button === 1 || e.button === 2 || this.spaceHeld || !this.tool;
    if (wantsPan) {
      this.mode = 'pan';
      if (this.spaceHeld) this.spacePanned = true;
    } else if (e.button === 0) {
      this.mode = 'tool';
      this.tool!.down(p.x, p.y, e);
      this.onChange();
    }
  };

  private onMove = (e: PointerEvent) => {
    const last = this.pointers.get(e.pointerId);
    if (!last) {
      if (e.pointerType !== 'touch') {
        const h = this.local(e);
        this.onHover(h.x, h.y);
      }
      return;
    }
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);

    if (this.mode === 'pan') {
      this.camera.panBy(p.x - last.x, p.y - last.y);
      this.onChange();
    } else if (this.mode === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      this.camera.panBy(mid.x - this.pinchMid.x, mid.y - this.pinchMid.y);
      if (this.pinchDist > 0 && dist > 0) this.camera.zoomAt(mid.x, mid.y, dist / this.pinchDist);
      this.pinchMid = mid;
      this.pinchDist = dist;
      this.onChange();
    } else if (this.mode === 'tool') {
      this.tool?.move(p.x, p.y, e);
    }
  };

  private onUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (this.mode === 'tool') {
      if (e.type === 'pointercancel') this.tool?.cancel();
      else this.tool?.up(p.x, p.y, e);
      this.mode = 'idle';
    } else if (this.mode === 'pinch') {
      // Stay out of tool mode until every finger has lifted.
      if (this.pointers.size === 0) this.mode = 'idle';
    } else if (this.pointers.size === 0) {
      this.mode = 'idle';
    }
  };

  private startPinch() {
    const [a, b] = [...this.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    this.pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.local(e);
    // Browsers report a trackpad pinch as a wheel event with ctrlKey set.
    const scale = e.deltaMode === 1 ? 30 : 1;
    this.camera.zoomAt(p.x, p.y, Math.exp(-e.deltaY * scale * (e.ctrlKey ? 0.01 : 0.0015)));
    this.onChange();
  };
}
