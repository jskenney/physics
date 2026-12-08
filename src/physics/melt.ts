import { bodyBounds } from '../scene/edit';
import type { BodyDef, ShapeDef, Vec } from '../scene/schema';

/** How fast the surface of ice melts back (metres a second), and how many times faster under water. */
export const MELT_RATE = 0.006;
export const MELT_IN_WATER = 3;
/** Thinner than this, a piece of ice is gone. */
const GONE = 0.03;

/**
 * Whether a body is ice that melts. A puzzle's own scenery is kept frozen, and so is ice that has
 * been given a special behaviour, or told to stay cold.
 */
export const melts = (def: BodyDef): boolean => def.material === 'ice' && !def.locked && !def.props?.role && !def.props?.cold && def.kind !== 'decor';

/**
 * A piece of ice after its surface has melted back by `d` all round: thinner and smaller, about
 * the same middle. Null when nothing is left. Only the shape changes; the caller keeps the rest.
 */
export function meltedShape(def: BodyDef, d: number): Pick<BodyDef, 'shapes' | 'stroke'> | null {
  if (d <= 0) return { shapes: def.shapes, ...(def.stroke ? { stroke: def.stroke } : {}) };
  const bb = bodyBounds(def);
  const centre: Vec = [(bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2];
  // Outlines shrink towards the middle by the share that takes `d` off the narrower way across.
  const across = Math.min(bb.maxX - bb.minX, bb.maxY - bb.minY);
  const k = 1 - (2 * d) / Math.max(across, 1e-6);
  const towards = (p: Vec): Vec => [centre[0] + (p[0] - centre[0]) * k, centre[1] + (p[1] - centre[1]) * k];
  const shapes: ShapeDef[] = [];
  for (const s of def.shapes) {
    if (s.type === 'circle') {
      if (s.r - d < GONE) return null;
      shapes.push({ ...s, r: s.r - d });
    } else if (s.type === 'box') {
      if (s.hw - d < GONE / 2 || s.hh - d < GONE / 2) return null;
      shapes.push({ ...s, hw: s.hw - d, hh: s.hh - d });
    } else if (s.type === 'polyline') {
      // A drawn line keeps its length and loses its thickness.
      if (s.thickness - 2 * d < GONE) return null;
      shapes.push({ ...s, thickness: s.thickness - 2 * d });
    } else {
      if (k * across < GONE) return null;
      shapes.push({ ...s, points: s.points.map(towards) });
    }
  }
  const stroke = def.stroke;
  if (!stroke) return { shapes };
  return { shapes, stroke: stroke.closed ? { ...stroke, points: stroke.points.map(towards) } : { ...stroke, width: Math.max(GONE, stroke.width - 2 * d) } };
}
