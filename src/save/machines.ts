import type { Build } from '../levels/kit';
import { bodyBounds, connected, unionBounds } from '../scene/edit';
import { emptyScene, validateScene, type SceneDoc, type Vec } from '../scene/schema';
import type { Storage } from './storage';

/** A machine the player saved to use again. */
export interface SavedMachine {
  name: string;
  build: Build;
}

export const MAX_MACHINES = 24;
const KEY = 'machines';

/**
 * The selected things as a machine: whatever they are joined to comes too,
 * with every part between them, moved so that it sits on y = 0 around x = 0.
 * Null if nothing that can be saved is selected.
 */
export function machineFrom(doc: SceneDoc, selection: Iterable<string>): Build | null {
  const ids = connected(doc, selection);
  const bodies = doc.bodies.filter((b) => ids.has(b.id) && !b.locked);
  const box = unionBounds(bodies.map((b) => bodyBounds(b, b.pose)));
  if (!box) return null;
  const dx = -(box.minX + box.maxX) / 2;
  const dy = -box.minY;
  const shift = (p: Vec): Vec => [p[0] + dx, p[1] + dy];
  return {
    bodies: bodies.map((b) => ({ ...b, pose: { ...b.pose, x: b.pose.x + dx, y: b.pose.y + dy } })),
    joints: doc.joints
      .filter((j) => !j.locked && ids.has(j.a) && (j.b === null || ids.has(j.b)))
      .map((j) => ({ ...j, anchor: shift(j.anchor), ...(j.anchorB ? { anchorB: shift(j.anchorB) } : {}) })),
  };
}

/** The saved machines, skipping any that can no longer be read. */
export function loadMachines(storage: Storage): SavedMachine[] {
  try {
    const raw = JSON.parse(storage.get(KEY) ?? '[]') as SavedMachine[];
    if (!Array.isArray(raw)) return [];
    return raw.filter((m) => {
      try {
        validateScene({ ...emptyScene(), bodies: m.build.bodies, joints: m.build.joints });
        return typeof m.name === 'string' && m.build.bodies.length > 0;
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

export function saveMachines(storage: Storage, all: SavedMachine[]): boolean {
  return storage.set(KEY, JSON.stringify(all.slice(0, MAX_MACHINES)));
}

/** A name not already taken: "Machine 1", "Machine 2", ... */
export function freshName(all: SavedMachine[]): string {
  for (let n = all.length + 1; ; n++) if (!all.some((m) => m.name === `Machine ${n}`)) return `Machine ${n}`;
}
