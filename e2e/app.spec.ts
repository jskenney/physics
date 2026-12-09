import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

type Vec = [number, number];
interface Body {
  id: string;
  kind: string;
  material: string;
  color?: string;
  locked?: boolean;
  shapes: { type: string; points?: Vec[]; r?: number; hw?: number; hh?: number; thickness?: number }[];
  pose: { x: number; y: number; angle: number };
}
interface Handle {
  camera: { x: number; y: number; zoom: number; screenToWorld(x: number, y: number): Vec; worldToScreen(x: number, y: number): Vec };
  sim: { playing: boolean; live: boolean; steps: number; state(id: string): { x: number; y: number; vx: number; vy: number; awake: boolean } | undefined };
  store: { doc: { bodies: Body[] }; selection: Set<string>; commit(doc: unknown): void };
}
declare global {
  interface Window {
    __workshop: Handle;
  }
}

const bodies = (page: Page) => page.evaluate(() => window.__workshop.store.doc.bodies.filter((b) => !b.locked));
const state = (page: Page, id: string) => page.evaluate((i) => window.__workshop.sim.state(i)!, id);
const steps = (page: Page) => page.evaluate(() => window.__workshop.sim.steps);
/** Screen position (page coordinates) of a world point. */
async function at(page: Page, wx: number, wy: number): Promise<Vec> {
  const box = (await page.locator('#world').boundingBox())!;
  const [sx, sy] = await page.evaluate(([x, y]) => window.__workshop.camera.worldToScreen(x!, y!), [wx, wy]);
  return [box.x + sx, box.y + sy];
}
/** Drag the mouse through world points, as a hand would. */
async function drag(page: Page, pts: Vec[], stepsPer = 3) {
  const box = (await page.locator('#world').boundingBox())!;
  const screen = await page.evaluate((all) => all.map(([x, y]) => window.__workshop.camera.worldToScreen(x, y)), pts);
  await page.mouse.move(box.x + screen[0]![0], box.y + screen[0]![1]);
  await page.mouse.down();
  for (const [x, y] of screen.slice(1)) await page.mouse.move(box.x + x, box.y + y, { steps: stepsPer });
  await page.mouse.up();
}
const tool = (page: Page, id: string) => page.locator(`[data-tool="${id}"]`).click();
const kind = (page: Page, id: string) => page.locator(`[data-kind="${id}"]`).click();
const material = (page: Page, id: string) => page.locator(`[data-material="${id}"]`).click();
const line = (a: Vec, b: Vec, n = 24, wobble = 0.02): Vec[] => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n + Math.sin(i * 1.9) * wobble] as Vec);
/** Put a prepared scene on the page through the same path as any other edit. */
const setScene = (page: Page, extra: Body[]) =>
  page.evaluate((add) => {
    const w = window.__workshop;
    w.store.commit({ ...w.store.doc, bodies: [...w.store.doc.bodies.filter((b) => b.locked), ...add] });
  }, extra);

const desktopOnly = () => test.skip(test.info().project.name !== 'desktop', 'mouse test');

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./#/sandbox');
  await page.waitForFunction(() => !!window.__workshop);
  (page as unknown as { errors: string[] }).errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as unknown as { errors: string[] }).errors).toEqual([]);
});

