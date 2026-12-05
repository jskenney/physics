import { CRAYON_COLORS } from '../core/settings';
import { makeLine } from '../drawing/stroke';
import type { BodyState } from '../physics/adapter';
import { emptyScene, type BodyDef, type Pose, type SceneDoc, type Vec } from '../scene/schema';

export const DISPENSER = 'dispenser';
export const CUP = 'cup';
export const MARBLE_RADIUS = 0.2;
export const MARBLE_COUNTS = [1, 3, 5, 10];
export const MARBLE_GAPS = [
  { seconds: 0.4, label: 'Quick' },
  { seconds: 1, label: 'Steady' },
  { seconds: 2, label: 'Slow' },
];
const CUP_HALF_WIDTH = 1;
const CUP_HEIGHT = 1.2;

/** Where marbles come from. Only a drawing: marbles fall straight through it. */
export function dispenser(x: number, y: number): BodyDef {
  return { id: DISPENSER, kind: 'decor', material: 'steel', color: '#3b5a9a', shapes: [{ type: 'polygon', points: [[-0.75, 0.7], [0.75, 0.7], [0.3, -0.25], [-0.3, -0.25]] }], pose: { x, y, angle: 0 } };
}

/** Where marbles should end up. */
export function cup(x: number, y: number): BodyDef {
  const w = CUP_HALF_WIDTH;
  return { id: CUP, kind: 'fixed', material: 'wood', color: '#3f8f5b', shapes: [{ type: 'polyline', points: [[-w, CUP_HEIGHT], [-w, 0], [w, 0], [w, CUP_HEIGHT]], thickness: 0.16 }], pose: { x, y, angle: 0 } };
}

function track(id: string, a: Vec, b: Vec): BodyDef {
  const r = makeLine(a, b, 0.16);
  if (!r.ok) throw new Error('bad track');
  return { id, kind: 'fixed', material: 'wood', shapes: r.shapes, pose: r.pose, ...(r.stroke ? { stroke: r.stroke } : {}) };
}

/** A first marble run that already works, to watch and then change. */
export function marbleStart(): SceneDoc {
  const doc = emptyScene();
  doc.world.bounds = { minX: -16, minY: -8, maxX: 16, maxY: 14 };
  doc.bodies = [dispenser(-6, 8), track('t0', [-7.1, 6.5], [-7.1, 7.5]), track('t1', [-7.1, 6.5], [-1, 5.3]), track('t2', [2, 4.1], [-4.6, 2.9]), track('t2-stop', [2, 4.1], [2, 5.5]), track('t3', [-6.4, 1.5], [2.4, 0.2]), track('t3-stop', [-6.4, 1.5], [-6.4, 2.9]), cup(3.9, -1.6)];
  return doc;
}

export function marble(k: number, at: Pose): BodyDef {
  return {
    id: `marble-${k}`,
    kind: 'dynamic',
    material: 'steel',
    color: CRAYON_COLORS[k % CRAYON_COLORS.length]!,
    shapes: [{ type: 'circle', r: MARBLE_RADIUS }],
    // A hair to one side each time, so marbles released into a pile do not balance on one another.
    pose: { x: at.x + ((k % 3) - 1) * 0.02, y: at.y - 0.5, angle: 0 },
    props: { bullet: true },
  };
}

/** True when a marble sits inside the cup, wherever the cup has been moved or turned to. */
export function insideCup(cupPose: Pose, m: { x: number; y: number }): boolean {
  const dx = m.x - cupPose.x;
  const dy = m.y - cupPose.y;
  const c = Math.cos(-cupPose.angle);
  const s = Math.sin(-cupPose.angle);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) < CUP_HALF_WIDTH - 0.05 && ly > 0 && ly < CUP_HEIGHT;
}

interface RunWorld {
  time: number;
  spawn(def: BodyDef): void;
  state(id: string): BodyState | undefined;
}

/** One press of Play in the Marble Run Studio: releases the marbles on time and counts them home. */
export class MarbleRun {
  count = 3;
  gap = 1;
  /** Marbles let go so far in this run. */
  released: BodyDef[] = [];
  home = new Set<string>();

  reset(): void {
    this.released = [];
    this.home = new Set();
  }

  get complete(): boolean {
    return this.home.size >= this.count;
  }

  /** Call after every physics step. Returns the marbles that arrived home during it. */
  step(doc: SceneDoc, sim: RunWorld): string[] {
    const from = doc.bodies.find((b) => b.id === DISPENSER);
    if (from && this.released.length < this.count && sim.time >= this.released.length * this.gap) {
      const def = marble(this.released.length, sim.state(DISPENSER) ?? from.pose);
      sim.spawn(def);
      this.released.push(def);
    }
    const target = doc.bodies.find((b) => b.id === CUP);
    if (!target) return [];
    const pose = sim.state(CUP) ?? target.pose;
    const fresh: string[] = [];
    for (const m of this.released) {
      if (this.home.has(m.id)) continue;
      const s = sim.state(m.id);
      if (s && insideCup(pose, s)) {
        this.home.add(m.id);
        fresh.push(m.id);
      }
    }
    return fresh;
  }
}
