import { expect, test, type Page } from '@playwright/test';

type Vec = [number, number];
interface Game {
  camera: { worldToScreen(x: number, y: number): Vec };
  sim: { playing: boolean; steps: number; state(id: string): { x: number; y: number } | undefined };
  store: { doc: { bodies: { id: string; kind: string; material: string; locked?: boolean }[] } };
  sound: { played: Record<string, number> };
  progress(): { levels: Record<string, { solved: number; bestPieces: number }>; unaided: string[]; achievements: Record<string, number> };
}
const game = (page: Page) => page.evaluateHandle(() => (window as unknown as { __workshop: Game }).__workshop);
const mine = async (page: Page) => (await game(page)).evaluate((g) => g.store.doc.bodies.filter((b) => !b.locked));
const KEY = 'physics-workshop:v1:progress';
const LEVELS = ['w1-01', 'w1-02', 'w1-03', 'w1-04', 'w1-05', 'w1-06', 'w1-07', 'w1-08', 'w1-09', 'w1-10'];

async function open(page: Page, hash = '') {
  await page.goto(`./${hash}`);
  await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
}
/** Start with some puzzles already solved. */
async function withSolved(page: Page, ids: string[]) {
  await open(page);
  await page.evaluate(
    ([key, list]) => localStorage.setItem(key as string, JSON.stringify({ levels: Object.fromEntries((list as string[]).map((id) => [id, { solved: 1, bestPieces: 2, bestTime: 9 }])), unaided: [], achievements: {}, drawn: 0 })),
    [KEY, ids] as const,
  );
  await page.reload();
}
async function dragWorld(page: Page, pts: Vec[]) {
  const box = (await page.locator('#world').boundingBox())!;
  const screen = await (await game(page)).evaluate((g, all) => all.map(([x, y]) => g.camera.worldToScreen(x, y)), pts);
  await page.mouse.move(box.x + screen[0]![0], box.y + screen[0]![1]);
  await page.mouse.down();
  for (const [x, y] of screen.slice(1)) await page.mouse.move(box.x + x, box.y + y, { steps: 4 });
  await page.mouse.up();
}
const solvedCard = (page: Page) => page.locator('#win');
const desktopOnly = () => test.skip(test.info().project.name !== 'desktop', 'mouse test');

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  (page as unknown as { errors: string[] }).errors = errors;
});
test.afterEach(async ({ page }) => {
  expect((page as unknown as { errors: string[] }).errors).toEqual([]);
});