test.describe('drawing becomes physics', () => {
  test('a ball rolls down a drawn straight ramp', async ({ page }) => {
    desktopOnly();
    await kind(page, 'fixed');
    await drag(page, line([-6, 5], [0, 2.5]));
    let made = await bodies(page);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ kind: 'fixed', shapes: [{ type: 'polyline' }] });

    await kind(page, 'dynamic');
    await tool(page, 'circle');
    await drag(page, [[-5.3, 5.6], [-5.3, 5.25]]);
    made = await bodies(page);
    expect(made).toHaveLength(2);
    const ball = made[1]!;
    expect(ball.shapes[0]!.type).toBe('circle');

    await page.keyboard.press('Space');
    // It must travel along the ramp: well to the right and lower, and it must pass over the ramp's end.
    await expect.poll(async () => (await state(page, ball.id)).x, { timeout: 8000 }).toBeGreaterThan(0.5);
    const s = await state(page, ball.id);
    expect(s.y).toBeLessThan(3);
    expect(s.y).toBeGreaterThan(0);
  });

  test('a curved ramp keeps its curve and carries a ball round it', async ({ page }) => {
    desktopOnly();
    await kind(page, 'fixed');
    const curve: Vec[] = Array.from({ length: 40 }, (_, i) => {
      const a = Math.PI + (i / 39) * (Math.PI / 2);
      return [-2 + 3.5 * Math.cos(a), 4.5 + 3.5 * Math.sin(a)] as Vec;
    });
    curve.push([1.5, 1], [3, 1]);
    await drag(page, curve, 2);
    const ramp = (await bodies(page))[0]!;
    expect(ramp.shapes[0]!.type).toBe('polyline');
    expect(ramp.shapes[0]!.points!.length).toBeGreaterThan(5);

    await kind(page, 'dynamic');
    await tool(page, 'circle');
    await drag(page, [[-5.1, 5.2], [-5.1, 4.9]]);
    const ball = (await bodies(page))[1]!;
    await page.keyboard.press('Space');
    await expect.poll(async () => (await state(page, ball.id)).x, { timeout: 8000 }).toBeGreaterThan(3);
  });

  test('a closed irregular shape becomes one solid that falls and rests on the ground', async ({ page }) => {
    desktopOnly();
    const corners: Vec[] = [[-2, 3], [1, 3], [1, 4], [-1, 4], [-1, 6], [-2, 6], [-2, 3.05]];
    const outline: Vec[] = [];
    for (let i = 0; i + 1 < corners.length; i++) outline.push(...line(corners[i]!, corners[i + 1]!, 8, 0));
    await drag(page, outline, 1);
    const made = await bodies(page);
    expect(made).toHaveLength(1);
    const solid = made[0]!;
    expect(solid.shapes.length).toBeGreaterThan(1);
    expect(solid.shapes.every((s) => s.type === 'polygon')).toBe(true);

    await page.keyboard.press('Space');
    await expect.poll(async () => (await state(page, solid.id)).awake, { timeout: 10000 }).toBe(false);
    const s = await state(page, solid.id);
    // Its centre of mass started near y = 4.1; resting on the ground it is about 1.1 up.
    expect(s.y).toBeGreaterThan(0.6);
    expect(s.y).toBeLessThan(1.6);
  });

  test('a drawn bridge carries a ball across a gap it would otherwise fall into', async ({ page }) => {
    desktopOnly();
    const scene: Body[] = [
      { id: 'left', kind: 'fixed', material: 'stone', shapes: [{ type: 'polygon', points: [[-9, 0], [-2, 0], [-2, 3], [-9, 5]] }], pose: { x: 0, y: 0, angle: 0 } },
      { id: 'right', kind: 'fixed', material: 'stone', shapes: [{ type: 'polygon', points: [[2, 0], [9, 0], [9, 2.6], [2, 2.6]] }], pose: { x: 0, y: 0, angle: 0 } },
      { id: 'ball', kind: 'dynamic', material: 'wood', shapes: [{ type: 'circle', r: 0.3 }], pose: { x: -7, y: 4.8, angle: 0 } },
    ];
    await setScene(page, scene);
    await page.keyboard.press('Space');
    // Without a bridge the ball drops into the gap.
    await expect.poll(async () => (await state(page, 'ball')).y, { timeout: 12000 }).toBeLessThan(1);
    let s = await state(page, 'ball');
    expect(s.x).toBeGreaterThan(-2);
    expect(s.x).toBeLessThan(2);

    await page.keyboard.press('r');
    await kind(page, 'fixed');
    // Drawn a little into each bank, as a person would to make sure it holds.
    await drag(page, line([-2.3, 2.98], [2.3, 2.62], 20, 0.01));
    await page.keyboard.press('Space');
    await expect.poll(async () => (await state(page, 'ball')).x, { timeout: 12000 }).toBeGreaterThan(2.5);
    s = await state(page, 'ball');
    expect(s.y).toBeGreaterThan(2.6);
  });

  test('boxes drawn on top of each other stay stacked', async ({ page }) => {
    desktopOnly();
    await tool(page, 'rect');
    for (let i = 0; i < 4; i++) await drag(page, [[-0.6, 0.02 + i * 1.02], [0.6, 1 + i * 1.02]]);
    const made = await bodies(page);
    expect(made).toHaveLength(4);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await state(page, made[3]!.id)).awake, { timeout: 10000 }).toBe(false);
    for (let i = 0; i < 4; i++) {
      const s = await state(page, made[i]!.id);
      expect(Math.abs(s.x)).toBeLessThan(0.1);
      expect(s.y).toBeGreaterThan(0.45 + i * 0.95);
      expect(s.y).toBeLessThan(0.6 + i * 1.05);
    }
  });

  test('every shape tool makes exactly one object of the right kind', async ({ page }) => {
    desktopOnly();
    await tool(page, 'line');
    await drag(page, [[-6, 4], [-3, 5]]);
    await tool(page, 'rect');
    await drag(page, [[-2, 4], [0, 5]]);
    await tool(page, 'circle');
    await drag(page, [[2, 4.5], [2.6, 4.5]]);
    await tool(page, 'polygon');
    for (const p of [[4, 4], [6, 4], [5, 6]] as Vec[]) await page.mouse.click(...(await at(page, ...p)));
    await page.keyboard.press('Enter');
    await tool(page, 'crayon');
    await drag(page, line([-6, 7], [-2, 7.5]));
    const made = await bodies(page);
    expect(made.map((b) => b.shapes[0]!.type)).toEqual(['polyline', 'box', 'circle', 'polygon', 'polyline']);
    expect(made[1]!.shapes[0]!.hw).toBeCloseTo(1, 4);
    expect(made[1]!.shapes[0]!.hh).toBeCloseTo(0.5, 4);
    expect(made[2]!.shapes[0]!.r).toBeCloseTo(0.6, 1);
    expect(new Set(made.map((b) => b.id)).size).toBe(5);
  });

  test('materials and kinds chosen in the panel are what gets made', async ({ page }) => {
    desktopOnly();
    await material(page, 'ice');
    await kind(page, 'decor');
    await page.locator('[data-color="#4a8fc7"]').click();
    await drag(page, line([-4, 4], [0, 4]));
    expect((await bodies(page))[0]).toMatchObject({ kind: 'decor', material: 'ice', color: '#4a8fc7' });
    // A decoration takes no part in physics.
    await page.keyboard.press('Space');
    await expect.poll(() => steps(page)).toBeGreaterThan(10);
    expect(await page.evaluate(() => window.__workshop.sim.state('b1'))).toBeUndefined();
  });
});

