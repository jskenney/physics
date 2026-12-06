import { expect, test, type Page } from '@playwright/test';

type Vec = [number, number];
interface Game {
  camera: { worldToScreen(x: number, y: number): Vec };
  sim: { playing: boolean; live: boolean; stepOnce(): void; reset(): void; state(id: string): { x: number; y: number } | undefined; broken: Map<string, { id: string }[]> };
  store: { doc: { bodies: { id: string; kind: string; material: string; locked?: boolean; pose: { x: number; y: number } }[]; joints: { id: string; locked?: boolean }[] }; commit(doc: unknown): boolean };
  sound: { played: Record<string, number> };
  judge(): { failed: { body: string; why: string } | null; complete: boolean };
  progress(): { levels: Record<string, unknown>; inventions: string[]; achievements: Record<string, number> };
}
const game = (page: Page) => page.evaluateHandle(() => (window as unknown as { __workshop: Game }).__workshop);
const SETS = [
  { id: 'engineering', name: 'Engineering Challenges', noun: 'Challenge', back: 'Challenges', ids: ['eng-01', 'eng-02', 'eng-03', 'eng-04'] },
  { id: 'rescue', name: 'Rescue Missions', noun: 'Mission', back: 'Missions', ids: ['res-01', 'res-02', 'res-03'] },
];

async function open(page: Page, hash = '') {
  await page.goto(`./${hash}`);
  await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
}
async function dragWorld(page: Page, pts: Vec[]) {
  const box = (await page.locator('#world').boundingBox())!;
  const screen = await (await game(page)).evaluate((g, all) => all.map(([x, y]) => g.camera.worldToScreen(x, y)), pts);
  await page.mouse.move(box.x + screen[0]![0], box.y + screen[0]![1]);
  await page.mouse.down();
  for (const [x, y] of screen.slice(1)) await page.mouse.move(box.x + x, box.y + y, { steps: 4 });
  await page.mouse.up();
}
const runFor = async (page: Page, steps: number) => (await game(page)).evaluate((g, n) => { for (let i = 0; i < n; i++) g.sim.stepOnce(); }, steps);
const mine = async (page: Page) => (await game(page)).evaluate((g) => g.store.doc.bodies.filter((b) => !b.locked).map((b) => ({ id: b.id, x: b.pose.x, y: b.pose.y })));
const desktopOnly = () => test.skip(test.info().project.name !== 'desktop', 'mouse test');
const seed = async (page: Page, inventions: string[]) => {
  await open(page);
  await page.evaluate((done) => localStorage.setItem('physics-workshop:v1:progress', JSON.stringify({ levels: {}, unaided: [], achievements: {}, drawn: 0, parts: 0, inventions: done, marbles: 0 })), inventions);
  await page.reload();
};
/** Press Play, then run ahead without waiting for the clock. */
async function play(page: Page, seconds: number) {
  await page.locator('#play').click();
  await page.locator('#play').click();
  await runFor(page, 60 * seconds);
}
async function workedExample(page: Page) {
  await page.locator('#hint-button').click();
  await page.locator('#hint-more').click();
  await page.locator('#hint-more').click();
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  (page as unknown as { errors: string[] }).errors = errors;
});
test.afterEach(async ({ page }) => {
  expect((page as unknown as { errors: string[] }).errors).toEqual([]);
});

