import type { Vec } from '../scene/schema';

export const MIN_ZOOM = 8;
export const MAX_ZOOM = 400;

/**
 * Maps between screen pixels (y down) and world metres (y up).
 * Every pointer position goes through here, so drawing stays accurate at
 * any zoom, pan or window size.
 */
export class Camera {
  /** World point at the centre of the view. */
  x = 0;
  y = 0;
  /** Pixels per metre. */
  zoom = 50;
  width = 1;
  height = 1;

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  screenToWorld(sx: number, sy: number): Vec {
    return [this.x + (sx - this.width / 2) / this.zoom, this.y - (sy - this.height / 2) / this.zoom];
  }

  worldToScreen(wx: number, wy: number): Vec {
    return [(wx - this.x) * this.zoom + this.width / 2, (this.y - wy) * this.zoom + this.height / 2];
  }

  panBy(dxPx: number, dyPx: number): void {
    this.x -= dxPx / this.zoom;
    this.y += dyPx / this.zoom;
  }

  /** Zoom by a factor, keeping the world point under (sx, sy) fixed. */
  zoomAt(sx: number, sy: number, factor: number): void {
    const before = this.screenToWorld(sx, sy);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * factor));
    const after = this.screenToWorld(sx, sy);
    this.x += before[0] - after[0];
    this.y += before[1] - after[1];
  }
}
