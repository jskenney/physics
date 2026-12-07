import { describe, expect, it } from 'vitest';
import { makeCircle, makeLine, makePolygon, makeRect, processStroke, type Drawn } from '../src/drawing/stroke';
import { decompose, isSolidPiece, MAX_PIECE_VERTICES } from '../src/geometry/decompose';
import { distToPolyline, isConvex, isSimple, largestSimpleLoop, pointInPolygon, rdp, signedArea } from '../src/geometry/poly';
import { ground } from '../src/levels/engine-test';
import { createPlanckWorld } from '../src/physics/planck';
import { emptyScene, validateScene, type ShapeDef, type Vec } from '../src/scene/schema';
import { Simulation } from '../src/sim/simulation';

const opts = { thickness: 0.14, pxSize: 0.02, tidy: false };

/** Sample a function into a wobbly hand-drawn path. */
function sketch(fn: (t: number) => Vec, n = 120, wobble = 0.01, seed = 1): Vec[] {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  return Array.from({ length: n + 1 }, (_, i) => {
    const [x, y] = fn(i / n);
    return [x + rnd() * wobble, y + rnd() * wobble] as Vec;
  });
}

const ok = (r: ReturnType<typeof processStroke>): Drawn => {
  expect(r.ok).toBe(true);
  return r as Drawn;
};

const polys = (d: Drawn) => d.shapes.filter((s): s is Extract<ShapeDef, { type: 'polygon' }> => s.type === 'polygon');
const totalArea = (d: Drawn) => polys(d).reduce((a, s) => a + Math.abs(signedArea(s.points)), 0);

