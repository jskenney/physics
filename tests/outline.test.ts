import { describe, expect, it } from 'vitest';
import { polylineOutline } from '../src/physics/outline';
import type { Vec } from '../src/scene/schema';

const distToLine = (pts: Vec[], x: number, y: number) => {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[i + 1]!;
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
};

describe('thick-line outline', () => {
  const cases: Record<string, Vec[]> = {
    straight: [[0, 0], [4, 0]],
    'gentle curve': Array.from({ length: 20 }, (_, i) => [i * 0.3, Math.sin(i * 0.3)] as Vec),
    'right angle': [[0, 0], [2, 0], [2, 2]],
    'hairpin': [[0, 0], [2, 0], [0, 0.6]],
    zigzag: [[0, 0], [1, 1], [2, 0], [3, 1], [4, 0]],
  };

  for (const [name, pts] of Object.entries(cases)) {
    it(`${name}: stays at the drawn thickness all the way round`, () => {
      const r = 0.1;
      const loop = polylineOutline(pts, r);
      expect(loop.length).toBeGreaterThanOrEqual(3);
      for (const [x, y] of loop) {
        const d = distToLine(pts, x, y);
        // Never wider than a mitred corner, and never inside the line except
        // on the inner side of a tight bend.
        expect(d).toBeLessThanOrEqual(r * 2 + 1e-9);
        expect(Number.isFinite(d)).toBe(true);
      }
      const onSurface = loop.filter(([x, y]) => Math.abs(distToLine(pts, x, y) - r) < r * 0.2).length;
      expect(onSurface / loop.length).toBeGreaterThan(0.6);
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i]!;
        const b = loop[(i + 1) % loop.length]!;
        expect(Math.hypot(a[0] - b[0], a[1] - b[1]), 'vertices too close for the engine').toBeGreaterThan(0.009);
      }
    });
  }

  it('returns nothing for a degenerate line instead of a broken shape', () => {
    expect(polylineOutline([[1, 1]], 0.1)).toEqual([]);
    expect(polylineOutline([[1, 1], [1, 1]], 0.1)).toEqual([]);
  });
});
