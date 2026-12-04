import type { Vec } from '../scene/schema';
import { cleanRing, cross, dist, isConvex, signedArea } from './poly';

/** Largest vertex count the physics engine handles well for one convex piece. */
export const MAX_PIECE_VERTICES = 8;

/** Smallest feature (metres) a collision piece may have before it is dropped as a sliver. */
export const MIN_FEATURE = 0.012;

function pointInTriangle(p: Vec, a: Vec, b: Vec, c: Vec): boolean {
  const d1 = cross(a, b, p);
  const d2 = cross(b, c, p);
  const d3 = cross(c, a, p);
  return d1 >= 0 && d2 >= 0 && d3 >= 0;
}

/** Ear-clipping triangulation of a simple counter-clockwise ring. Returns index triples, or null. */
function triangulate(ring: Vec[]): [number, number, number][] | null {
  const idx = ring.map((_, i) => i);
  const tris: [number, number, number][] = [];
  let guard = ring.length * ring.length + 10;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const ia = idx[(k - 1 + idx.length) % idx.length]!;
      const ib = idx[k]!;
      const ic = idx[(k + 1) % idx.length]!;
      const a = ring[ia]!;
      const b = ring[ib]!;
      const c = ring[ic]!;
      const turn = cross(a, b, c);
      if (turn <= 1e-12) {
        if (Math.abs(turn) <= 1e-12) {
          // Collinear: remove the vertex without emitting a triangle.
          idx.splice(k, 1);
          clipped = true;
          break;
        }
        continue;
      }
      let empty = true;
      for (const io of idx) {
        if (io === ia || io === ib || io === ic) continue;
        if (pointInTriangle(ring[io]!, a, b, c)) {
          empty = false;
          break;
        }
      }
      if (!empty) continue;
      tris.push([ia, ib, ic]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) return null;
  }
  if (idx.length === 3) tris.push([idx[0]!, idx[1]!, idx[2]!]);
  return tris;
}

/** Merge triangles that share an edge while the result stays convex (Hertel–Mehlhorn). */
function mergePieces(ring: Vec[], tris: number[][]): number[][] {
  const pieces = tris.map((t) => t.slice());
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let p = 0; p < pieces.length; p++) {
      for (let q = p + 1; q < pieces.length; q++) {
        const A = pieces[p]!;
        const B = pieces[q]!;
        if (A.length + B.length - 2 > MAX_PIECE_VERTICES) continue;
        for (let i = 0; i < A.length; i++) {
          const a = A[i]!;
          const b = A[(i + 1) % A.length]!;
          const j = B.indexOf(b);
          if (j < 0 || B[(j + 1) % B.length] !== a) continue;
          // A has edge a→b, B has edge b→a: stitch them together around it.
          const out: number[] = [];
          for (let k = 1; k < A.length; k++) out.push(A[(i + 1 + k) % A.length]!);
          for (let k = 1; k < B.length; k++) out.push(B[(j + 1 + k) % B.length]!);
          if (isConvex(out.map((v) => ring[v]!), 1e-9)) {
            pieces[p] = out;
            pieces.splice(q, 1);
            merged = true;
            break outer;
          }
        }
      }
    }
  }
  return pieces;
}

/** True if a convex piece is big enough for the physics engine to treat reliably. */
export function isSolidPiece(pts: Vec[]): boolean {
  if (pts.length < 3) return false;
  const area = Math.abs(signedArea(pts));
  let longest = 0;
  for (let i = 0; i < pts.length; i++) {
    const d = dist(pts[i]!, pts[(i + 1) % pts.length]!);
    if (d < MIN_FEATURE / 4) return false;
    longest = Math.max(longest, d);
  }
  // Twice the area over the longest side is the piece's narrowest height.
  return (2 * area) / longest >= MIN_FEATURE;
}

/**
 * Split a simple ring into convex pieces the physics engine can use.
 * Returns null if the ring cannot be decomposed (the caller falls back).
 */
export function decompose(input: Vec[]): Vec[][] | null {
  const ring = cleanRing(input);
  if (ring.length < 3) return null;
  if (ring.length <= MAX_PIECE_VERTICES && isConvex(ring)) return isSolidPiece(ring) ? [ring] : null;
  const tris = triangulate(ring);
  if (!tris) return null;
  const pieces = mergePieces(ring, tris)
    .map((p) => cleanRing(p.map((v) => ring[v]!)))
    .filter(isSolidPiece);
  if (pieces.length === 0) return null;
  // Slivers may be dropped, but not a meaningful share of the shape.
  const kept = pieces.reduce((s, p) => s + Math.abs(signedArea(p)), 0);
  if (kept < Math.abs(signedArea(ring)) * 0.9) return null;
  return pieces;
}
