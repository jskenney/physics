import { isSolidPiece } from '../geometry/decompose';
import { centroid } from '../geometry/poly';
import type { BodyDef, ShapeDef, Vec } from '../scene/schema';

const rot = ([x, y]: Vec, a: number): Vec => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** Cut one shape into a few smaller ones that together cover the same area. */
function crack(s: ShapeDef): ShapeDef[] {
  switch (s.type) {
    case 'box': {
      // Quarters, or halves of a thin box so no piece is a sliver.
      const cx = s.c?.[0] ?? 0;
      const cy = s.c?.[1] ?? 0;
      const a = s.angle ?? 0;
      const xs = s.hw > 0.08 ? [-0.5, 0.5] : [0];
      const ys = s.hh > 0.08 ? [-0.5, 0.5] : [0];
      const out: ShapeDef[] = [];
      for (const fx of xs)
        for (const fy of ys) {
          const [ox, oy] = rot([fx * s.hw, fy * s.hh], a);
          out.push({ type: 'box', hw: xs.length > 1 ? s.hw / 2 : s.hw, hh: ys.length > 1 ? s.hh / 2 : s.hh, c: [cx + ox, cy + oy], ...(a ? { angle: a } : {}) });
        }
      return out;
    }
    case 'circle': {
      const cx = s.c?.[0] ?? 0;
      const cy = s.c?.[1] ?? 0;
      const wedges = 4;
      const steps = 4;
      const out: ShapeDef[] = [];
      for (let w = 0; w < wedges; w++) {
        const pts: Vec[] = [[cx, cy]];
        for (let i = 0; i <= steps; i++) {
          const t = ((w + i / steps) / wedges) * Math.PI * 2;
          pts.push([cx + Math.cos(t) * s.r, cy + Math.sin(t) * s.r]);
        }
        if (isSolidPiece(pts)) out.push({ type: 'polygon', points: pts });
      }
      return out;
    }
    case 'polygon': {
      const c = centroid(s.points);
      const out: ShapeDef[] = [];
      for (let i = 0; i < s.points.length; i++) {
        const pts: Vec[] = [c, s.points[i]!, s.points[(i + 1) % s.points.length]!];
        if (isSolidPiece(pts)) out.push({ type: 'polygon', points: pts });
      }
      return out.length > 1 ? out : [s];
    }
    case 'polyline': {
      const pts = s.points;
      if (pts.length === 2) {
        const mid: Vec = [(pts[0]![0] + pts[1]![0]) / 2, (pts[0]![1] + pts[1]![1]) / 2];
        return [{ ...s, points: [pts[0]!, mid] }, { ...s, points: [mid, pts[1]!] }];
      }
      // Three runs of the line at most, each sharing its end point with the next.
      const cuts = Math.min(3, pts.length - 1);
      const out: ShapeDef[] = [];
      for (let k = 0; k < cuts; k++) {
        const from = Math.round((k * (pts.length - 1)) / cuts);
        const to = Math.round(((k + 1) * (pts.length - 1)) / cuts);
        if (to > from) out.push({ ...s, points: pts.slice(from, to + 1) });
      }
      return out;
    }
  }
}

/**
 * The pieces a body breaks into. A body made of several shapes comes apart
 * into those shapes; a body made of one shape is cut into a few. The pieces
 * keep the body's own frame, so they start exactly where the body was.
 */
export function shatter(def: BodyDef): BodyDef[] {
  const shapes = def.shapes.length > 1 ? def.shapes.slice(0, 12) : crack(def.shapes[0]!);
  // More than a dozen shapes: the rest travel with the last piece rather than being lost.
  const rest = def.shapes.length > 12 ? def.shapes.slice(12) : [];
  return shapes.map((shape, k) => ({
    id: `${def.id}~${k}`,
    kind: 'dynamic' as const,
    material: def.material,
    ...(def.color ? { color: def.color } : {}),
    shapes: k === shapes.length - 1 ? [shape, ...rest] : [shape],
    pose: def.pose,
    // Pieces do not break again.
    props: { ...def.props, strength: 0 },
  }));
}