test('the menu leads to every mode, and a new player has only the first puzzle open', async ({ page }) => {
  await open(page);
  await expect(page.locator('.logo')).toHaveText('Physics Workshop');
  await expect(page.locator('[data-menu="continue"]')).toHaveCount(0);
  for (const [item, hash] of [['sandbox', '#/sandbox'], ['notebook', '#/notebook'], ['settings', '#/settings'], ['adventure', '#/map']] as const) {
    await open(page);
    await page.locator(`[data-menu="${item}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
  }
  await expect(page.locator('a.node')).toHaveCount(1);
  await expect(page.locator('.node.locked')).toHaveCount(9);
  // A locked puzzle cannot be opened by typing its address either.
  await open(page, '#/level/w1-07');
  await expect(page).toHaveURL(/#\/map$/);
  await open(page, '#/level/nonsense');
  await expect(page).toHaveURL(/#\/map$/);
});

test('a puzzle does not solve itself', async ({ page }) => {
  await open(page, '#/level/w1-01');
  await page.locator('#speed').selectOption('2');
  await page.locator('#play').click();
  await page.waitForFunction(() => (window as unknown as { __workshop: Game }).__workshop.sim.steps > 400);
  await expect(solvedCard(page)).toBeHidden();
  expect((await (await game(page)).evaluate((g) => g.progress().levels))['w1-01']).toBeUndefined();
});

test('drawing a solution solves the puzzle, records it, and opens the next two', async ({ page }) => {
  desktopOnly();
  await open(page, '#/level/w1-01');
  await expect(page.locator('#title')).toHaveText('1. First Mark');
  await expect(page.locator('#goal')).toHaveText('Get the ball to the star.');
  // Only what the puzzle allows is offered: wood, and no fixed or decoration objects.
  await expect(page.locator('[data-material]:visible')).toHaveCount(1);
  await expect(page.locator('[data-kind]:visible')).toHaveCount(0);
  await expect(page.locator('[data-act="scenes"]')).toBeHidden();

  await page.locator('[data-tool="circle"]').click();
  await dragWorld(page, [[-4.15, 5.6], [-3.7, 5.6]]);
  const drawn = await mine(page);
  expect(drawn).toHaveLength(1);
  expect(drawn[0]).toMatchObject({ kind: 'dynamic', material: 'wood' });

  await page.locator('#play').click();
  await expect(solvedCard(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#win-stats')).toContainText('1 drawing');
  await expect(page.locator('#win-fresh')).toContainText('First Mark');
  const g = await game(page);
  const p = await g.evaluate((x) => x.progress());
  expect(p.levels['w1-01']).toMatchObject({ solved: 1, bestPieces: 1 });
  expect(p.unaided).toEqual(['w1-01']);
  expect(Object.keys(p.achievements)).toEqual(expect.arrayContaining(['first-mark', 'less-is-more']));
  const sounds = await g.evaluate((x) => x.sound.played);
  expect(sounds.place).toBe(1);
  expect(sounds.star).toBe(1);
  expect(sounds.win).toBe(1);

  // Reset clears the celebration but not the construction or the record.
  await page.locator('[data-act="reset"]').click();
  await expect(solvedCard(page)).toBeHidden();
  expect(await mine(page)).toHaveLength(1);

  await page.locator('#back').click();
  await expect(page.locator('a.node')).toHaveCount(3);
  await expect(page.locator('a.node.solved')).toHaveCount(1);
  // Progress and the construction both survive closing the page.
  await page.reload();
  await expect(page.locator('a.node')).toHaveCount(3);
  await page.locator('[data-level="w1-01"]').click();
  await expect(page.locator('#title')).toHaveText('1. First Mark');
  await expect(page.locator('#screen')).toBeHidden();
  expect(await mine(page)).toHaveLength(1);
  await open(page);
  await expect(page.locator('[data-menu="continue"]')).toContainText('Puzzle 2');
  await page.locator('[data-menu="notebook"]').click();
  await expect(page.locator('.badge.earned')).toHaveCount(2);
  await expect(page.locator('.records tbody tr')).toHaveCount(1);
});

test('hints go from words to a sketch to a worked example, and undo brings your own work back', async ({ page }) => {
  desktopOnly();
  await open(page, '#/level/w1-01');
  await page.locator('[data-tool="rect"]').click();
  await dragWorld(page, [[-9, 4], [-8, 5]]);
  expect(await mine(page)).toHaveLength(1);
  const before = (await mine(page))[0]!.id;

  await expect(page.locator('#hint')).toBeHidden();
  await page.locator('#hint-button').click();
  await expect(page.locator('#hint-text')).toContainText('nudge');
  await expect(page.locator('#hint-more')).toHaveText('Show me a sketch');
  await page.locator('#hint-more').click();
  await expect(page.locator('#hint-text')).toContainText('dashed blue lines');
  expect(await mine(page)).toHaveLength(1); // a sketch is only a picture
  await page.locator('#hint-more').click();
  await expect(page.locator('#hint-more')).toBeHidden();
  const built = await mine(page);
  expect(built.map((b) => b.id)).not.toContain(before);

  await page.locator('[data-act="undo"]').click();
  expect((await mine(page)).map((b) => b.id)).toEqual([before]);
  await page.locator('[data-act="redo"]').click();
  await page.locator('[data-act="hintClose"]').click();
  await expect(page.locator('#hint')).toBeHidden();
  await page.locator('#play').click();
  await expect(solvedCard(page)).toBeVisible({ timeout: 20_000 });
  // Solving with help still counts as solved, just not as "without hints".
  const p = await (await game(page)).evaluate((x) => x.progress());
  expect(p.levels['w1-01']!.solved).toBe(1);
  expect(p.unaided).toEqual([]);
});

for (const id of LEVELS) {
  test(`the worked example really solves ${id} in the browser`, async ({ page }) => {
    await withSolved(page, LEVELS);
    await open(page, `#/level/${id}`);
    await page.locator('#hint-button').click();
    await page.locator('#hint-more').click();
    await page.locator('#hint-more').click();
    expect((await mine(page)).length).toBeGreaterThan(0);
    await page.locator('#speed').selectOption('2');
    await page.locator('#play').click();
    await expect(solvedCard(page)).toBeVisible({ timeout: 30_000 });
    const next = page.locator('#win-next');
    if (id === 'w1-10') await expect(next).toBeHidden();
    else {
      await next.click();
      await expect(page).toHaveURL(new RegExp(`#/level/${LEVELS[LEVELS.indexOf(id) + 1]}$`));
      await expect(solvedCard(page)).toBeHidden();
      expect(await mine(page)).toHaveLength(0);
    }
  });
}

test('the sandbox and puzzles keep their pages apart', async ({ page }) => {
  desktopOnly();
  await open(page, '#/sandbox');
  await page.locator('[data-kind="fixed"]').click();
  await page.locator('[data-material="steel"]').click();
  const sandboxBefore = (await mine(page)).length;
  await page.locator('#back').click();
  await page.locator('[data-menu="adventure"]').click();
  await page.locator('[data-level="w1-01"]').click();
  await page.locator('[data-tool="rect"]').click();
  await dragWorld(page, [[-9, 4], [-8, 5]]);
  // The sandbox was set to fixed steel, but a puzzle only makes what it allows.
  expect(await mine(page)).toEqual([expect.objectContaining({ kind: 'dynamic', material: 'wood' })]);
  await page.locator('#back').click();
  await page.locator('.screen-head a').click();
  await page.locator('[data-menu="sandbox"]').click();
  await expect(page.locator('#title')).toHaveText('Sandbox');
  await expect(page.locator('#screen')).toBeHidden();
  expect((await mine(page)).length).toBe(sandboxBefore);
  await expect(page.locator('[data-kind="fixed"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-material="steel"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-material]:visible')).toHaveCount(6);
});

test('settings: sound can be turned off, complexity changes what is on screen, and both are remembered', async ({ page }) => {
  await open(page, '#/settings');
  await page.locator('[data-sound]').click();
  await expect(page.locator('[data-sound]')).toHaveText('Sound is off');
  await page.locator(`button[data-complexity="little"]`).click();
  await expect(page.locator(`button[data-complexity="little"]`)).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.locator('[data-sound]')).toHaveText('Sound is off');
  await expect(page.locator(`button[data-complexity="little"]`)).toHaveAttribute('aria-checked', 'true');

  await open(page, '#/level/w1-01');
  await expect(page.locator('[data-tool]:visible')).toHaveCount(4);
  await expect(page.locator('[data-act="step"]')).toBeHidden();
  await page.locator('#hint-button').click();
  await page.locator('#hint-more').click();
  await page.locator('#hint-more').click();
  await page.locator('#play').click();
  await expect(solvedCard(page)).toBeVisible({ timeout: 20_000 });
  expect(await (await game(page)).evaluate((g) => g.sound.played)).toEqual({});

  await open(page, '#/settings');
  await page.locator(`button[data-complexity="master"]`).click();
  await open(page, '#/sandbox');
  await expect(page.locator('[data-tool]:visible')).toHaveCount(7);
  await expect(page.locator('#values')).toContainText('Bounce');
  await expect(page.locator('#clock')).toContainText('step');
});

test('erasing progress needs a second click and locks the puzzles again', async ({ page }) => {
  await withSolved(page, ['w1-01', 'w1-02']);
  await open(page, '#/map');
  await expect(page.locator('a.node')).toHaveCount(4);
  await open(page, '#/settings');
  await page.locator('[data-erase]').click();
  await expect(page.locator('[data-erase]')).toContainText('Really erase');
  await open(page, '#/map');
  await expect(page.locator('a.node')).toHaveCount(4);
  await open(page, '#/settings');
  await page.locator('[data-erase]').click();
  await page.locator('[data-erase]').click();
  await open(page, '#/map');
  await expect(page.locator('a.node')).toHaveCount(1);
});