test.describe('bad input is handled gently', () => {
  test('taps, specks and wild scribbles never break anything', async ({ page }) => {
    desktopOnly();
    // Sending 1,600 separate pointer moves takes most of the default 30 seconds by itself.
    test.setTimeout(90_000);
    await page.mouse.click(...(await at(page, 0, 4)));
    await drag(page, [[1, 4], [1.02, 4.01]]);
    expect(await bodies(page)).toHaveLength(0);

    // A long frantic scribble: thousands of pointer events, many self-crossings.
    const wild: Vec[] = Array.from({ length: 400 }, (_, i) => [Math.sin(i * 0.9) * 5 + Math.sin(i * 0.13) * 2, 5 + Math.cos(i * 1.7) * 3] as Vec);
    await drag(page, wild, 4);
    const made = await bodies(page);
    expect(made.length).toBeLessThanOrEqual(1);
    for (const b of made) for (const s of b.shapes) expect(s.points?.length ?? 0).toBeLessThanOrEqual(80);
    await page.keyboard.press('Space');
    await expect.poll(() => steps(page)).toBeGreaterThan(30);
    for (const b of made) {
      const s = await state(page, b.id);
      expect(Number.isFinite(s.x + s.y)).toBe(true);
    }
  });
});

test.describe('simulation and history', () => {
  test('reset puts everything back and keeps the construction; pause holds still', async ({ page }) => {
    desktopOnly();
    await tool(page, 'circle');
    await drag(page, [[0, 6], [0.4, 6]]);
    const before = await bodies(page);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#mode')).toHaveText('Running');
    await expect.poll(async () => (await state(page, 'b1')).y).toBeLessThan(3);
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.locator('#mode')).toHaveText('Paused');
    const held = await state(page, 'b1');
    await page.waitForTimeout(200);
    expect(await state(page, 'b1')).toEqual(held);
    await page.getByRole('button', { name: 'Step' }).click();
    expect((await state(page, 'b1')).y).not.toBe(held.y);

    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.locator('#mode')).toHaveText('Building');
    expect(await bodies(page)).toEqual(before);
    expect(await state(page, 'b1')).toMatchObject({ x: before[0]!.pose.x, y: before[0]!.pose.y });
    await expect(page.locator('#clock')).toHaveText('0.0 s');
  });

  test('undo and redo step through edits one at a time', async ({ page }) => {
    desktopOnly();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await drag(page, line([-5, 4], [-2, 4]));
    await drag(page, line([0, 4], [3, 4]));
    const two = await bodies(page);
    expect(two).toHaveLength(2);
    await page.keyboard.press('Control+z');
    expect(await bodies(page)).toEqual([two[0]]);
    await page.getByRole('button', { name: 'Undo' }).click();
    expect(await bodies(page)).toEqual([]);
    await page.keyboard.press('Control+Shift+z');
    await page.getByRole('button', { name: 'Redo' }).click();
    expect(await bodies(page)).toEqual(two);
    await expect(page.getByRole('button', { name: 'Redo' })).toBeDisabled();
  });

  test('drawing while it runs adds to the running world, and reset keeps the new object', async ({ page }) => {
    desktopOnly();
    await tool(page, 'circle');
    await drag(page, [[0, 9], [0.4, 9]]);
    await page.locator('#speed').selectOption('0.25');
    await page.keyboard.press('Space');
    await expect.poll(() => steps(page)).toBeGreaterThan(5);
    await tool(page, 'line');
    await kind(page, 'fixed');
    await drag(page, [[-2, 3], [2, 3]]);
    const n = await steps(page);
    expect(n).toBeGreaterThan(5);
    expect(await bodies(page)).toHaveLength(2);
    await page.locator('#speed').selectOption('2');
    // The ball lands on the shelf drawn underneath it mid-fall.
    await expect.poll(async () => (await state(page, 'b1')).awake, { timeout: 10000 }).toBe(false);
    expect((await state(page, 'b1')).y).toBeGreaterThan(3.2);
    await page.keyboard.press('r');
    expect((await bodies(page)).map((b) => b.id)).toEqual(['b1', 'b2']);
  });

  test('select, move, restyle, duplicate and delete', async ({ page }) => {
    desktopOnly();
    await tool(page, 'rect');
    await drag(page, [[-1, 3], [1, 4]]);
    await tool(page, 'select');
    await page.mouse.click(...(await at(page, 0, 3.5)));
    await expect(page.locator('#panel-title')).toHaveText('Selected (1)');
    await drag(page, [[0, 3.5], [3, 5.5]]);
    let b = (await bodies(page))[0]!;
    expect(b.pose.x).toBeCloseTo(3, 1);
    expect(b.pose.y).toBeCloseTo(5.5, 1);

    await material(page, 'steel');
    await kind(page, 'fixed');
    b = (await bodies(page))[0]!;
    expect(b).toMatchObject({ material: 'steel', kind: 'fixed' });

    await page.keyboard.press('Control+d');
    expect(await bodies(page)).toHaveLength(2);
    await page.keyboard.press('Delete');
    expect((await bodies(page)).map((x) => x.id)).toEqual(['b1']);
    // Moving was one undo step, not one per mouse movement.
    // Undo delete, duplicate, kind and material: still where it was dragged to.
    for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');
    b = (await bodies(page))[0]!;
    expect(b).toMatchObject({ material: 'wood', kind: 'dynamic' });
    expect(b.pose.x).toBeCloseTo(3, 1);
    // The whole drag was a single undo step, not one per mouse movement.
    await page.keyboard.press('Control+z');
    b = (await bodies(page))[0]!;
    expect(b.pose.x).toBeCloseTo(0, 5);
    expect(b.pose.y).toBeCloseTo(3.5, 5);
  });

  test('rotate and resize handles change the selected object', async ({ page }) => {
    desktopOnly();
    await tool(page, 'rect');
    await drag(page, [[-1, 3], [1, 4]]);
    await tool(page, 'select');
    await page.mouse.click(...(await at(page, 0, 3.5)));
    // Drag the top-right corner outward to double the size.
    await drag(page, [[1, 4], [2, 4.5]]);
    let b = (await bodies(page))[0]!;
    expect(b.shapes[0]!.hw).toBeCloseTo(2, 1);
    expect(b.pose.x).toBeCloseTo(0, 5);
    // Drag the rotate knob from above the box round to its right: a quarter turn clockwise.
    const zoom = await page.evaluate(() => window.__workshop.camera.zoom);
    await drag(page, [[0, 4.5 + 30 / zoom], [2, 5.5], [3, 3.5]]);
    b = (await bodies(page))[0]!;
    expect(b.pose.angle).toBeCloseTo(-Math.PI / 2, 1);
  });

  test('the eraser removes what it touches and nothing else', async ({ page }) => {
    desktopOnly();
    await drag(page, line([-5, 4], [-2, 4]));
    await drag(page, line([1, 4], [4, 4]));
    await tool(page, 'eraser');
    await page.mouse.click(...(await at(page, -3.5, 4)));
    expect((await bodies(page)).map((b) => b.id)).toEqual(['b2']);
    // The ground is scenery and cannot be erased.
    await page.mouse.click(...(await at(page, 0, -0.2)));
    expect(await page.evaluate(() => window.__workshop.store.doc.bodies.some((b) => b.locked))).toBe(true);
    await page.keyboard.press('Control+z');
    expect(await bodies(page)).toHaveLength(2);
  });

  test('clear removes your objects and can be undone', async ({ page }) => {
    desktopOnly();
    await drag(page, line([-5, 4], [-2, 4]));
    await page.getByRole('button', { name: 'Clear' }).click();
    expect(await bodies(page)).toHaveLength(0);
    await expect(page.getByRole('button', { name: 'Clear' })).toBeDisabled();
    await page.keyboard.press('Control+z');
    expect(await bodies(page)).toHaveLength(1);
  });
});

