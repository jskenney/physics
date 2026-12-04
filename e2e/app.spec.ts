import { expect, test, type Page } from '@playwright/test';

interface Handle {
  camera: { x: number; y: number; zoom: number; screenToWorld(x: number, y: number): [number, number] };
  sim: { playing: boolean; steps: number; state(id: string): { x: number; y: number } | undefined };
}
declare global {
  interface Window {
    __workshop: Handle;
  }
}

const cam = (page: Page) => page.evaluate(() => ({ x: window.__workshop.camera.x, y: window.__workshop.camera.y, zoom: window.__workshop.camera.zoom }));
const marble = (page: Page) => page.evaluate(() => window.__workshop.sim.state('marble')!);

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./');
  await page.waitForFunction(() => !!window.__workshop);
  (page as unknown as { errors: string[] }).errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as unknown as { errors: string[] }).errors).toEqual([]);
});

test('the scene is drawn and fills the space between the bars', async ({ page }) => {
  const canvas = page.locator('#world');
  const box = (await canvas.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.width).toBe(view.width);
  expect(box.height).toBeGreaterThan(view.height * 0.75);
  // Not a blank canvas: more than just the paper colour is present.
  const colours = await canvas.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
    return seen.size;
  });
  expect(colours).toBeGreaterThan(5);
});

test('play runs real physics, pause holds it, reset restores the start', async ({ page }) => {
  const start = await marble(page);
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await marble(page)).x).toBeGreaterThan(start.x + 2);
  await page.getByRole('button', { name: 'Pause' }).click();
  const held = await marble(page);
  await page.waitForTimeout(200);
  expect(await marble(page)).toEqual(held);

  await page.getByRole('button', { name: 'Step' }).click();
  expect(await page.evaluate(() => window.__workshop.sim.steps)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Reset' }).click();
  expect(await marble(page)).toMatchObject({ x: start.x, y: start.y });
  await expect(page.locator('#clock')).toHaveText('0.0 s');
});

test('keyboard: space plays and pauses, R resets', async ({ page }) => {
  await page.locator('#world').hover();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__workshop.sim.steps)).toBeGreaterThan(5);
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await page.keyboard.press('r');
  expect(await page.evaluate(() => window.__workshop.sim.steps)).toBe(0);
});

test('mouse: wheel zooms about the cursor and dragging pans', async ({ page, isMobile }, info) => {
  test.skip(info.project.name !== 'desktop' || !!isMobile, 'mouse only');
  const box = (await page.locator('#world').boundingBox())!;
  const px = box.x + 300;
  const py = box.y + 200;
  const under = () => page.evaluate(([x, y]) => window.__workshop.camera.screenToWorld(x!, y!), [300, 200]);

  const before = await under();
  const zoom0 = (await cam(page)).zoom;
  await page.mouse.move(px, py);
  await page.mouse.wheel(0, -400);
  expect((await cam(page)).zoom).toBeGreaterThan(zoom0 * 1.5);
  const after = await under();
  expect(after[0]).toBeCloseTo(before[0], 6);
  expect(after[1]).toBeCloseTo(before[1], 6);

  await page.mouse.down();
  await page.mouse.move(px + 120, py + 60, { steps: 4 });
  await page.mouse.up();
  const moved = await page.evaluate(([x, y]) => window.__workshop.camera.screenToWorld(x!, y!), [420, 260]);
  expect(moved[0]).toBeCloseTo(before[0], 6);
  expect(moved[1]).toBeCloseTo(before[1], 6);
});

test('holding space while dragging pans without starting the simulation', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'mouse only');
  const box = (await page.locator('#world').boundingBox())!;
  const c0 = await cam(page);
  await page.mouse.move(box.x + 400, box.y + 300);
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(box.x + 500, box.y + 300, { steps: 3 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  expect((await cam(page)).x).toBeLessThan(c0.x);
  expect(await page.evaluate(() => window.__workshop.sim.playing)).toBe(false);
});

test('touch: two fingers pinch to zoom', async ({ page }, info) => {
  test.skip(info.project.name !== 'tablet-touch', 'touch only');
  const zoom0 = (await cam(page)).zoom;
  // Synthesize a two-finger pinch with pointer events, as a touchscreen sends them.
  await page.locator('#world').evaluate((el) => {
    const r = el.getBoundingClientRect();
    const fire = (type: string, id: number, x: number, y: number) =>
      el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: r.left + x, clientY: r.top + y, bubbles: true, isPrimary: id === 1 }));
    el.setPointerCapture = () => {};
    fire('pointerdown', 1, 400, 300);
    fire('pointerdown', 2, 500, 300);
    fire('pointermove', 1, 350, 300);
    fire('pointermove', 2, 550, 300);
    fire('pointerup', 1, 350, 300);
    fire('pointerup', 2, 550, 300);
  });
  expect((await cam(page)).zoom).toBeCloseTo(zoom0 * 2, 1);
});

test('resizing the window keeps the view centred and the canvas sharp', async ({ page }) => {
  const centre = await cam(page);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect.poll(() => page.locator('#world').evaluate((c: HTMLCanvasElement) => c.clientWidth)).toBe(900);
  const size = await page.locator('#world').evaluate((c: HTMLCanvasElement) => ({ w: c.width, cw: c.clientWidth, dpr: Math.min(devicePixelRatio, 2) }));
  expect(size.w).toBe(Math.round(size.cw * size.dpr));
  expect(await cam(page)).toEqual(centre);
});
