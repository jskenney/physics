import { bodyBounds } from '../scene/edit';
import type { BodyDef, ShapeDef, Vec } from '../scene/schema';

/** How fast the surface of ice melts back (metres a second) in an ordinary room, and how many times faster under water. */
export const MELT_RATE = 0.006;
/** An ordinary room, and the point below which nothing melts (degrees Fahrenheit). */
export const ROOM = 66;
export const FREEZING = 32;
/** How far a heater's warmth reaches (m), and how many degrees it adds right beside it; it fades to nothing at its reach. */
export const HEATER_REACH = 4;
export const HEATER_WARMTH = 150;
/** Meltwater lies this deep (m), and a puddle is never wider than this. */
export const PUDDLE_DEPTH = 0.03;
export const PUDDLE_MAX = 4;
/** How slippery a wet floor is. */
export const WET_FRICTION = 0.05;

/** How fast ice melts at a temperature, as a share of how fast it melts in an ordinary room. Nothing at or below freezing. */
export const meltSpeed = (fahrenheit: number): number => Math.max(0, fahrenheit - FREEZING) / (ROOM - FREEZING);
/** The degrees a heater adds at a distance. */
export const heaterWarmth = (distance: number): number => (distance >= HEATER_REACH ? 0 : HEATER_WARMTH * (1 - distance / HEATER_REACH) ** 2);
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

/** A thing must be hot enough for this long before it catches (seconds). */
export const IGNITE_SECONDS = 1.5;
/** How far a flame's heat reaches from the edge of what is burning (m), and how many degrees it adds right against it. */
export const FLAME_REACH = 1.6;
export const FLAME_WARMTH = 150;
/** The degrees a fire adds at a distance from the burning thing's edge. */
export const flameWarmth = (distance: number): number => (distance >= FLAME_REACH ? 0 : FLAME_WARMTH * (1 - distance / FLAME_REACH) ** 2);

/**
 * Whether a body can catch fire: something the player made, of a material that burns. A puzzle's
 * own scenery never burns, nor do special parts or decoration.
 */
export const burnable = (def: BodyDef, ignites: number | undefined): boolean => ignites !== undefined && !def.locked && !def.props?.role && def.kind !== 'decor';
