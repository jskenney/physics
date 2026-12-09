import { expect, test, type Page } from '@playwright/test';

/** Choose a ready-made object from the Objects page of the toolbar, or a tool from the Tools page. */
const pick = async (page: Page, what: string) => {
  await page.locator('[data-tool-tab="objects"]').click();
  await page.locator(`[data-tool="${what}"]`).click();
};
const tool = async (page: Page, what: string) => {
  await page.locator('[data-tool-tab="draw"]').click();
  await page.locator(`[data-tool="${what}"]`).click();
};

type Vec = [number, number];
interface Body { id: string; kind: string; material: string; locked?: boolean; shapes: unknown[]; pose: { x: number; y: number; angle: number }; props?: { role?: string; signal?: number; dir?: number; seconds?: number } }
interface Game {
  camera: { x: number; y: number; worldToScreen(x: number, y: number): Vec };
  sim: { time: number; stepOnce(): void; state(id: string): { x: number; y: number; vy: number } | undefined; signals(): boolean[] };
  store: { doc: { bodies: Body[]; joints: { id: string; locked?: boolean; params?: { waitFor?: number } }[]; goals: { id: string; type: string; body: string; count?: number }[]; rules: Record<string, unknown> }; selection: Set<string> };
  settings: { kind: string; material: string; role: string | null };
  sound: { played: Record<string, number> };
  progress(): { levels: Record<string, unknown>; inventions: string[]; achievements: Record<string, number> };
}
const game = (page: Page) => page.evaluateHandle(() => (window as unknown as { __workshop: Game }).__workshop);
const CHAINS = ['chain-01', 'chain-02', 'chain-03'];
const NEED = [2, 3, 5];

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
const clickWorld = (page: Page, p: Vec) => dragWorld(page, [p, p]);
const runFor = async (page: Page, steps: number) => (await game(page)).evaluate((g, n) => { for (let i = 0; i < n; i++) g.sim.stepOnce(); }, steps);
const mine = async (page: Page) => (await game(page)).evaluate((g) => g.store.doc.bodies.filter((b) => !b.locked));
const desktopOnly = () => test.skip(test.info().project.name !== 'desktop', 'mouse test');
async function play(page: Page, seconds: number) {
  await page.locator('#play').click();
  await page.locator('#play').click();
  await runFor(page, Math.round(60 * seconds));
}
async function workedExample(page: Page) {
  await page.locator('#hint-button').click();
  await page.locator('#hint-more').click();
  await page.locator('#hint-more').click();
}
/** A fresh sandbox page with a fixed shelf drawn above its ground; returns the shelf's middle and top. */
async function sandboxWithFloor(page: Page) {
  await open(page, '#/sandbox');
  if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
  await page.locator('[data-kind="fixed"]').click();
  await page.locator('[data-tool="rect"]').click();
  await dragWorld(page, [[-6, 1], [6, 1.5]]);
  return { x: 0, top: 1.5 };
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

test.describe('Chain Reaction Workshop', () => {
  test('is on the menu and lists its challenges', async ({ page }) => {
    await open(page);
    await expect(page.locator('[data-menu="chain"]')).toContainText('Chain Reaction Workshop');
    await expect(page.locator('[data-menu="chain"] small')).toHaveText('0 of 3 challenges done');
    expect(await page.evaluate(() => document.querySelector('#screen')!.scrollWidth <= document.querySelector('#screen')!.clientWidth)).toBe(true);
    await page.locator('[data-menu="chain"]').click();
    await expect(page.locator('.screen-head h2')).toHaveText('Chain Reaction Workshop');
    await expect(page.locator('a.node')).toHaveCount(3);
  });

  for (const id of CHAINS) {
    test(`${id} does not finish itself, shows the count, and its worked example finishes it`, async ({ page }) => {
      const need = NEED[CHAINS.indexOf(id)]!;
      await open(page, `#/chain/${id}`);
      await expect(page.locator('#chain')).toHaveText(`Chain: 0 of ${need}`);
      // Here fixed pieces and the special parts are on offer, but not hazards.
      await expect(page.locator('[data-kind="fixed"]')).toBeVisible();
      await expect(page.locator('#special')).toBeVisible();
      expect(await page.locator('#role option:not([hidden])').allTextContents()).toEqual(['Ordinary object', 'Still water', 'Loose water', 'Fire', 'Smoke', 'Fog']);
      await page.locator('[data-tool-tab="objects"]').click();
      expect(await page.locator('#tools-objects [data-tool]:visible').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.tool))).toEqual(['fan', 'thruster', 'launcher', 'tap', 'oneway', 'trampoline', 'conveyor', 'trapdoor', 'sensor', 'switch', 'timer', 'magnet', 'electromagnet', 'heater', 'planet']);
      await page.locator('[data-tool-tab="draw"]').click();
      await play(page, 10);
      await expect(page.locator('#win')).toBeHidden();
      await page.locator('[data-act="reset"]').click();

      await workedExample(page);
      await play(page, 25);
      await expect(page.locator('#win')).toBeVisible();
      await expect(page.locator('#chain')).toHaveText(`Chain: ${need} of ${need}`);
      await expect(page.locator('#chain')).toHaveClass(/full/);
      expect((await page.locator('#chain').getAttribute('title'))!.split(';').length).toBeGreaterThanOrEqual(need);
      expect((await (await game(page)).evaluate((g) => g.progress().inventions))).toEqual([id]);
      // Reset starts the count again.
      await page.locator('[data-act="reset"]').click();
      await expect(page.locator('#chain')).toHaveText(`Chain: 0 of ${need}`);
    });
  }

  test('finishing the last one earns the notebook entry', async ({ page }) => {
    await open(page);
    await page.evaluate(() => localStorage.setItem('physics-workshop:v1:progress', JSON.stringify({ levels: {}, unaided: [], achievements: {}, drawn: 0, parts: 0, inventions: ['chain-01', 'chain-02'], marbles: 0 })));
    await page.reload();
    await open(page, '#/chain/chain-03');
    await workedExample(page);
    await play(page, 25);
    await expect(page.locator('#win-fresh')).toContainText('One Thing Leads to Another');
  });
});