for (const set of SETS) {
  test.describe(set.name, () => {
    test('is on the menu, lists everything as open, and sends a wrong address back to its list', async ({ page }) => {
      await open(page);
      const entry = page.locator(`[data-menu="${set.id}"]`);
      await expect(entry).toContainText(set.name);
      await expect(entry.locator('small')).toHaveText(`0 of ${set.ids.length} ${set.noun.toLowerCase()}s done`);
      // The menu still fits on the page without scrolling sideways.
      expect(await page.evaluate(() => document.querySelector('#screen')!.scrollWidth <= document.querySelector('#screen')!.clientWidth)).toBe(true);
      await entry.click();
      await expect(page.locator('.screen-head h2')).toHaveText(set.name);
      await expect(page.locator('a.node')).toHaveCount(set.ids.length);
      await expect(page.locator('a.node .node-state:last-child')).toHaveText(set.ids.map(() => 'Open'));
      if (set.id === 'engineering') await expect(page.locator('[data-prompt="eng-01"]')).toContainText('Up to 4 pieces');
      await expect(page.locator('[data-template]')).toHaveCount(0);
      await open(page, `#/${set.id}/nonsense`);
      await expect(page).toHaveURL(new RegExp(`#/${set.id}$`));
    });

    for (const id of set.ids) {
      test(`${id} does not finish itself, and its worked example finishes it`, async ({ page }) => {
        await open(page, `#/${set.id}/${id}`);
        await expect(page.locator('#title')).toContainText(`${set.noun} ${set.ids.indexOf(id) + 1}:`);
        await expect(page.locator('#back-label')).toHaveText(set.back);
        await expect(page.locator('#goal')).toBeVisible();
        await expect(page.locator('[data-act="machines"]')).toBeHidden();
        await expect(page.locator('[data-act="scenes"]')).toBeHidden();
        if (set.id === 'engineering') await expect(page.locator('#pieces')).toContainText('Pieces: 0 of');
        else await expect(page.locator('#pieces')).toBeHidden();
        await play(page, 12);
        await expect(page.locator('#win')).toBeHidden();
        await page.locator('[data-act="reset"]').click();
        await expect(page.locator('#fail')).toBeHidden();

        await workedExample(page);
        await play(page, 25);
        await expect(page.locator('#win')).toBeVisible();
        await expect(page.locator('#fail')).toBeHidden();
        await expect(page.locator('#win-map')).toHaveText(set.back);
        const p = await (await game(page)).evaluate((g) => g.progress());
        expect(p.inventions).toEqual([id]);
        expect(Object.keys(p.levels)).toEqual([]);
        const next = page.locator('#win-next');
        if (id === set.ids[set.ids.length - 1]) await expect(next).toBeHidden();
        else {
          await expect(next).toHaveText(`Next ${set.noun.toLowerCase()}`);
          await next.click();
          await expect(page).toHaveURL(new RegExp(`#/${set.id}/${set.ids[set.ids.indexOf(id) + 1]}$`));
        }
        await open(page, `#/${set.id}`);
        await expect(page.locator(`[data-prompt="${id}"] .node-state:last-child`)).toHaveText('★ Done');
      });
    }

    test('finishing the last one earns the notebook entry, and erasing progress clears the set', async ({ page }) => {
      await seed(page, set.ids.slice(0, -1));
      await open(page, `#/${set.id}/${set.ids[set.ids.length - 1]}`);
      await workedExample(page);
      await play(page, 25);
      await expect(page.locator('#win-fresh')).toContainText(set.id === 'engineering' ? 'Chief Engineer' : 'Animal Rescuer');
      await open(page);
      await expect(page.locator(`[data-menu="${set.id}"] small`)).toContainText(`${set.ids.length} of ${set.ids.length}`);
      await open(page, '#/settings');
      await page.locator('[data-erase]').click();
      await page.locator('[data-erase]').click();
      await open(page);
      await expect(page.locator(`[data-menu="${set.id}"] small`)).toContainText(`0 of ${set.ids.length}`);
      // The worked example left on the page went with the progress.
      await open(page, `#/${set.id}/${set.ids[set.ids.length - 1]}`);
      expect(await mine(page)).toEqual([]);
    });
  });
}

test.describe('challenge rules while building', () => {
  test('a piece too many is refused, the count is shown, and erasing makes room again', async ({ page }) => {
    desktopOnly();
    await open(page, '#/engineering/eng-01');
    await page.locator('[data-tool="rect"]').click();
    for (let i = 0; i < 4; i++) await dragWorld(page, [[-6 + i * 3, 0.2], [-4 + i * 3, 1.6]]);
    expect((await mine(page)).length).toBe(4);
    await expect(page.locator('#pieces')).toHaveText('Pieces: 4 of 4');
    await expect(page.locator('#pieces')).toHaveClass(/full/);
    const placed = await (await game(page)).evaluate((g) => g.sound.played.place ?? 0);
    await dragWorld(page, [[6, 3], [8, 4.4]]);
    expect((await mine(page)).length).toBe(4);
    await expect(page.locator('#toast')).toContainText('Only 4 pieces are allowed here');
    // Nothing was made, so no "placed" sound and nothing to undo beyond the four.
    expect(await (await game(page)).evaluate((g) => g.sound.played.place ?? 0)).toBe(placed);
    // Glue is a piece too.
    await page.locator('[data-tool="weld"]').click();
    await dragWorld(page, [[-5, 0.9], [-5, 0.9]]);
    expect(await (await game(page)).evaluate((g) => g.store.doc.joints.filter((j) => !j.locked).length)).toBe(0);
    await page.locator('[data-act="undo"]').click();
    await expect(page.locator('#pieces')).toHaveText('Pieces: 3 of 4');
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[6, 3], [8, 4.4]]);
    expect((await mine(page)).length).toBe(4);
  });

  test('building is only allowed inside the dashed box, and a piece dragged out of it goes back', async ({ page }) => {
    desktopOnly();
    await open(page, '#/engineering/eng-04');
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[2, 1], [4, 2]]);
    expect(await mine(page)).toEqual([]);
    await expect(page.locator('#toast')).toContainText('Build inside the dashed box');
    await dragWorld(page, [[-17, 1], [-15, 2]]);
    const made = await mine(page);
    expect(made.length).toBe(1);
    await expect(page.locator('#pieces')).toHaveText('Pieces: 1 of 6');
    await page.locator('[data-tool="select"]').click();
    await dragWorld(page, [[-16, 1.5], [-12, 3], [-2, 4]]);
    expect(await mine(page)).toEqual(made);
    // A move that stays inside is kept.
    await dragWorld(page, [[-16, 1.5], [-15, 2], [-14, 3]]);
    const moved = await mine(page);
    expect(moved[0]!.x).toBeCloseTo(made[0]!.x + 2, 0);
    expect(moved[0]!.y).toBeCloseTo(made[0]!.y + 1.5, 0);
  });
});

