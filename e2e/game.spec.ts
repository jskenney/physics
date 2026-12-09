import { expect, test, type Page } from '@playwright/test';

type Vec = [number, number];
interface Game {
  camera: { worldToScreen(x: number, y: number): Vec };
  sim: { playing: boolean; steps: number; state(id: string): { x: number; y: number } | undefined };
  store: { joint: string | null; selection: Set<string>; doc: { bodies: { id: string; kind: string; material: string; locked?: boolean; pose: { x: number; y: number } }[]; joints: { id: string; type: string; a: string; b: string | null; anchor: Vec; anchorB?: Vec; locked?: boolean; params?: { motor?: boolean; motorSpeed?: number; stiffness?: number } }[]; automation?: { id: string; locked?: boolean }[] } };
  sound: { played: Record<string, number> };
  progress(): { levels: Record<string, { solved: number; bestPieces: number }>; unaided: string[]; achievements: Record<string, number> };
}
const game = (page: Page) => page.evaluateHandle(() => (window as unknown as { __workshop: Game }).__workshop);
const mine = async (page: Page) => (await game(page)).evaluate((g) => g.store.doc.bodies.filter((b) => !b.locked));
const parts = async (page: Page) => (await game(page)).evaluate((g) => g.store.doc.joints.filter((j) => !j.locked));
const KEY = 'physics-workshop:v1:progress';
const LEVELS = ['w1-01', 'w1-02', 'w1-03', 'w1-04', 'w1-05', 'w1-06', 'w1-07', 'w1-08', 'w1-09', 'w1-10', 'w2-01', 'w2-02', 'w2-03', 'w2-04', 'w2-05', 'w2-06', 'w2-07', 'w2-08', 'w3-01', 'w3-02', 'w3-03', 'w3-04', 'w3-05', 'w3-06', 'w4-01', 'w4-02', 'w4-03', 'w4-04', 'w4-05', 'w5-01', 'w5-02', 'w5-03', 'w5-04', 'w5-05', 'w6-01', 'w6-02', 'w6-03', 'w6-04', 'w6-05', 'w7-01', 'w7-02', 'w7-03', 'w7-04', 'w7-05', 'w7-06', 'w7-07', 'w8-01', 'w8-02', 'w8-03', 'w8-04', 'w8-05'];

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
  for (const [item, hash] of [['sandbox', '#/sandbox'], ['marbles', '#/marbles'], ['inventor', '#/inventor'], ['notebook', '#/notebook'], ['settings', '#/settings'], ['adventure', '#/map']] as const) {
    await open(page);
    await page.locator(`[data-menu="${item}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
  }
  await expect(page.locator('a.node')).toHaveCount(1);
  await expect(page.locator('.node.locked')).toHaveCount(50);
  await expect(page.locator('h3.world')).toHaveText(['World 1: Doodle Meadows', 'World 2: Tinker Town', 'World 3: Bridgewood Valley', 'World 4: Contraption Factory', 'World 5: Splashwater Islands', 'World 6: Skybound Kingdom', 'World 7: Cosmic Sketchbook', 'World 8: Grand Inventor’s Laboratory']);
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
  await expect(page.locator('#win-stats')).toContainText('1 piece');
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
  // First Mark and Less Is More for certain; Quick Thinker too if the ball got there inside three seconds.
  await expect(page.locator('.badge.earned').first()).toBeVisible();
  expect(await page.locator('.badge.earned').count()).toBeGreaterThanOrEqual(2);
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
    // Something has been put there: drawings, parts, or (in the last world) rules.
    const written = await (await game(page)).evaluate((g) => (g.store.doc.automation ?? []).filter((r) => !r.locked).length);
    expect((await mine(page)).length + (await parts(page)).length + written).toBeGreaterThan(0);
    await page.locator('#speed').selectOption('2');
    await page.locator('#play').click();
    await expect(solvedCard(page)).toBeVisible({ timeout: 30_000 });
    const next = page.locator('#win-next');
    if (id === 'w8-05') await expect(next).toBeHidden();
    else {
      await next.click();
      await expect(page).toHaveURL(new RegExp(`#/level/${LEVELS[LEVELS.indexOf(id) + 1]}$`));
      await expect(solvedCard(page)).toBeHidden();
      expect(await mine(page)).toHaveLength(0);
      expect(await parts(page)).toHaveLength(0);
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
  await expect(page.locator('[data-material]:visible')).toHaveCount(8);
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
  await expect(page.locator('[data-tool]:visible')).toHaveCount(16);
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

test.describe('parts', () => {
  const state = async (page: Page, id: string) => (await game(page)).evaluate((g, i) => g.sim.state(i)!, id);
  const runFor = (page: Page, n: number) => page.waitForFunction((k) => (window as unknown as { __workshop: Game }).__workshop.sim.steps > k, n);
  const click = async (page: Page, p: Vec) => dragWorld(page, [p, p]);
  /** A new player's sandbox: an empty page with the ground along y = 0. */
  async function sandbox(page: Page) {
    await open(page, '#/sandbox');
  }
  async function drawCar(page: Page) {
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[-1.3, 0.6], [1.3, 1.1]]);
    await page.locator('[data-tool="wheel"]').click();
    await dragWorld(page, [[-0.85, 0.6], [-0.4, 0.6]]);
    await dragWorld(page, [[0.85, 0.6], [1.3, 0.6]]);
  }

  test('wheels pin themselves to what they are drawn on, and a motor makes a car drive', async ({ page }) => {
    desktopOnly();
    await sandbox(page);
    await expect(page.locator('[data-tool]:visible')).toHaveCount(16);
    await drawCar(page);
    const made = await mine(page);
    expect(made).toHaveLength(3);
    const joints = await parts(page);
    expect(joints).toHaveLength(2);
    expect(joints.map((j) => j.type)).toEqual(['revolute', 'revolute']);
    expect(joints.every((j) => j.b === made[0]!.id)).toBe(true);
    // A wheel drawn on nothing is just a loose circle.
    await dragWorld(page, [[6, 6], [6.4, 6]]);
    expect(await parts(page)).toHaveLength(2);
    await page.locator('[data-act="undo"]').click();

    // Without a motor the car just sits there.
    await page.locator('#play').click();
    await runFor(page, 90);
    expect(Math.abs((await state(page, made[0]!.id)).x)).toBeLessThan(0.5);
    await page.locator('[data-act="reset"]').click();

    await page.locator('[data-tool="motor"]').click();
    await click(page, [-0.85, 0.6]);
    await click(page, [0.85, 0.6]);
    const motors = await parts(page);
    expect(motors).toHaveLength(2);
    expect(motors.every((j) => j.params?.motor === true)).toBe(true);
    await page.locator('#play').click();
    await runFor(page, 150);
    expect((await state(page, made[0]!.id)).x).toBeGreaterThan(1.5);
  });

  test('a pin lets a plank swing, glue holds it still, and neither sticks to thin air', async ({ page }) => {
    desktopOnly();
    await sandbox(page);
    await page.locator('[data-tool="pin"]').click();
    await click(page, [0, 6]);
    expect(await parts(page)).toHaveLength(0);
    await expect(page.locator('#toast')).toContainText('Click on a drawing');

    await page.locator('[data-tool="line"]').click();
    await dragWorld(page, [[-6, 6], [-3, 6]]);
    await dragWorld(page, [[3, 6], [6, 6]]);
    const [swing, shelf] = await mine(page);
    await page.locator('[data-tool="pin"]').click();
    await click(page, [-5.9, 6]);
    await page.locator('[data-tool="weld"]').click();
    await click(page, [3.1, 6]);
    expect((await parts(page)).map((j) => [j.type, j.a, j.b])).toEqual([['revolute', swing!.id, null], ['weld', shelf!.id, null]]);
    await page.locator('#play').click();
    await runFor(page, 35);
    const s = await state(page, swing!.id);
    expect(s.y).toBeLessThan(5.7);
    expect(Math.hypot(s.x + 5.9, s.y - 6)).toBeLessThan(1.8);
    await runFor(page, 100);
    const g = await state(page, shelf!.id);
    expect(Math.hypot(g.x - 4.5, g.y - 6)).toBeLessThan(0.15);
    // Parts are fitted to the construction as built, not to a moving machine.
    await page.locator('[data-tool="pin"]').click();
    await click(page, [4.5, 6]);
    await expect(page.locator('#toast')).toContainText('Press Reset');
    expect(await parts(page)).toHaveLength(2);
  });

  test('a rope keeps a ball within reach and a spring lets it hang', async ({ page }) => {
    desktopOnly();
    await sandbox(page);
    await page.locator('[data-tool="circle"]').click();
    await dragWorld(page, [[-4, 6], [-3.6, 6]]);
    await dragWorld(page, [[4, 6], [4.4, 6]]);
    const [roped, sprung] = await mine(page);
    await page.locator('[data-tool="rope"]').click();
    await dragWorld(page, [[-4, 6], [-2, 8]]);
    await page.locator('[data-tool="spring"]').click();
    await dragWorld(page, [[4, 8.5], [4, 6]]); // drawn from the page to the ball: either direction works
    const made = await parts(page);
    expect(made.map((j) => [j.type, j.a, j.b])).toEqual([['rope', roped!.id, null], ['spring', sprung!.id, null]]);
    // Too short to be anything.
    await dragWorld(page, [[0, 6], [0.05, 6]]);
    expect(await parts(page)).toHaveLength(2);
    await page.locator('#play').click();
    await runFor(page, 240);
    const r = await state(page, roped!.id);
    expect(Math.hypot(r.x + 2, r.y - 8)).toBeLessThan(2.95);
    expect(r.y).toBeLessThan(6);
    expect((await state(page, sprung!.id)).y).toBeGreaterThan(5);
  });

  test('a machine moves, copies and deletes as one piece; a part can be selected, changed and removed', async ({ page }) => {
    desktopOnly();
    await sandbox(page);
    await drawCar(page);
    await page.locator('[data-tool="select"]').click();
    await click(page, [0, 0.9]);
    expect(await (await game(page)).evaluate((g) => g.store.selection.size)).toBe(3);
    await dragWorld(page, [[0, 0.9], [1, 2.9]]);
    const moved = await parts(page);
    expect(moved[0]!.anchor[0]).toBeCloseTo(0.15, 1);
    expect(moved[0]!.anchor[1]).toBeCloseTo(2.6, 1);
    await page.keyboard.press('Control+d');
    expect(await mine(page)).toHaveLength(6);
    expect(await parts(page)).toHaveLength(4);
    await page.keyboard.press('Delete');
    expect(await mine(page)).toHaveLength(3);
    expect(await parts(page)).toHaveLength(2);

    // Click a wheel's hub: that selects the pin, not the wheel.
    await click(page, moved[0]!.anchor);
    await expect(page.locator('#panel-title')).toHaveText('Selected: Pin');
    await page.locator('[data-motor="ccw"]').click();
    await expect(page.locator('#panel-title')).toHaveText('Selected: Motor');
    await page.locator('[data-speed="10"]').click();
    expect((await parts(page))[0]!.params).toMatchObject({ motor: true, motorSpeed: 10 });
    await page.locator('[data-motor="cw"]').click();
    expect((await parts(page))[0]!.params!.motorSpeed).toBe(-10);
    await page.locator('[data-motor="off"]').click();
    expect((await parts(page))[0]!.params!.motor).toBe(false);
    await page.locator('[data-act="deletePart"]').click();
    expect(await parts(page)).toHaveLength(1);
    expect(await mine(page)).toHaveLength(3);
    await page.locator('[data-act="undo"]').click();
    expect(await parts(page)).toHaveLength(2);

    // The eraser takes a part before the drawing under it.
    await page.locator('[data-tool="eraser"]').click();
    await click(page, moved[1]!.anchor);
    expect(await parts(page)).toHaveLength(1);
    expect(await mine(page)).toHaveLength(3);
    // Parts are saved with the page.
    await page.waitForTimeout(500);
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
    expect(await parts(page)).toHaveLength(1);
  });

  test('ready-made machines can be added to the sandbox and run', async ({ page }) => {
    await sandbox(page);
    for (const id of ['car', 'seesaw', 'pendulum', 'catapult', 'fan']) {
      await page.locator('[data-act="scenes"]').click();
      await page.locator(`[data-blueprint="${id}"]`).click();
    }
    expect((await mine(page)).length).toBe(3 + 3 + 2 + 5 + 1);
    expect((await parts(page)).length).toBe(2 + 1 + 2 + 2 + 1);
    await page.locator('[data-act="undo"]').click();
    expect((await mine(page)).length).toBe(13);
    await page.locator('#play').click();
    await runFor(page, 120);
    for (const b of await mine(page)) {
      const s = await state(page, b.id);
      expect(Number.isFinite(s.x + s.y)).toBe(true);
    }
  });

  test('putting wheels on the crate solves Wheels On', async ({ page }) => {
    desktopOnly();
    await withSolved(page, LEVELS.slice(0, 10));
    await open(page, '#/level/w2-01');
    await expect(page.locator('#title')).toHaveText('11. Wheels On');
    await expect(page.locator('[data-tool]:visible')).toHaveCount(9);
    await page.locator('[data-tool="wheel"]').click();
    await dragWorld(page, [[-9.48, 2.86], [-9.16, 2.86]]);
    await dragWorld(page, [[-8.49, 2.68], [-8.17, 2.68]]);
    expect((await parts(page)).map((j) => j.b)).toEqual(['crate', 'crate']);
    await page.locator('#speed').selectOption('2');
    await page.locator('#play').click();
    await expect(solvedCard(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#win-stats')).toContainText('4 pieces');
    // The wheels and their pins are still there after leaving and coming back.
    await page.locator('#win-map').click();
    await page.locator('[data-level="w2-01"]').click();
    await expect(page.locator('#title')).toHaveText('11. Wheels On');
    await expect(page.locator('#screen')).toBeHidden();
    expect(await parts(page)).toHaveLength(2);
    expect(await mine(page)).toHaveLength(2);
  });
});
