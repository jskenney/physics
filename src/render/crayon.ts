import { hash, seeded } from '../core/rng';
import { getMaterial } from '../materials/registry';
import { bodyBounds, type Box } from '../scene/edit';
import type { BodyDef, Vec } from '../scene/schema';

export interface Sprite {
  canvas: HTMLCanvasElement;
  scale: number;
  box: Box;
}

const PAD = 0.1;
const MAX_SPRITE_PX = 1600;

export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

let grain: HTMLCanvasElement | null = null;
/** Speckles that let the paper show through, like wax skipping over paper tooth. */
function grainTile(): HTMLCanvasElement {
  if (grain) return grain;
  grain = document.createElement('canvas');
  grain.width = grain.height = 160;
  const g = grain.getContext('2d')!;
  const img = g.createImageData(160, 160);
  const rnd = seeded(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const r = rnd();
    img.data[i + 3] = r > 0.82 ? 200 * (r - 0.82) * 5.5 : r > 0.55 ? 28 : 0;
  }
  g.putImageData(img, 0, 0);
  return grain;
}

function ringPath(pts: Vec[], closed: boolean): Path2D {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  if (closed) p.closePath();
  return p;
}

interface Parts {
  solids: Path2D[];
  lines: { path: Path2D; width: number; ends: Vec[] }[];
}

function partsOf(body: BodyDef): Parts {
  const parts: Parts = { solids: [], lines: [] };
  if (body.stroke) {
    const pts = body.stroke.points;
    if (body.stroke.closed) parts.solids.push(ringPath(pts, true));
    else parts.lines.push({ path: ringPath(pts, false), width: body.stroke.width, ends: [pts[0]!, pts[pts.length - 1]!] });
    return parts;
  }
  for (const s of body.shapes) {
    if (s.type === 'circle') {
      const p = new Path2D();
      p.arc(s.c?.[0] ?? 0, s.c?.[1] ?? 0, s.r, 0, Math.PI * 2);
      parts.solids.push(p);
    } else if (s.type === 'box') {
      const c = Math.cos(s.angle ?? 0);
      const sn = Math.sin(s.angle ?? 0);
      const cx = s.c?.[0] ?? 0;
      const cy = s.c?.[1] ?? 0;
      const corners = ([[-s.hw, -s.hh], [s.hw, -s.hh], [s.hw, s.hh], [-s.hw, s.hh]] as Vec[]).map(([x, y]) => [cx + x * c - y * sn, cy + x * sn + y * c] as Vec);
      parts.solids.push(ringPath(corners, true));
    } else if (s.type === 'polygon') {
      parts.solids.push(ringPath(s.points, true));
    } else {
      parts.lines.push({ path: ringPath(s.points, false), width: s.thickness, ends: [s.points[0]!, s.points[s.points.length - 1]!] });
    }
  }
  return parts;
}

function hatch(g: CanvasRenderingContext2D, box: Box, angle: number, spacing: number, color: string, alpha: number, rnd: () => number) {
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const reach = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2 + spacing;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  g.strokeStyle = color;
  g.lineCap = 'round';
  for (let o = -reach; o <= reach; o += spacing) {
    const j = () => (rnd() - 0.5) * spacing * 0.7;
    const ox = cx - dy * o;
    const oy = cy + dx * o;
    g.globalAlpha = alpha * (0.6 + rnd() * 0.4);
    g.lineWidth = spacing * (0.65 + rnd() * 0.35);
    g.beginPath();
    g.moveTo(ox - dx * reach + j(), oy - dy * reach + j());
    g.lineTo(ox + dx * reach + j(), oy + dy * reach + j());
    g.stroke();
  }
  g.globalAlpha = 1;
}

