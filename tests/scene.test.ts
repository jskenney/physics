import { describe, expect, it } from 'vitest';
import { Camera, MAX_ZOOM, MIN_ZOOM } from '../src/input/camera';
import { engineTestScene } from '../src/levels/engine-test';
import { getMaterial } from '../src/materials/registry';
import { emptyScene, parseScene, SceneError, serializeScene, validateScene } from '../src/scene/schema';

describe('scene document', () => {
  it('survives a save and load unchanged', () => {
    const doc = engineTestScene();
    expect(parseScene(serializeScene(doc))).toEqual(doc);
  });

  it('rejects damaged or foreign documents with a clear error', () => {
    expect(() => parseScene('not json')).toThrow(SceneError);
    expect(() => parseScene('{}')).toThrow(SceneError);
    expect(() => parseScene(JSON.stringify({ ...emptyScene(), schema: 99 }))).toThrow(/newer version/);

    const dup = engineTestScene();
    dup.bodies.push({ ...dup.bodies[0]! });
    expect(() => validateScene(dup)).toThrow(/duplicate/);

    const dangling = engineTestScene();
    dangling.joints[0]!.b = 'nope';
    expect(() => validateScene(dangling)).toThrow(/unknown body/);

    const bad = engineTestScene();
    bad.bodies[0]!.shapes = [{ type: 'circle', r: -1 }];
    expect(() => validateScene(bad)).toThrow(/radius/);

    const nan = engineTestScene();
    nan.bodies[0]!.pose.x = Number.NaN;
    expect(() => validateScene(nan)).toThrow(/pose/);
  });
});

describe('materials', () => {
  it('differ in the ways that matter for play', () => {
    expect(getMaterial('ice').friction).toBeLessThan(getMaterial('wood').friction / 5);
    expect(getMaterial('rubber').restitution).toBeGreaterThan(getMaterial('wood').restitution * 2);
    expect(getMaterial('steel').density).toBeGreaterThan(getMaterial('foam').density * 10);
    expect(getMaterial('unknown-material').id).toBe('wood');
  });
});

describe('camera', () => {
  const cam = () => {
    const c = new Camera();
    c.resize(1200, 800);
    return c;
  };

  it('converts screen to world and back at any pan and zoom', () => {
    const c = cam();
    c.x = 3.7;
    c.y = -2.1;
    c.zoom = 137;
    for (const [sx, sy] of [[0, 0], [1200, 800], [431, 77]] as const) {
      const [wx, wy] = c.screenToWorld(sx, sy);
      const [bx, by] = c.worldToScreen(wx, wy);
      expect(bx).toBeCloseTo(sx, 6);
      expect(by).toBeCloseTo(sy, 6);
    }
    // Up on screen is up in the world.
    expect(c.screenToWorld(600, 0)[1]).toBeGreaterThan(c.screenToWorld(600, 800)[1]);
  });

  it('keeps the point under the cursor fixed while zooming', () => {
    const c = cam();
    const before = c.screenToWorld(900, 200);
    c.zoomAt(900, 200, 2.5);
    const after = c.screenToWorld(900, 200);
    expect(after[0]).toBeCloseTo(before[0], 9);
    expect(after[1]).toBeCloseTo(before[1], 9);
    expect(c.zoom).toBeCloseTo(125);
  });

  it('clamps zoom and pans by exact pixels', () => {
    const c = cam();
    c.zoomAt(0, 0, 1e6);
    expect(c.zoom).toBe(MAX_ZOOM);
    c.zoomAt(0, 0, 1e-9);
    expect(c.zoom).toBe(MIN_ZOOM);
    const p = c.worldToScreen(1, 1);
    c.panBy(40, -25);
    const q = c.worldToScreen(1, 1);
    expect(q[0] - p[0]).toBeCloseTo(40, 6);
    expect(q[1] - p[1]).toBeCloseTo(-25, 6);
  });

  it('stays accurate after the window is resized', () => {
    const c = cam();
    const centre = c.screenToWorld(600, 400);
    c.resize(700, 500);
    expect(c.screenToWorld(350, 250)).toEqual(centre);
  });
});
