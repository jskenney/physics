import { describe, expect, it } from 'vitest';
import { Store } from '../src/core/store';
import { getMaterial, allMaterials } from '../src/materials/registry';
import { createPlanckWorld } from '../src/physics/planck';
import { shatter } from '../src/physics/shatter';
import { bodyBounds } from '../src/scene/edit';
import { emptyScene, validateScene, type BodyDef, type SceneDoc, type ShapeDef } from '../src/scene/schema';
import { Simulation, STEP } from '../src/sim/simulation';

const ground: BodyDef = { id: 'ground', kind: 'fixed', material: 'earth', shapes: [{ type: 'box', hw: 20, hh: 0.5 }], pose: { x: 0, y: -0.5, angle: 0 } };
const pane = (material: string, y: number, props: BodyDef['props'] = {}): BodyDef => ({ id: 'pane', kind: 'dynamic', material, shapes: [{ type: 'box', hw: 0.6, hh: 0.3 }], pose: { x: 0, y, angle: 0 }, props });
const scene = (...bodies: BodyDef[]): SceneDoc => validateScene({ ...emptyScene(), bodies });

function run(doc: SceneDoc, seconds: number, each?: (sim: Simulation) => void): Simulation {
  const sim = new Simulation(doc, createPlanckWorld);
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    sim.stepOnce();
    each?.(sim);
  }
  return sim;
}

/** Area of a shape, to check that breaking neither makes nor loses material. */
function area(s: ShapeDef): number {
  if (s.type === 'circle') return Math.PI * s.r * s.r;
  if (s.type === 'box') return 4 * s.hw * s.hh;
  if (s.type === 'polygon') return Math.abs(s.points.reduce((sum, p, i) => sum + p[0] * s.points[(i + 1) % s.points.length]![1] - s.points[(i + 1) % s.points.length]![0] * p[1], 0)) / 2;
  return 0;
}

describe('breaking into pieces', () => {
  const shapes: Record<string, ShapeDef> = {
    box: { type: 'box', hw: 1, hh: 0.4 },
    'small box': { type: 'box', hw: 0.2, hh: 0.15 },
    circle: { type: 'circle', r: 0.5 },
    polygon: { type: 'polygon', points: [[-1, -0.5], [1, -0.5], [1.2, 0.6], [0, 1], [-1, 0.5]] },
    line: { type: 'polyline', points: [[-1, 0], [0, 0.4], [1, 0], [2, 0.5]], thickness: 0.2 },
  };
  for (const [name, shape] of Object.entries(shapes)) {
    it(`a ${name} becomes several valid loose pieces that stay inside its outline and cannot break again`, () => {
      const def: BodyDef = { id: 'thing', kind: 'dynamic', material: 'glass', shapes: [shape], pose: { x: 3, y: 2, angle: 0.4 } };
      const pieces = shatter(def);
      expect(pieces.length).toBeGreaterThanOrEqual(2);
      expect(new Set(pieces.map((p) => p.id)).size).toBe(pieces.length);
      const whole = bodyBounds(def);
      for (const p of pieces) {
        expect(p.id.startsWith('thing~')).toBe(true);
        expect(p.kind).toBe('dynamic');
        expect(p.material).toBe('glass');
        expect(p.props?.strength).toBe(0);
        expect(p.pose).toEqual(def.pose);
        const bb = bodyBounds(p);
        expect(bb.minX).toBeGreaterThanOrEqual(whole.minX - 1e-6);
        expect(bb.maxX).toBeLessThanOrEqual(whole.maxX + 1e-6);
        expect(bb.minY).toBeGreaterThanOrEqual(whole.minY - 1e-6);
        expect(bb.maxY).toBeLessThanOrEqual(whole.maxY + 1e-6);
      }
      expect(() => validateScene({ ...emptyScene(), bodies: pieces })).not.toThrow();
      if (shape.type === 'box' || shape.type === 'polygon') {
        const total = pieces.flatMap((p) => p.shapes).reduce((sum, s) => sum + area(s), 0);
        expect(total).toBeCloseTo(area(shape), 5);
      }
    });
  }

  it('a body drawn from several shapes comes apart along them', () => {
    const def: BodyDef = { id: 'l', kind: 'dynamic', material: 'cardboard', shapes: [{ type: 'box', hw: 1, hh: 0.2 }, { type: 'box', hw: 0.2, hh: 1, c: [1, 1] }], pose: { x: 0, y: 0, angle: 0 } };
    expect(shatter(def).map((p) => p.shapes.length)).toEqual([1, 1]);
  });
});

