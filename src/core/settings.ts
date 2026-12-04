import type { BodyKind } from '../scene/schema';

export type ToolId = 'crayon' | 'line' | 'rect' | 'circle' | 'polygon' | 'select' | 'eraser' | 'wheel' | 'pin' | 'weld' | 'motor' | 'spring' | 'rope';

export const DRAW_TOOLS: ToolId[] = ['crayon', 'line', 'rect', 'circle', 'polygon', 'select', 'eraser'];
export const PART_TOOLS: ToolId[] = ['wheel', 'pin', 'weld', 'motor', 'spring', 'rope'];

/** What the next drawn object will be, and which drawing aids are on. */
export interface Settings {
  tool: ToolId;
  kind: BodyKind;
  material: string;
  /** Colour override, or null to use the material's own colour. */
  color: string | null;
  thickness: number;
  tidy: boolean;
  snap: boolean;
}

export const THICKNESSES = [0.1, 0.16, 0.26] as const;
export const GRID = 0.25;

export const CRAYON_COLORS = ['#d2553f', '#e79a3c', '#e3c43d', '#5fa55a', '#4a8fc7', '#8b68b8', '#4b4540'] as const;

export function defaultSettings(): Settings {
  return { tool: 'crayon', kind: 'dynamic', material: 'wood', color: null, thickness: THICKNESSES[1], tidy: true, snap: false };
}