describe('freehand strokes', () => {
  it('a straight ramp becomes an open line that follows the drawing', () => {
    const raw = sketch((t) => [t * 4, 2 - t]);
    const d = ok(processStroke(raw, opts));
    expect(d.kind).toBe('open');
    const s = d.shapes[0] as Extract<ShapeDef, { type: 'polyline' }>;
    expect(s.thickness).toBe(0.14);
    expect(s.points.length).toBeLessThan(12);
    for (const [x, y] of raw) {
      expect(distToPolyline([x - d.pose.x, y - d.pose.y], s.points)).toBeLessThan(0.05);
    }
  });

  it('a curved ramp keeps its curve with far fewer points', () => {
    const raw = sketch((t) => [3 * Math.cos(Math.PI + t * 1.5), 3 * Math.sin(Math.PI + t * 1.5)], 300, 0.008);
    const d = ok(processStroke(raw, opts));
    const s = d.shapes[0] as Extract<ShapeDef, { type: 'polyline' }>;
    expect(s.points.length).toBeGreaterThan(5);
    expect(s.points.length).toBeLessThan(40);
    for (const [x, y] of raw) expect(distToPolyline([x - d.pose.x, y - d.pose.y], s.points)).toBeLessThan(0.05);
    // The drawing kept for display is closer still.
    for (const [x, y] of raw) expect(distToPolyline([x - d.pose.x, y - d.pose.y], d.stroke!.points)).toBeLessThan(0.03);
  });

  it('a closed irregular (concave) shape becomes a solid made of convex pieces', () => {
    // A fat L / boomerang.
    const corners: Vec[] = [[0, 0], [3, 0], [3, 1], [1, 1], [1, 3], [0, 3], [0, 0.05]];
    const raw: Vec[] = [];
    for (let i = 0; i + 1 < corners.length; i++) {
      const [a, b] = [corners[i]!, corners[i + 1]!];
      for (let k = 0; k < 20; k++) raw.push([a[0] + ((b[0] - a[0]) * k) / 20, a[1] + ((b[1] - a[1]) * k) / 20]);
    }
    const d = ok(processStroke(raw, opts));
    expect(d.kind).toBe('solid');
    expect(polys(d).length).toBeGreaterThan(1);
    for (const p of polys(d)) {
      expect(isConvex(p.points)).toBe(true);
      expect(p.points.length).toBeLessThanOrEqual(MAX_PIECE_VERTICES);
      expect(isSolidPiece(p.points)).toBe(true);
    }
    // Collision area matches the drawing (true area 5), not its bounding box (9) or hull (7).
    expect(totalArea(d)).toBeGreaterThan(4.7);
    expect(totalArea(d)).toBeLessThan(5.2);
    // The notch really is empty.
    const notch: Vec = [2 - d.pose.x, 2 - d.pose.y];
    expect(polys(d).some((p) => pointInPolygon(notch, p.points))).toBe(false);
    // Centre of mass is that of the L, not of its box.
    expect(d.pose.x).toBeCloseTo(1.1, 1);
    expect(d.pose.y).toBeCloseTo(1.1, 1);
  });

  it('an almost-closed loop is closed; a clearly open arc is not', () => {
    const loop = sketch((t) => [2 * Math.cos(t * 6.0), 1.2 * Math.sin(t * 6.0)]);
    expect(ok(processStroke(loop, opts)).kind).toBe('solid');
    const arc = sketch((t) => [2 * Math.cos(t * 3.5), 1.2 * Math.sin(t * 3.5)]);
    expect(ok(processStroke(arc, opts)).kind).toBe('open');
  });

  it('a loop with an overshooting tail keeps the loop and drops the tail', () => {
    const raw = sketch((t) => [2 * Math.cos(t * 7.2), 2 * Math.sin(t * 7.2) + t * 0.3], 200, 0.005);
    const d = ok(processStroke(raw, opts));
    expect(d.kind).toBe('solid');
    expect(totalArea(d)).toBeGreaterThan(Math.PI * 4 * 0.8);
    expect(totalArea(d)).toBeLessThan(Math.PI * 4 * 1.25);
  });

  it('a figure of eight keeps one lobe instead of an invalid shape', () => {
    const raw = sketch((t) => [2 * Math.sin(t * Math.PI * 2), 1.5 * Math.sin(t * Math.PI * 4)], 200, 0);
    const d = ok(processStroke(raw, opts));
    expect(d.kind).toBe('solid');
    for (const p of polys(d)) expect(isConvex(p.points)).toBe(true);
    expect(isSimple(d.stroke!.points)).toBe(true);
  });

  it('rejects taps and specks instead of making unstable bodies', () => {
    expect(processStroke([], opts).ok).toBe(false);
    expect(processStroke([[1, 1]], opts).ok).toBe(false);
    expect(processStroke([[1, 1], [1.01, 1.01], [1.02, 1]], opts).ok).toBe(false);
    expect(processStroke([[Number.NaN, 1], [1, Infinity]], opts).ok).toBe(false);
    // A tiny closed squiggle is too small to be a solid; it must not become one.
    const speck = sketch((t) => [0.03 * Math.cos(t * 6.3), 0.03 * Math.sin(t * 6.3)], 30, 0);
    const r = processStroke(speck, opts);
    if (r.ok) expect(r.kind).not.toBe('solid');
  });

  it('an enormous stroke is reduced to a bounded number of points', () => {
    const raw = sketch((t) => [t * 60, Math.sin(t * 200) * 2], 50000, 0.02);
    const d = ok(processStroke(raw, opts));
    const s = d.shapes[0] as Extract<ShapeDef, { type: 'polyline' }>;
    expect(s.points.length).toBeLessThanOrEqual(80);
    expect(d.stroke!.points.length).toBeLessThanOrEqual(240);
  });

  it('with tidy on, wobbly lines straighten and rough circles become round', () => {
    const tidy = { ...opts, tidy: true };
    const line = ok(processStroke(sketch((t) => [t * 3, t * 0.5], 80, 0.02), tidy));
    expect(line.kind).toBe('line');
    expect((line.shapes[0] as { points: Vec[] }).points.length).toBe(2);

    const circle = ok(processStroke(sketch((t) => [5 + Math.cos(t * 6.2) * (1 + 0.08 * Math.sin(t * 20)), 3 + Math.sin(t * 6.2)], 100, 0.01), tidy));
    expect(circle.kind).toBe('circle');
    expect(circle.shapes[0]).toMatchObject({ type: 'circle' });
    expect((circle.shapes[0] as { r: number }).r).toBeCloseTo(1, 1);
    expect(circle.pose.x).toBeCloseTo(5, 1);

    // A deliberate curve or an oval is left alone.
    expect(ok(processStroke(sketch((t) => [t * 3, Math.sin(t * 3)]), tidy)).kind).toBe('open');
    expect(ok(processStroke(sketch((t) => [2 * Math.cos(t * 6.2), Math.sin(t * 6.2)]), tidy)).kind).toBe('solid');
  });
});

describe('shape tools', () => {
  it('make the expected shapes and refuse degenerate ones', () => {
    expect(ok(makeLine([0, 0], [2, 1], 0.1)).pose).toMatchObject({ x: 1, y: 0.5 });
    expect(makeLine([0, 0], [0.01, 0], 0.1).ok).toBe(false);
    expect(ok(makeRect([0, 0], [2, 1])).shapes[0]).toMatchObject({ type: 'box', hw: 1, hh: 0.5 });
    expect(makeRect([0, 0], [2, 0.001]).ok).toBe(false);
    expect((ok(makeCircle([0, 0], [0, 0.5])).shapes[0] as { r: number }).r).toBe(0.5);
    expect(makeCircle([0, 0], [0, 0.001]).ok).toBe(false);
    const star: Vec[] = Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 ? 0.8 : 2;
      return [r * Math.cos((i * Math.PI) / 5), r * Math.sin((i * Math.PI) / 5)] as Vec;
    });
    const d = ok(makePolygon(star, 0.1));
    for (const p of polys(d)) expect(isConvex(p.points)).toBe(true);
    expect(totalArea(d)).toBeCloseTo(Math.abs(signedArea(star)), 2);
    expect(makePolygon([[0, 0], [1, 0]], 0.1).ok).toBe(false);
    expect(makePolygon([[0, 0], [1, 0], [2, 0]], 0.1).ok).toBe(false);
  });
});