test.describe('camera', () => {
  test('drawing lands exactly under the cursor when zoomed and panned', async ({ page }) => {
    desktopOnly();
    const box = (await page.locator('#world').boundingBox())!;
    await page.mouse.move(box.x + 500, box.y + 300);
    await page.mouse.wheel(0, -500);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(box.x + 380, box.y + 240, { steps: 3 });
    await page.mouse.up({ button: 'right' });
    const zoom = await page.evaluate(() => window.__workshop.camera.zoom);
    expect(zoom).toBeGreaterThan(60);

    await tool(page, 'line');
    const a: Vec = [box.x + 420, box.y + 200];
    const b: Vec = [box.x + 760, box.y + 380];
    const expected = await page.evaluate(([ax, ay, bx, by]) => [window.__workshop.camera.screenToWorld(ax!, ay!), window.__workshop.camera.screenToWorld(bx!, by!)], [420, 200, 760, 380]);
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b, { steps: 5 });
    await page.mouse.up();
    const made = (await bodies(page))[0]!;
    const pts = made.shapes[0]!.points!.map(([x, y]) => [x + made.pose.x, y + made.pose.y]);
    expect(pts[0]![0]).toBeCloseTo(expected[0]![0], 4);
    expect(pts[0]![1]).toBeCloseTo(expected[0]![1], 4);
    expect(pts[1]![0]).toBeCloseTo(expected[1]![0], 4);
    expect(pts[1]![1]).toBeCloseTo(expected[1]![1], 4);
  });

  test('resizing the window keeps drawing accurate and the canvas sharp', async ({ page }) => {
    desktopOnly();
    const centre = await page.evaluate(() => [window.__workshop.camera.x, window.__workshop.camera.y]);
    await page.setViewportSize({ width: 980, height: 620 });
    await expect.poll(() => page.locator('#world').evaluate((c: HTMLCanvasElement) => c.clientWidth)).toBe(980);
    // The picture is made to fit at the next frame after the window changes: wait for that, then it must be exact.
    await expect.poll(() => page.locator('#world').evaluate((c: HTMLCanvasElement) => c.width - Math.round(c.clientWidth * Math.min(devicePixelRatio, 2)))).toBe(0);
    expect(await page.evaluate(() => [window.__workshop.camera.x, window.__workshop.camera.y])).toEqual(centre);
    await tool(page, 'circle');
    const c = await at(page, 1, 4);
    await page.mouse.move(...c);
    await page.mouse.down();
    await page.mouse.move(c[0] + 30, c[1], { steps: 3 });
    await page.mouse.up();
    const made = (await bodies(page))[0]!;
    expect(made.pose.x).toBeCloseTo(1, 4);
    expect(made.pose.y).toBeCloseTo(4, 4);
  });

  test('wheel zooms about the cursor; space-drag pans without pressing play', async ({ page }) => {
    desktopOnly();
    const box = (await page.locator('#world').boundingBox())!;
    const under = () => page.evaluate(() => window.__workshop.camera.screenToWorld(500, 300));
    const before = await under();
    await page.mouse.move(box.x + 500, box.y + 300);
    await page.mouse.wheel(0, -300);
    const after = await under();
    expect(after[0]).toBeCloseTo(before[0], 6);
    expect(after[1]).toBeCloseTo(before[1], 6);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(box.x + 600, box.y + 300, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    expect((await under())[0]).toBeLessThan(after[0]);
    expect(await page.evaluate(() => window.__workshop.sim.playing)).toBe(false);
    expect(await bodies(page)).toHaveLength(0);
    // The zoom and fit buttons work too.
    const z = await page.evaluate(() => window.__workshop.camera.zoom);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    expect(await page.evaluate(() => window.__workshop.camera.zoom)).toBeLessThan(z);
    await page.getByRole('button', { name: 'Show everything' }).click();
    expect(await page.evaluate(() => window.__workshop.camera.x)).toBeCloseTo(0, 5);
  });
});

