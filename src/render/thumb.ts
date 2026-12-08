import type { Build } from '../levels/kit';
import { getMaterial } from '../materials/registry';
import { bodyBounds, unionBounds } from '../scene/edit';

/** A small picture of a machine: every piece in its material's colours, every part as a dot. */
export function drawThumb(canvas: HTMLCanvasElement, build: Build): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const W = canvas.width;
  const H = canvas.height;
  g.clearRect(0, 0, W, H);
  const box = unionBounds(build.bodies.map((b) => bodyBounds(b, b.pose)));
  if (!box) return;
  const pad = 6;
  const w = Math.max(box.maxX - box.minX, 0.5);
  const h = Math.max(box.maxY - box.minY, 0.5);
  const scale = Math.min((W - pad * 2) / w, (H - pad * 2) / h);
  g.save();
  g.translate(W / 2, H / 2);
  g.scale(scale, -scale);
  g.translate(-(box.minX + box.maxX) / 2, -(box.minY + box.maxY) / 2);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (const b of build.bodies) {
    const mat = getMaterial(b.material);
    g.save();
    g.translate(b.pose.x, b.pose.y);
    g.rotate(b.pose.angle);
    g.fillStyle = b.color ?? mat.fill;
    g.strokeStyle = mat.ink;
    g.lineWidth = 1.5 / scale;
    for (const s of b.shapes) {
      g.beginPath();
      if (s.type === 'circle') g.arc(s.c?.[0] ?? 0, s.c?.[1] ?? 0, s.r, 0, Math.PI * 2);
      else if (s.type === 'box') {
        g.save();
        g.translate(s.c?.[0] ?? 0, s.c?.[1] ?? 0);
        g.rotate(s.angle ?? 0);
        g.rect(-s.hw, -s.hh, s.hw * 2, s.hh * 2);
        g.restore();
      } else if (s.type === 'polygon') {
        s.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
      } else {
        s.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.lineWidth = Math.max(s.thickness, 2 / scale);
        g.strokeStyle = b.color ?? mat.fill;
        g.stroke();
        continue;
      }
      g.fill();
      g.stroke();
    }
    g.restore();
  }
  g.fillStyle = '#2f2a25';
  for (const j of build.joints) {
    for (const p of [j.anchor, ...(j.anchorB ? [j.anchorB] : [])]) {
      g.beginPath();
      g.arc(p[0], p[1], 2.2 / scale, 0, Math.PI * 2);
      g.fill();
    }
    if (j.anchorB) {
      g.strokeStyle = '#2f2a25';
      g.lineWidth = 1 / scale;
      g.beginPath();
      g.moveTo(j.anchor[0], j.anchor[1]);
      if (j.params?.wheel) g.lineTo(j.params.wheel[0], j.params.wheel[1]);
      g.lineTo(j.anchorB[0], j.anchorB[1]);
      g.stroke();
    }
  }
  g.restore();
}