test.describe('special parts in the sandbox', () => {
  test('a launcher drawn with its arrow up throws a ball into the air, and the chain count appears', async ({ page }) => {
    desktopOnly();
    const { x, top } = await sandboxWithFloor(page);
    await expect(page.locator('#chain')).toBeHidden();
    await pick(page, 'launcher');
    await expect(page.locator('#panel-title')).toHaveText('Launcher');
    await expect(page.locator('#role-about')).toContainText('Kicks whatever touches it');
    await expect(page.locator('#role-signal')).toBeHidden();
    // A click puts one down pointing up.
    await clickWorld(page, [x, top + 0.3]);
    await tool(page, 'circle');
    await page.locator('[data-kind="dynamic"]').click();
    await dragWorld(page, [[x, top + 1.2], [x + 0.35, top + 1.2]]);
    const made = await mine(page);
    expect(made.map((b) => b.props?.role ?? null)).toEqual([null, 'launcher', null]);
    expect(made[1]!.props).toEqual({ role: 'launcher', dir: 0 });
    expect(made[1]!.pose.angle).toBeCloseTo(Math.PI / 2, 5);
    expect(made[1]!.shapes).toEqual([{ type: 'box', hw: 0.3, hh: 0.45 }]);
    const ball = made[2]!.id;
    await play(page, 1.2);
    const g = await game(page);
    expect((await g.evaluate((w, id) => w.sim.state(id)!.y, ball))).toBeGreaterThan(top + 3);
    expect(await g.evaluate((w) => w.sound.played.boing)).toBeGreaterThanOrEqual(1);
    await expect(page.locator('#chain')).toHaveText('Chain: 1');
    await expect(page.locator('#chain')).toHaveAttribute('title', /a launcher fired/);
  });

  test('a timer opens a trapdoor on the same signal: nothing moves before its time, then it falls, and Reset puts it back', async ({ page }) => {
    desktopOnly();
    const { x, top } = await sandboxWithFloor(page);
    await pick(page, 'timer');
    await page.locator('[data-signal="1"]').click();
    await page.locator('[data-seconds="1"]').click();
    await clickWorld(page, [x - 4.6, top + 0.4]);
    await pick(page, 'trapdoor');
    await expect(page.locator('#role-seconds')).toBeHidden();
    // A trapdoor comes as a moving thing, so that it can fall.
    await expect(page.locator('[data-kind="dynamic"]')).toHaveAttribute('aria-pressed', 'true');
    await dragWorld(page, [[x - 1, top + 3.15], [x + 1, top + 3.15]]);
    const made = await mine(page);
    expect(made[1]!.props).toEqual({ role: 'timer', signal: 1, seconds: 1 });
    expect(made[2]!.props).toEqual({ role: 'trapdoor', signal: 1 });
    const door = made[2]!.id;
    const g = await game(page);
    await play(page, 0.8);
    expect(await g.evaluate((w) => w.sim.signals())).toEqual([false, false, false, false]);
    expect(await g.evaluate((w, id) => w.sim.state(id)!.y, door)).toBeCloseTo(made[2]!.pose.y, 3);
    await runFor(page, 60);
    expect(await g.evaluate((w) => w.sim.signals())).toEqual([false, true, false, false]);
    expect(await g.evaluate((w, id) => w.sim.state(id)!.y, door)).toBeLessThan(made[2]!.pose.y - 0.5);
    expect(await g.evaluate((w) => w.sound.played.click)).toBe(1);
    await expect(page.locator('#chain')).toHaveText('Chain: 2');
    await page.locator('[data-act="reset"]').click();
    expect(await g.evaluate((w) => w.sim.signals())).toEqual([false, false, false, false]);
    await expect(page.locator('#chain')).toBeHidden();
  });

  test('a placed object can be selected and changed as one undoable step; a drawing can only be made into water', async ({ page }) => {
    desktopOnly();
    const { x, top } = await sandboxWithFloor(page);
    // A belt dragged right to left runs to the left.
    await pick(page, 'conveyor');
    await dragWorld(page, [[x + 2, top + 2], [x - 1, top + 2]]);
    expect((await mine(page))[1]!.props).toEqual({ role: 'conveyor', dir: 2 });
    const belt = (await mine(page))[1]!.shapes[0] as { type: string; hw: number; hh: number };
    expect(belt.type).toBe('box');
    expect(belt.hw).toBeCloseTo(1.5, 2);
    expect(belt.hh).toBe(0.18);
    expect((await mine(page))[1]!.pose.x).toBeCloseTo(x + 0.5, 2);
    await pick(page, 'switch');
    await clickWorld(page, [x - 3, top + 0.15]);
    await tool(page, 'select');
    await clickWorld(page, [x - 3, top + 0.15]);
    await expect(page.locator('#panel-title')).toHaveText('Selected (1)');
    // What it is cannot be changed, only how it is set.
    await expect(page.locator('#special-title')).toHaveText('Switch');
    await expect(page.locator('#role')).toBeHidden();
    await page.locator('[data-signal="3"]').click();
    expect((await mine(page))[2]!.props).toEqual({ role: 'switch', signal: 3 });
    await expect(page.locator('[data-signal="3"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-act="undo"]').click();
    expect((await mine(page))[2]!.props).toEqual({ role: 'switch', signal: 0 });
    // The floor is a drawing: the list offers it water and nothing else.
    await clickWorld(page, [x, top - 0.25]);
    await expect(page.locator('#special-title')).toHaveText('Special');
    expect(await page.locator('#role option:not([hidden])').allTextContents()).toEqual(['Ordinary object', 'Still water', 'Loose water', 'Fire', 'Smoke', 'Fog']);
    await page.locator('#role').selectOption('water');
    expect((await mine(page))[0]!.props).toEqual({ role: 'water' });
    await page.locator('#role').selectOption('');
    expect((await mine(page))[0]!.props).toBeUndefined();
    // The next drawing is untouched by what the selection was given.
    expect(await (await game(page)).evaluate((g) => g.settings.role)).toBeNull();
  });

  test('a motor can be told to wait for a signal', async ({ page }) => {
    desktopOnly();
    const { x, top } = await sandboxWithFloor(page);
    await page.locator('[data-kind="dynamic"]').click();
    await dragWorld(page, [[x - 1.5, top + 2], [x + 1.5, top + 2.3]]);
    await page.locator('[data-tool="motor"]').click();
    await clickWorld(page, [x, top + 2.15]);
    await expect(page.locator('#panel-title')).toHaveText('Selected: Motor');
    await expect(page.locator('[data-wait=""]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-wait="2"]').click();
    await expect(page.locator('[data-wait="2"]')).toHaveAttribute('aria-pressed', 'true');
    const g = await game(page);
    expect(await g.evaluate((w) => w.store.doc.joints[0]!.params!.waitFor)).toBe(2);
    await page.locator('[data-wait=""]').click();
    expect(await g.evaluate((w) => w.store.doc.joints[0]!.params!.waitFor)).toBeUndefined();
  });

  test('the special list is hidden for Little Inventors and where a puzzle does not allow it', async ({ page }) => {
    await open(page, '#/level/w1-01');
    await expect(page.locator('#special')).toBeHidden();
    await expect(page.locator('#tool-tabs')).toBeHidden();
    await open(page, '#/sandbox');
    await expect(page.locator('#special')).toBeVisible();
    await page.locator('[data-tool-tab="objects"]').click();
    await expect(page.locator('[data-tool="fan"]')).toBeVisible();
    await expect(page.locator('[data-tool="crayon"]')).toBeHidden();
    // Spikes belong to the Level Creator.
    await expect(page.locator('[data-tool="hazard"]')).toBeHidden();
    await page.evaluate(() => localStorage.setItem('physics-workshop:v1:prefs', JSON.stringify({ sound: true, complexity: 'little' })));
    await page.reload();
    await open(page, '#/sandbox');
    await expect(page.locator('#special')).toBeHidden();
    await expect(page.locator('#tool-tabs')).toBeHidden();
  });
});

test.describe('Level Creator', () => {
  test('opens from the menu with a floor to start from, and will not play a level that has no goal', async ({ page }) => {
    await open(page);
    await page.locator('[data-menu="creator"]').click();
    await expect(page.locator('#title')).toHaveText('Level Creator');
    await expect(page.locator('#creator-only')).toBeVisible();
    await expect(page.locator('#goal')).toHaveText('This level has no goal yet.');
    await expect(page.locator('[data-tool="star"]')).toBeVisible();
    await expect(page.locator('[data-tool="zone"]')).toBeVisible();
    await expect(page.locator('[data-tool="area"]')).toBeVisible();
    await page.locator('[data-tool-tab="objects"]').click();
    await expect(page.locator('[data-tool="hazard"]')).toBeVisible();
    await page.locator('[data-tool-tab="draw"]').click();
    expect((await mine(page)).length).toBe(1);
    await page.locator('#level-test').click();
    await expect(page).toHaveURL(/#\/creator$/);
    await expect(page.locator('#toast')).toContainText('Add a goal first');
    // The author's tools are nowhere else.
    await open(page, '#/sandbox');
    await expect(page.locator('[data-tool="star"]')).toBeHidden();
    await expect(page.locator('#creator-only')).toBeHidden();
  });

  test('a level can be made, played as a player would, won, and is kept; nothing is recorded as progress', async ({ page }) => {
    desktopOnly();
    await open(page, '#/creator');
    // A place on the floor where something the player builds must come to rest, and a limit of two wooden pieces.
    await page.locator('[data-tool="zone"]').click();
    await dragWorld(page, [[2, 0], [6, 2.5]]);
    await expect(page.locator('#goal-list li')).toHaveCount(1);
    await expect(page.locator('#goal-list li')).toContainText('A place to rest in');
    await expect(page.locator('#goal')).toHaveText('Make something you build come to rest in the marked place.');
    await page.locator('#level-title').fill('Park it');
    await page.locator('#level-title').blur();
    await page.locator('#level-max').fill('2');
    await page.locator('#level-max').blur();
    await page.locator('[data-level-material="stone"]').uncheck();
    await page.locator('[data-level-material="rubber"]').uncheck();
    await page.locator('[data-level-part="motor"]').uncheck();
    await page.locator('[data-tool="area"]').click();
    await dragWorld(page, [[-2, 0], [7, 5]]);
    await expect(page.locator('#level-no-area')).toBeVisible();
    const g = await game(page);
    const rules = await g.evaluate((w) => w.store.doc.rules as { area: { minX: number; minY: number; maxX: number; maxY: number } });
    expect(rules).toMatchObject({ title: 'Park it', maxPieces: 2, materials: ['wood'], parts: ['wheel', 'pin', 'weld', 'spring', 'rope', 'gear', 'pulley', 'slider'] });
    expect([rules.area.minX, rules.area.minY, rules.area.maxX, rules.area.maxY].map((v) => Math.round(v * 100) / 100)).toEqual([-2, 0, 7, 5]);

    await page.locator('#level-test').click();
    await expect(page).toHaveURL(/#\/creator\/test$/);
    await expect(page.locator('#title')).toHaveText('Playing: Park it');
    await expect(page.locator('#back-label')).toHaveText('Editor');
    await expect(page.locator('#creator-only')).toBeHidden();
    await expect(page.locator('#hint-button')).toBeHidden();
    await expect(page.locator('[data-tool="star"]')).toBeHidden();
    await expect(page.locator('[data-tool="motor"]')).toBeHidden();
    await expect(page.locator('[data-tool="wheel"]')).toBeVisible();
    await expect(page.locator('[data-material]:visible')).toHaveCount(1);
    await expect(page.locator('[data-kind]:visible')).toHaveCount(0);
    await expect(page.locator('#pieces')).toHaveText('Pieces: 0 of 2');
    // Everything the author drew is scenery now.
    expect(await g.evaluate((w) => w.store.doc.bodies.every((b) => b.locked))).toBe(true);
    await play(page, 4);
    await expect(page.locator('#win')).toBeHidden();
    await page.locator('[data-act="reset"]').click();
    // The author's own rules apply to the player.
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[-8, 0.1], [-7, 1]]);
    await expect(page.locator('#toast')).toContainText('Build inside the dashed box');
    await dragWorld(page, [[3.5, 0.05], [4.5, 1]]);
    expect((await mine(page)).length).toBe(1);
    await play(page, 4);
    await expect(page.locator('#win')).toBeVisible();
    await expect(page.locator('#win-next')).toBeHidden();
    await expect(page.locator('#win-map')).toHaveText('Back to the editor');
    const p = await g.evaluate((w) => w.progress());
    expect(p.inventions).toEqual([]);
    expect(Object.keys(p.levels)).toEqual([]);

    await page.locator('#win-map').click();
    await expect(page).toHaveURL(/#\/creator$/);
    await expect(page.locator('#title')).toHaveText('Level Creator');
    // Back in the editor the page is the author's again, without the player's box, and it survives a reload.
    expect((await g.evaluate((w) => w.store.doc.bodies.map((b) => !!b.locked)))).toEqual([false]);
    await page.reload();
    await open(page, '#/creator');
    await expect(page.locator('#level-title')).toHaveValue('Park it');
    await expect(page.locator('#goal-list li')).toHaveCount(1);
    await page.locator('[data-goal-remove="0"]').click();
    await expect(page.locator('#goal')).toHaveText('This level has no goal yet.');
    await page.locator('[data-act="undo"]').click();
    await expect(page.locator('#goal-list li')).toContainText('A place to rest in');
    await page.locator('[data-act="levelNoArea"]').click();
    await expect(page.locator('#level-no-area')).toBeHidden();
  });

  test('goals can be about a chosen object, with stars, a chain count and a hazard that ends the attempt', async ({ page }) => {
    desktopOnly();
    await open(page, '#/creator');
    // A ball on a slope, a star in its path, and a hazard beyond it.
    await page.locator('[data-kind="fixed"]').click();
    await page.locator('[data-tool="line"]').click();
    await dragWorld(page, [[-8, 4], [-2, 0.3]]);
    await page.locator('[data-kind="dynamic"]').click();
    await page.locator('[data-tool="circle"]').click();
    await dragWorld(page, [[-7, 4.2], [-6.65, 4.2]]);
    const ball = (await mine(page))[2]!.id;
    await expect(page.locator('#level-target-selected')).toBeDisabled();
    await page.locator('[data-tool="select"]').click();
    await clickWorld(page, [-7, 4.2]);
    await page.locator('#level-target-selected').click();
    await expect(page.locator('#level-target')).toContainText('the wood object you chose');
    await page.locator('[data-tool="star"]').click();
    await clickWorld(page, [0, 0.5]);
    await page.locator('#level-chain').selectOption('1');
    const g = await game(page);
    expect(await g.evaluate((w) => w.store.doc.goals.map((x) => [x.type, x.body, x.count ?? 0]))).toEqual([['reach', ball, 0], ['events', '@mine', 1]]);
    await expect(page.locator('#goal')).toHaveText('Make the marked object touch the star, with at least 1 different kind of thing happening.');
    await pick(page, 'hazard');
    await dragWorld(page, [[-1.5, 0.15], [-0.9, 0.15]]);
    await page.locator('[data-tool-tab="draw"]').click();

    await page.locator('#level-test').click();
    await expect(page.locator('#chain')).toHaveText('Chain: 0 of 1');
    await play(page, 6);
    await expect(page.locator('#fail-text')).toHaveText('It touched a hazard. Press Reset and try another way.');
    await expect(page.locator('#win')).toBeHidden();
    // Erasing the chosen object in the editor leaves a level that still works: its goals fall back to what the player builds.
    await page.locator('#back').click();
    await page.locator('[data-tool="select"]').click();
    await clickWorld(page, [-7, 4.2]);
    await page.keyboard.press('Delete');
    expect(await g.evaluate((w) => w.store.doc.goals.map((x) => x.body))).toEqual(['@mine', '@mine']);
    await expect(page.locator('#level-target')).toContainText('whatever the player builds');
  });

  test('a level is saved and opened like any scene, goals and settings included', async ({ page }) => {
    desktopOnly();
    await open(page, '#/creator');
    await page.locator('[data-tool="star"]').click();
    await clickWorld(page, [3, 2]);
    await page.locator('#level-difficulty').selectOption('Hard');
    await page.locator('[data-act="scenes"]').click();
    await page.locator('#save-name').fill('Starry');
    await page.locator('#save-form button').click();
    await page.locator('[data-act="closeScenes"]').click();
    await page.locator('[data-goal-remove="0"]').click();
    await page.locator('#level-difficulty').selectOption('Easy');
    await page.locator('[data-act="scenes"]').click();
    await page.locator('[data-open="0"]').click();
    await expect(page.locator('#goal-list li')).toContainText('A star to touch');
    await expect(page.locator('#level-difficulty')).toHaveValue('Hard');
  });
});

test.describe('machine library', () => {
  const inked = (page: Page, sel: string) =>
    page.locator(sel).evaluateAll((all) => (all as HTMLCanvasElement[]).map((c) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0)));

  test('every ready-made machine has a picture, and a machine of your own can be saved, renamed, used again, kept and deleted', async ({ page }) => {
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await page.locator('[data-act="scenes"]').click();
    const ready = await inked(page, '#bp-ready canvas');
    expect(ready.length).toBe(9);
    expect(ready.every(Boolean)).toBe(true);
    await expect(page.locator('#bp-mine')).toContainText('None yet');
    await page.locator('[data-blueprint="car"]').click();
    expect((await mine(page)).length).toBe(3);
    // The car arrives selected.
    await expect(page.locator('#panel-title')).toHaveText('Selected (3)');
    await page.locator('#save-machine').click();
    await expect(page.locator('#toast')).toContainText('Saved as “Machine 1”');
    await page.locator('[data-act="scenes"]').click();
    await expect(page.locator('#bp-mine .bp')).toHaveCount(1);
    expect(await inked(page, '#bp-mine canvas')).toEqual([true]);
    await page.locator('[data-machine-name="0"]').fill('My racer');
    await page.locator('[data-machine-name="0"]').blur();
    await page.locator('[data-blueprint="my:0"]').click();
    expect((await mine(page)).length).toBe(6);
    await expect(page.locator('#toast')).toContainText('My racer added');
    expect(await (await game(page)).evaluate((g) => g.store.doc.joints.length)).toBe(4);
    await page.reload();
    await open(page, '#/sandbox');
    await page.locator('[data-act="scenes"]').click();
    await expect(page.locator('[data-machine-name="0"]')).toHaveValue('My racer');
    await page.locator('[data-machine-remove="0"]').click();
    await expect(page.locator('#bp-mine')).toContainText('None yet');
    await page.reload();
    await open(page, '#/sandbox');
    await page.locator('[data-act="scenes"]').click();
    await expect(page.locator('#bp-mine .bp')).toHaveCount(0);
  });

  test('a challenge only takes machines made of what it allows', async ({ page }) => {
    await open(page, '#/inventor/inv-01');
    await page.locator('[data-act="machines"]').click();
    const before = (await mine(page)).length;
    await page.locator('[data-blueprint="launchpad"]').click();
    await expect(page.locator('#toast')).toContainText('this challenge does not allow');
    expect((await mine(page)).length).toBe(before);
    // The Chain Reaction Workshop allows the special parts, so the same machine goes in there.
    await open(page, '#/chain/chain-01');
    await page.locator('[data-act="machines"]').click();
    await page.locator('[data-blueprint="launchpad"]').click();
    expect((await mine(page)).length).toBe(2);
  });
});