test.describe('saving', () => {
  test('the page survives a reload', async ({ page }) => {
    desktopOnly();
    await drag(page, line([-5, 4], [-2, 5]));
    const before = await bodies(page);
    await page.waitForTimeout(450);
    await page.reload();
    await page.waitForFunction(() => !!window.__workshop);
    expect(await bodies(page)).toEqual(before);
  });

  test('named scenes save, reopen and delete', async ({ page }) => {
    desktopOnly();
    await drag(page, line([-5, 4], [-2, 5]));
    const before = await bodies(page);
    await page.getByRole('button', { name: 'Scenes' }).click();
    await page.getByLabel('Scene name').fill('My ramp');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('#saved-list .name')).toHaveText('My ramp');
    await page.getByRole('button', { name: 'Dominoes' }).click();
    expect((await bodies(page)).length).toBeGreaterThan(10);
    await page.getByRole('button', { name: 'Scenes' }).click();
    await page.getByRole('button', { name: 'Open', exact: true }).click();
    expect(await bodies(page)).toEqual(before);
    // Opening a scene is undoable too.
    await page.keyboard.press('Control+z');
    expect((await bodies(page)).length).toBeGreaterThan(10);
    await page.getByRole('button', { name: 'Scenes' }).click();
    await page.getByRole('button', { name: 'Delete saved scene' }).click();
    await expect(page.locator('#saved-list')).toContainText('Nothing saved yet');
  });

  test('a scene exported to a file imports back identically; junk files are refused', async ({ page }, info) => {
    desktopOnly();
    await kind(page, 'fixed');
    await drag(page, line([-5, 4], [-2, 5]));
    const before = await bodies(page);
    await page.getByRole('button', { name: 'Scenes' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save to a file' }).click();
    const file = info.outputPath('scene.json');
    await (await download).saveAs(file);
    expect(JSON.parse(readFileSync(file, 'utf8')).schema).toBe(1);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Clear' }).click();
    await page.locator('#import-file').setInputFiles(file);
    await expect.poll(async () => (await bodies(page)).length).toBe(1);
    expect(await bodies(page)).toEqual(before);

    await page.locator('#import-file').setInputFiles({ name: 'junk.json', mimeType: 'application/json', buffer: Buffer.from('{"hello": 1}') });
    await expect(page.locator('#toast')).toContainText('not a Physics Workshop scene');
    expect(await bodies(page)).toEqual(before);
  });
});

test.describe('whole app', () => {
  test('the page is mostly drawing space and both rails collapse', async ({ page }) => {
    const box = (await page.locator('#world').boundingBox())!;
    const view = page.viewportSize()!;
    expect(box.width).toBe(view.width);
    expect(box.height).toBeGreaterThan(view.height * 0.8);
    const rail = page.locator('.rail.right');
    const x0 = (await rail.locator('.rail-body').boundingBox())!.x;
    await page.getByRole('button', { name: 'Hide or show properties' }).click();
    await expect.poll(async () => (await rail.locator('.rail-body').boundingBox())!.x).toBeGreaterThan(x0 + 100);
  });

  test('every example scene loads and runs', async ({ page }) => {
    for (const name of ['Marble zigzag', 'Car and ramp', 'Dominoes', 'Blank page']) {
      await page.getByRole('button', { name: 'Scenes' }).click();
      await page.getByRole('button', { name }).click();
      await page.getByRole('button', { name: 'Play' }).click();
      await expect.poll(() => steps(page)).toBeGreaterThan(20);
      await page.getByRole('button', { name: 'Reset' }).click();
    }
    expect(await bodies(page)).toHaveLength(0);
  });

  test('after choosing a scene, Space plays it rather than reopening the dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Scenes' }).click();
    await page.getByRole('button', { name: 'Car and ramp' }).click();
    await page.keyboard.press('Space');
    await expect(page.locator('#scenes')).not.toBeVisible();
    await expect.poll(() => steps(page)).toBeGreaterThan(10);
    // The motorised car drives off to the right.
    await expect.poll(async () => (await state(page, 'e-chassis')).x, { timeout: 10000 }).toBeGreaterThan(-3);
  });

  test('the domino example really is a chain reaction', async ({ page }) => {
    await page.getByRole('button', { name: 'Scenes' }).click();
    await page.getByRole('button', { name: 'Dominoes' }).click();
    await page.locator('#speed').selectOption('2');
    await page.getByRole('button', { name: 'Play' }).click();
    // The last domino only falls if every one before it did.
    await expect
      .poll(() => page.evaluate(() => Math.abs((window.__workshop.sim.state('e14') as unknown as { angle: number }).angle)), { timeout: 20000 })
      .toBeGreaterThan(0.8);
  });

  test('200 objects stay responsive', async ({ page }) => {
    const many: Body[] = Array.from({ length: 200 }, (_, i) => ({
      id: `m${i}`,
      kind: 'dynamic',
      material: ['wood', 'rubber', 'steel', 'ice'][i % 4]!,
      shapes: [i % 2 ? { type: 'circle', r: 0.22 } : { type: 'box', hw: 0.25, hh: 0.2 }],
      pose: { x: -6 + (i % 20) * 0.62, y: 1 + Math.floor(i / 20) * 0.8, angle: 0 },
    }));
    await setScene(page, many);
    await page.getByRole('button', { name: 'Play' }).click();
    const fps = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let frames = 0;
          const t0 = performance.now();
          const tick = () => {
            frames++;
            if (performance.now() - t0 < 2000) requestAnimationFrame(tick);
            else resolve(frames / 2);
          };
          requestAnimationFrame(tick);
        }),
    );
    // Generous floor: automated test machines draw without a graphics card.
    expect(fps).toBeGreaterThan(20);
    expect(await steps(page)).toBeGreaterThan(60);
  });
});

