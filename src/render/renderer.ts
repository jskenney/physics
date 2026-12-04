import type { Camera } from '../input/camera';
import { getMaterial } from '../materials/registry';
import type { BodyDef, Pose, SceneDoc, ShapeDef } from '../scene/schema';

const PAPER = '#f6f1e4';
const GRID = 'rgba(92, 122, 150, 0.14)';
const GRID_MAJOR = 'rgba(92, 122, 150, 0.28)';

/**
 * Draws a scene to a canvas. Plain outlined shapes for now; the textured
 * crayon look arrives with the drawing engine.
 */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;

  constructor(
    private canvas: HTMLCanvasElement,
    private camera: Camera,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.camera.resize(w, h);
  }

  draw(doc: SceneDoc, poseOf: (id: string) => Pose | undefined): void {
    const { ctx, camera: cam } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, cam.width, cam.height);
    this.drawGrid();

    // World transform: metres, y up.
    ctx.translate(cam.width / 2, cam.height / 2);
    ctx.scale(cam.zoom, -cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (const body of doc.bodies) {
      const pose = poseOf(body.id) ?? body.pose;
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      this.drawBody(body);
      ctx.restore();
    }
  }

  private drawGrid(): void {
    const { ctx, camera: cam } = this;
    const step = cam.zoom >= 25 ? 1 : 5;
    const [x0, y1] = cam.screenToWorld(0, 0);
    const [x1, y0] = cam.screenToWorld(cam.width, cam.height);
    ctx.lineWidth = 1;
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
      const sx = Math.round(cam.worldToScreen(x, 0)[0]) + 0.5;
      ctx.strokeStyle = x % 5 === 0 ? GRID_MAJOR : GRID;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, cam.height);
      ctx.stroke();
    }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
      const sy = Math.round(cam.worldToScreen(0, y)[1]) + 0.5;
      ctx.strokeStyle = y % 5 === 0 ? GRID_MAJOR : GRID;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(cam.width, sy);
      ctx.stroke();
    }
  }

  private drawBody(body: BodyDef): void {
    const { ctx } = this;
    const mat = getMaterial(body.material);
    const px = 1 / this.camera.zoom;
    ctx.fillStyle = body.color ?? mat.fill;
    ctx.strokeStyle = mat.ink;
    ctx.lineWidth = 2 * px;
    if (body.kind === 'decor') ctx.globalAlpha = 0.5;
    for (const s of body.shapes) this.drawShape(s, mat.ink, body.color ?? mat.fill, px);
    ctx.globalAlpha = 1;
  }

  private drawShape(s: ShapeDef, ink: string, fill: string, px: number): void {
    const { ctx } = this;
    switch (s.type) {
      case 'circle': {
        const cx = s.c?.[0] ?? 0;
        const cy = s.c?.[1] ?? 0;
        ctx.beginPath();
        ctx.arc(cx, cy, s.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // A spoke so rotation is visible.
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + s.r * 0.8, cy);
        ctx.stroke();
        return;
      }
      case 'box': {
        ctx.save();
        ctx.translate(s.c?.[0] ?? 0, s.c?.[1] ?? 0);
        ctx.rotate(s.angle ?? 0);
        ctx.beginPath();
        ctx.rect(-s.hw, -s.hh, s.hw * 2, s.hh * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        return;
      }
      case 'polygon': {
        ctx.beginPath();
        s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        return;
      }
      case 'polyline': {
        const path = () => {
          ctx.beginPath();
          s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        };
        // Outline then fill, both exactly as thick as the collision shape.
        ctx.save();
        ctx.strokeStyle = ink;
        ctx.lineWidth = s.thickness;
        path();
        ctx.stroke();
        ctx.strokeStyle = fill;
        ctx.lineWidth = Math.max(s.thickness - 4 * px, s.thickness * 0.4);
        path();
        ctx.stroke();
        ctx.restore();
        return;
      }
    }
  }
}