function pin(g: CanvasRenderingContext2D, at: Vec, r: number) {
  g.fillStyle = '#fbf6ea';
  g.beginPath();
  g.arc(at[0], at[1], r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#3b352f';
  g.beginPath();
  g.arc(at[0], at[1], r * 0.5, 0, Math.PI * 2);
  g.fill();
}

/**
 * Paint one body, crayon-style, into its own small canvas.
 * Moving objects get a soft one-way scribble fill; fixed ones are darker,
 * cross-hatched and pinned; decorations are a faint outline only.
 * Everything is painted inside the collision outline, so what you see is what collides.
 */
export function paintSprite(body: BodyDef, wantScale: number): Sprite {
  const raw = bodyBounds(body);
  const box: Box = { minX: raw.minX - PAD, minY: raw.minY - PAD, maxX: raw.maxX + PAD, maxY: raw.maxY + PAD };
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const scale = Math.min(wantScale, MAX_SPRITE_PX / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.ceil(w * scale));
  canvas.height = Math.max(2, Math.ceil(h * scale));
  const g = canvas.getContext('2d')!;
  g.setTransform(scale, 0, 0, -scale, -box.minX * scale, box.maxY * scale);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  const mat = getMaterial(body.material);
  const fixed = body.kind === 'fixed';
  const decor = body.kind === 'decor';
  const baseFill = body.color ?? mat.fill;
  const ink = body.color ? mix(body.color, '#2a2420', 0.55) : mat.ink;
  const fill = fixed ? mix(baseFill, ink, 0.22) : baseFill;
  const rnd = seeded(hash(body.id));
  const px = 1 / scale;
  const parts = partsOf(body);
  const size = Math.max(0.2, Math.min(raw.maxX - raw.minX, raw.maxY - raw.minY));
  const spacing = Math.min(0.13, Math.max(0.045, size / 9, 3 * px));
  const angle = 0.6 + rnd() * 0.5;

  for (const solid of parts.solids) {
    g.save();
    g.clip(solid);
    if (decor) {
      g.strokeStyle = ink;
      g.globalAlpha = 0.55;
      g.lineWidth = Math.max(0.05, 3 * px);
      g.stroke(solid);
    } else {
      g.fillStyle = fill;
      g.globalAlpha = 0.6;
      g.fill(solid);
      hatch(g, raw, angle, spacing, fill, 0.6, rnd);
      if (fixed) hatch(g, raw, angle + Math.PI / 2, spacing * 1.5, ink, 0.3, rnd);
      // The outline is drawn twice, slightly offset, for a hand-drawn double line.
      const edge = Math.max(0.035, 2 * px) * (fixed ? 1.5 : 1);
      g.strokeStyle = ink;
      g.lineWidth = edge * 2;
      g.globalAlpha = 0.85;
      g.stroke(solid);
      g.globalAlpha = 0.35;
      g.translate((rnd() - 0.5) * edge, (rnd() - 0.5) * edge);
      g.lineWidth = edge * 3;
      g.stroke(solid);
    }
    g.restore();
  }

  for (const line of parts.lines) {
    g.save();
    if (decor) {
      g.strokeStyle = ink;
      g.globalAlpha = 0.4;
      g.lineWidth = line.width * 0.6;
      g.stroke(line.path);
    } else {
      g.strokeStyle = ink;
      g.lineWidth = line.width;
      g.globalAlpha = 0.9;
      g.stroke(line.path);
      g.strokeStyle = fill;
      g.globalAlpha = 0.95;
      g.lineWidth = Math.max(line.width * (fixed ? 0.5 : 0.68), line.width - 6 * px);
      g.stroke(line.path);
    }
    g.restore();
  }

  // Wax texture: knock out speckles so the paper shows through.
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  g.globalAlpha = decor ? 0.5 : 0.75;
  g.fillStyle = g.createPattern(grainTile(), 'repeat')!;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.restore();

  if (fixed && !body.locked) {
    const r = Math.max(0.045, 3.5 * px);
    if (parts.lines.length) for (const line of parts.lines) for (const end of line.ends) pin(g, end, Math.min(Math.max(r, line.width * 0.45), line.width * 0.75));
    else pin(g, [0, 0], r);
  }
  return { canvas, scale, box };
}