test.describe('touch', () => {
  test.beforeEach(() => test.skip(test.info().project.name !== 'tablet-touch', 'touch only'));

  const touch = (page: Page, events: [string, number, number, number][]) =>
    page.locator('#world').evaluate((el, evs) => {
      const r = el.getBoundingClientRect();
      el.setPointerCapture = () => {};
      for (const [type, id, x, y] of evs) {
        el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: r.left + x, clientY: r.top + y, bubbles: true, isPrimary: id === 1, button: 0 }));
      }
    }, events);

  test('one finger draws', async ({ page }) => {
    const path: [string, number, number, number][] = [['pointerdown', 1, 300, 300]];
    for (let i = 1; i <= 20; i++) path.push(['pointermove', 1, 300 + i * 15, 300 + i * 4]);
    path.push(['pointerup', 1, 600, 380]);
    await touch(page, path);
    const made = await bodies(page);
    expect(made).toHaveLength(1);
    const want = await page.evaluate(() => window.__workshop.camera.screenToWorld(300, 300));
    const first = made[0]!.shapes[0]!.points![0]!;
    expect(first[0] + made[0]!.pose.x).toBeCloseTo(want[0], 3);
    expect(first[1] + made[0]!.pose.y).toBeCloseTo(want[1], 3);
  });

  test('two fingers move and zoom the page without leaving a stray mark', async ({ page }) => {
    const zoom0 = await page.evaluate(() => window.__workshop.camera.zoom);
    await touch(page, [
      ['pointerdown', 1, 400, 300],
      ['pointermove', 1, 405, 300],
      ['pointermove', 1, 410, 300],
      ['pointerdown', 2, 510, 300],
      ['pointermove', 1, 360, 300],
      ['pointermove', 2, 560, 300],
      ['pointerup', 1, 360, 300],
      ['pointermove', 2, 600, 340],
      ['pointerup', 2, 600, 340],
    ]);
    expect(await page.evaluate(() => window.__workshop.camera.zoom)).toBeCloseTo(zoom0 * 2, 1);
    expect(await bodies(page)).toHaveLength(0);
  });
});