describe('breakable materials', () => {
  it('glass and cardboard can break, glass more easily; the older materials cannot', () => {
    expect(getMaterial('glass').strength).toBeGreaterThan(0);
    expect(getMaterial('cardboard').strength).toBeGreaterThan(getMaterial('glass').strength!);
    for (const id of ['wood', 'stone', 'rubber', 'ice', 'foam', 'metal']) if (allMaterials().some((m) => m.id === id)) expect(getMaterial(id).strength ?? 0, id).toBe(0);
  });

  it('glass set down gently stays whole', () => {
    const sim = run(scene(ground, pane('glass', 0.35)), 3);
    expect(sim.broken.size).toBe(0);
    expect(sim.state('pane')).toBeDefined();
  });

  it('glass dropped from a height shatters: the pane is gone and its pieces are lying on the ground', () => {
    const broke: string[] = [];
    const sim = new Simulation(scene(ground, pane('glass', 6)), createPlanckWorld);
    sim.onBreak = (id) => broke.push(id);
    for (let i = 0; i < 240; i++) sim.stepOnce();
    expect(broke).toEqual(['pane']);
    expect(sim.state('pane')).toBeUndefined();
    const pieces = sim.broken.get('pane')!;
    expect(pieces.length).toBeGreaterThanOrEqual(2);
    for (const p of pieces) {
      const s = sim.state(p.id)!;
      expect(s.y).toBeGreaterThan(-0.1);
      expect(s.y).toBeLessThan(1.5);
    }
  });

  it('the same drop does not break wood, nor glass made unbreakable, and a harder drop breaks cardboard', () => {
    expect(run(scene(ground, pane('wood', 6)), 4).broken.size).toBe(0);
    expect(run(scene(ground, pane('glass', 6, { strength: 0 })), 4).broken.size).toBe(0);
    // Glass breaks from about a metre; cardboard survives that.
    expect(run(scene(ground, pane('glass', 1.6)), 3).broken.size).toBe(1);
    expect(run(scene(ground, pane('cardboard', 1.6)), 3).broken.size).toBe(0);
    expect(run(scene(ground, pane('cardboard', 9)), 4).broken.size).toBe(1);
  });

  it('a knock is the sudden change of speed, whatever the size of the thing', () => {
    const hardest = (hw: number) => {
      let knock = 0;
      const body: BodyDef = { id: 'b', kind: 'dynamic', material: 'wood', shapes: [{ type: 'box', hw, hh: hw / 2 }], pose: { x: 0, y: 3 + hw / 2, angle: 0 } };
      run(scene(ground, body), 2, (sim) => (knock = Math.max(knock, sim.state('b')!.knock)));
      return knock;
    };
    const small = hardest(0.3);
    const big = hardest(1.2);
    // Both fell 3 m and so landed at about 7.7 m/s.
    expect(small).toBeGreaterThan(5);
    expect(small).toBeLessThan(11);
    expect(Math.abs(big - small)).toBeLessThan(3);
  });

  it('reset puts a broken thing back together, and the run repeats exactly', () => {
    const sim = new Simulation(scene(ground, pane('glass', 6)), createPlanckWorld);
    const play = () => {
      for (let i = 0; i < 240; i++) sim.stepOnce();
      return [...sim.broken.get('pane')!].map((p) => sim.state(p.id));
    };
    const first = play();
    sim.reset();
    expect(sim.broken.size).toBe(0);
    sim.stepOnce();
    expect(sim.state('pane')).toBeDefined();
    sim.reset();
    expect(play()).toEqual(first);
  });

  it('drag holds a falling thing back', () => {
    const ball = (drag?: number): BodyDef => ({ id: 'ball', kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.3 }], pose: { x: 0, y: 30, angle: 0 }, ...(drag ? { props: { drag } } : {}) });
    const fall = (drag?: number) => Math.abs(run(scene(ball(drag)), 1).state('ball')!.vy);
    expect(fall(1.5)).toBeLessThan(fall() * 0.6);
  });
});

describe('edits refused by a rule', () => {
  it('leave the page, the history and any drag in progress exactly as they were', () => {
    const a = emptyScene();
    const b = { ...a, bodies: [pane('wood', 1)] };
    const store = new Store(a);
    const seen: string[] = [];
    store.subscribe((_d, why) => seen.push(why));
    store.guard = (next) => next.bodies.length === 0;
    expect(store.commit(b)).toBe(false);
    expect(store.doc).toBe(a);
    expect(store.canUndo).toBe(false);
    expect(seen).toEqual(['preview']);
    // A drag that ends somewhere not allowed snaps back.
    store.preview(b);
    expect(store.commit(store.doc)).toBe(false);
    expect(store.doc).toBe(a);
    store.guard = null;
    expect(store.commit(b)).toBe(true);
    expect(store.canUndo).toBe(true);
  });
});
