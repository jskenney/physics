/**
 * Materials change behaviour, not just appearance.
 * These numbers are a game model tuned for play, not real-world constants.
 */
export interface Material {
  id: string;
  label: string;
  density: number;
  friction: number;
  restitution: number;
  fill: string;
  ink: string;
  /** The hardest knock a body of this material survives, as a sudden change of speed (m/s). Unset: never breaks. */
  strength?: number;
  /** Catches fire when it has been this warm for a moment (degrees Fahrenheit). Unset: does not burn. */
  ignites?: number;
  /** How fast its surface burns away (metres a second). */
  burns?: number;
  /** Used for level scenery only; not offered to the player. */
  scenery?: boolean;
}

const materials = new Map<string, Material>();

export function registerMaterial(m: Material): void {
  materials.set(m.id, m);
}

export function getMaterial(id: string): Material {
  return materials.get(id) ?? materials.get('wood')!;
}

/** Materials the player can choose. */
export function allMaterials(): Material[] {
  return [...materials.values()].filter((m) => !m.scenery);
}

registerMaterial({ id: 'wood', label: 'Wood', density: 0.6, friction: 0.5, restitution: 0.2, fill: '#d9a86c', ink: '#7a4f24', ignites: 170, burns: 0.012 });
registerMaterial({ id: 'steel', label: 'Steel', density: 7.8, friction: 0.4, restitution: 0.5, fill: '#a9b4bf', ink: '#47525d' });
registerMaterial({ id: 'stone', label: 'Stone', density: 2.6, friction: 0.8, restitution: 0.05, fill: '#b7b0a3', ink: '#5d574c' });
registerMaterial({ id: 'rubber', label: 'Rubber', density: 1.1, friction: 0.9, restitution: 0.8, fill: '#e2776b', ink: '#8c2f27', ignites: 190, burns: 0.008 });
registerMaterial({ id: 'foam', label: 'Foam', density: 0.1, friction: 0.6, restitution: 0.3, fill: '#f3e08a', ink: '#9a8424', ignites: 130, burns: 0.04 });
registerMaterial({ id: 'ice', label: 'Ice', density: 0.9, friction: 0.02, restitution: 0.05, fill: '#bfe3f2', ink: '#3f7f9c' });
registerMaterial({ id: 'cardboard', label: 'Cardboard', density: 0.2, friction: 0.5, restitution: 0.1, fill: '#c8a877', ink: '#7d5f35', strength: 7, ignites: 140, burns: 0.03 });
registerMaterial({ id: 'glass', label: 'Glass', density: 2.5, friction: 0.2, restitution: 0.1, fill: '#cfeaf0', ink: '#4f8794', strength: 4 });
registerMaterial({ id: 'earth', label: 'Earth', density: 2, friction: 0.7, restitution: 0.05, fill: '#b5c184', ink: '#566a35', scenery: true });