describe('geometry', () => {
  it('simplification never moves the path by more than the tolerance', () => {
    const raw = sketch((t) => [t * 5, Math.sin(t * 9)], 400, 0.004);
    const out = rdp(raw, 0.03);
    expect(out.length).toBeLessThan(raw.length / 5);
    for (const p of raw) expect(distToPolyline(p, out)).toBeLessThanOrEqual(0.03 + 1e-9);
  });

  it('decomposition conserves area for awkward concave shapes', () => {
    const comb: Vec[] = [[0, 0], [5, 0], [5, 2], [4, 2], [4, 1], [3, 1], [3, 2], [2, 2], [2, 1], [1, 1], [1, 2], [0, 2]];
    const pieces = decompose(comb)!;
    expect(pieces.reduce((a, p) => a + signedArea(p), 0)).toBeCloseTo(8, 6);
    for (const p of pieces) expect(isConvex(p)).toBe(true);
    const spiral: Vec[] = [];
    for (let i = 0; i <= 40; i++) spiral.push([(1 + i * 0.1) * Math.cos(i * 0.3), (1 + i * 0.1) * Math.sin(i * 0.3)]);
    for (let i = 40; i >= 0; i--) spiral.push([(0.6 + i * 0.1) * Math.cos(i * 0.3), (0.6 + i * 0.1) * Math.sin(i * 0.3)]);
    const sp = decompose(spiral)!;
    expect(sp.reduce((a, p) => a + signedArea(p), 0)).toBeCloseTo(Math.abs(signedArea(spiral)), 1);
  });

  it('the largest-loop repair always returns a non-crossing ring', () => {
    const bow: Vec[] = [[0, 0], [2, 2], [2, 0], [0, 2]];
    expect(isSimple(largestSimpleLoop(bow))).toBe(true);
  });
});

describe('scribble fuzz', () => {
  it('500 random scribbles never produce an invalid, invisible or unstable body', () => {
    let s = 42;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    let made = 0;
    for (let k = 0; k < 500; k++) {
      // Random walks with momentum: loops, zigzags, knots and near-degenerate dabs.
      const n = 3 + Math.floor(rnd() * 150);
      const scale = rnd() < 0.2 ? 0.01 : 0.02 + rnd() * 0.2;
      let x = 0;
      let y = 3;
      let a = rnd() * 6.28;
      const raw: Vec[] = [];
      for (let i = 0; i < n; i++) {
        a += (rnd() - 0.5) * (rnd() < 0.1 ? 6 : 1.2);
        x += Math.cos(a) * scale;
        y += Math.sin(a) * scale;
        raw.push([x, y]);
      }
      if (rnd() < 0.3) raw.push([raw[0]![0], raw[0]![1]]);
      // Lift the scribble clear of the ground so nothing starts buried.
      const lowest = Math.min(...raw.map((p) => p[1]));
      for (const p of raw) p[1] += 1 - lowest;
      const r = processStroke(raw, { thickness: 0.06 + rnd() * 0.2, pxSize: 0.005 + rnd() * 0.05, tidy: rnd() < 0.5 });
      if (!r.ok) continue;
      made++;
      for (const sh of r.shapes) {
        if (sh.type === 'polygon') {
          expect(isConvex(sh.points), `scribble ${k}`).toBe(true);
          expect(isSolidPiece(sh.points), `scribble ${k}`).toBe(true);
          expect(sh.points.length).toBeLessThanOrEqual(MAX_PIECE_VERTICES);
        }
      }
      // It must be a valid scene, and survive two seconds of physics as both a moving and a fixed body.
      for (const kind of ['dynamic', 'fixed'] as const) {
        const doc = emptyScene();
        doc.bodies.push(ground('ground', -20, 20, 0));
        doc.bodies.push({ id: 'd', kind, material: 'wood', shapes: r.shapes, pose: r.pose, stroke: r.stroke });
        doc.bodies.push({ id: 'ball', kind: 'dynamic', material: 'rubber', shapes: [{ type: 'circle', r: 0.2 }], pose: { x: r.pose.x, y: r.pose.y + 4, angle: 0 } });
        validateScene(doc);
        const sim = new Simulation(doc, createPlanckWorld);
        for (let i = 0; i < 120; i++) sim.stepOnce();
        for (const id of ['d', 'ball']) {
          const st = sim.state(id)!;
          expect(Number.isFinite(st.x + st.y + st.angle), `scribble ${k} ${id}`).toBe(true);
          expect(st.y, `scribble ${k} ${id} fell through the ground`).toBeGreaterThan(-0.2);
          expect(Math.hypot(st.vx, st.vy), `scribble ${k} ${id} exploded`).toBeLessThan(30);
        }
      }
    }
    expect(made).toBeGreaterThan(250);
  }, 30000);
});
