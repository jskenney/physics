import { bodyBounds } from '../scene/edit';
import type { SceneDoc } from '../scene/schema';
import type { LevelDef } from './kit';

/** How many pieces the player has used: every drawing and every part counts as one. */
export const pieceCount = (doc: SceneDoc): number => doc.bodies.filter((b) => !b.locked).length + doc.joints.filter((j) => !j.locked).length;

/** A little slack so that something drawn right on the edge of the building space still counts. */
const EDGE = 0.06;

/**
 * Why an edit is not allowed by a challenge's rules, in words for the player,
 * or null if it is fine. Only what the edit itself changed is judged, so an
 * unrelated edit is never refused.
 */
export function breach(rules: LevelDef['rules'], next: SceneDoc, prev: SceneDoc): string | null {
  if (rules.maxPieces !== undefined) {
    const n = pieceCount(next);
    if (n > rules.maxPieces && n > pieceCount(prev)) return `Only ${rules.maxPieces} pieces are allowed here. Erase one to add another.`;
  }
  const a = rules.area;
  if (a) {
    const before = new Map(prev.bodies.map((b) => [b.id, b]));
    for (const b of next.bodies) {
      if (b.locked || before.get(b.id) === b) continue;
      const bb = bodyBounds(b, b.pose);
      if (bb.minX < a.minX - EDGE || bb.maxX > a.maxX + EDGE || bb.minY < a.minY - EDGE || bb.maxY > a.maxY + EDGE) return 'Build inside the dashed box.';
    }
  }
  return null;
}