test.describe('gentle arrivals and things that break', () => {
  test('a rescue that goes wrong says why, makes its sound, cannot be won, and Reset clears it', async ({ page }) => {
    await open(page, '#/rescue/res-01');
    await play(page, 12);
    await expect(page.locator('#fail')).toBeVisible();
    await expect(page.locator('#fail-text')).toHaveText('The hedgehog took too hard a bump. Press Reset and try something gentler.');
    await expect(page.locator('#fail')).toHaveAttribute('role', 'alert');
    const g = await game(page);
    expect(await g.evaluate((w) => w.judge().failed)).toMatchObject({ body: 'hedgehog', why: 'bumped' });
    expect(await g.evaluate((w) => w.sound.played.oops)).toBe(1);
    await runFor(page, 60 * 10);
    await expect(page.locator('#win')).toBeHidden();
    expect(await g.evaluate((w) => w.progress().inventions)).toEqual([]);
    await page.locator('[data-act="failReset"]').click();
    await expect(page.locator('#fail')).toBeHidden();
    await expect(page.locator('#mode')).toHaveText('Building');
    expect(await g.evaluate((w) => w.judge().failed)).toBeNull();
  });

  test('the box of eggs breaks on a hard landing: the pieces are on the page and the attempt has failed', async ({ page }) => {
    await open(page, '#/engineering/eng-02');
    await play(page, 6);
    const g = await game(page);
    expect(await g.evaluate((w) => w.sim.state('eggs'))).toBeUndefined();
    expect(await g.evaluate((w) => w.sim.broken.get('eggs')!.length)).toBeGreaterThanOrEqual(2);
    expect(await g.evaluate((w) => w.sound.played.crack)).toBe(1);
    await expect(page.locator('#fail-text')).toHaveText('The eggs broke. Press Reset and try another way.');
    await page.locator('[data-act="reset"]').click();
    expect(await g.evaluate((w) => w.sim.broken.size)).toBe(0);
    await expect(page.locator('#fail')).toBeHidden();
  });

  test('glass and cardboard are in the sandbox; a pane of glass drawn up high shatters when it lands and Reset mends it', async ({ page }) => {
    desktopOnly();
    await open(page, '#/sandbox');
    await expect(page.locator('[data-material="glass"]')).toBeVisible();
    await expect(page.locator('[data-material="cardboard"]')).toBeVisible();
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await page.locator('[data-kind="fixed"]').click();
    await page.locator('[data-tool="rect"]').click();
    const cam = await (await game(page)).evaluate((g) => (g.camera as unknown as { x: number; y: number }));
    const x = cam.x;
    const y = cam.y;
    await dragWorld(page, [[x - 4, y - 4], [x + 4, y - 3.4]]);
    await page.locator('[data-kind="dynamic"]').click();
    await page.locator('[data-material="glass"]').click();
    await dragWorld(page, [[x - 1, y + 3], [x + 1, y + 3.6]]);
    const all = await mine(page);
    expect(all.length).toBe(2);
    const pane = all[1]!.id;
    await play(page, 4);
    const g = await game(page);
    expect(await g.evaluate((w, id) => w.sim.broken.get(id)?.length ?? 0, pane)).toBeGreaterThanOrEqual(2);
    expect(await g.evaluate((w) => w.sound.played.crack)).toBe(1);
    // The drawing itself is untouched: breaking belongs to the run, not to the construction.
    expect((await mine(page)).length).toBe(2);
    await page.locator('[data-act="reset"]').click();
    expect(await g.evaluate((w) => w.sim.broken.size)).toBe(0);
    await expect(page.locator('#fail')).toBeHidden();
  });
});
