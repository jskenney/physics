import { expect, test, type Page } from '@playwright/test';

type Vec = [number, number];
interface Game {
  camera: { worldToScreen(x: number, y: number): Vec };
  sim: { playing: boolean; live: boolean; steps: number; stepOnce(): void; state(id: string): { x: number; y: number } | undefined; ropePath(id: string): Vec[] | undefined };
  store: { doc: { bodies: { id: string; kind: string; material: string; locked?: boolean; pose: { x: number; y: number } }[]; joints: { id: string; type: string; locked?: boolean }[] } };
  settings: { kind: string; material: string };
  sound: { played: Record<string, number> };
  progress(): { levels: Record<string, unknown>; inventions: string[]; marbles: number; achievements: Record<string, number> };
  prefs(): { theme: string; contrast: boolean; bigButtons: boolean; reduceMotion: boolean | null };
  marbles(): { count: number; gap: number; released: number; home: number };
}
const game = (page: Page) => page.evaluateHandle(() => (window as unknown as { __workshop: Game }).__workshop);
const PROMPTS = ['inv-01', 'inv-02', 'inv-03'];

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
/** Run the simulation forward without waiting for the clock. */
const runFor = async (page: Page, steps: number) => (await game(page)).evaluate((g, n) => { for (let i = 0; i < n; i++) g.sim.stepOnce(); }, steps);
const bodies = async (page: Page) => (await game(page)).evaluate((g) => g.store.doc.bodies.map((b) => b.id));
const desktopOnly = () => test.skip(test.info().project.name !== 'desktop', 'mouse test');
/** Average colour of a patch of empty page, to tell the page styles apart. */
const paperColour = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('#world')!;
    const d = c.getContext('2d')!.getImageData(Math.round(c.width / 2), 6, 24, 24).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]!; g += d[i + 1]!; b += d[i + 2]!; }
    const n = d.length / 4;
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  });

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  (page as unknown as { errors: string[] }).errors = errors;
});
test.afterEach(async ({ page }) => {
  expect((page as unknown as { errors: string[] }).errors).toEqual([]);
});

test.describe('Marble Run Studio', () => {
  test('the starting run sends every marble home, counts them, and remembers the best run', async ({ page }) => {
    await open(page, '#/marbles');
    await expect(page.locator('#title')).toHaveText('Marble Run Studio');
    await expect(page.locator('#marble-only')).toBeVisible();
    await expect(page.locator('[data-kind="fixed"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#goal')).toHaveText('Press Play to let 3 marbles go');
    await page.locator('[data-marbles="5"]').click();
    await page.locator('[data-gap="0.4"]').click();
    await expect(page.locator('[data-marbles="5"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#goal')).toHaveText('Press Play to let 5 marbles go');
    const before = await bodies(page);

    await page.locator('#play').click();
    await page.locator('#play').click(); // pause, then run on the test's own clock
    await runFor(page, 200);
    expect((await (await game(page)).evaluate((g) => g.marbles())).released).toBe(5);
    await runFor(page, 60 * 30);
    const m = await (await game(page)).evaluate((g) => g.marbles());
    expect(m.home).toBe(5);
    await expect(page.locator('#goal')).toHaveText('Marbles home: 5 of 5');
    await expect(page.locator('#toast')).toContainText('All 5 marbles are home!');
    const g = await (await game(page)).evaluate((x) => ({ p: x.progress(), stars: x.sound.played.star, wins: x.sound.played.win }));
    expect(g.p.marbles).toBe(5);
    expect(g.p.achievements['marble-maestro']).toBeGreaterThan(0);
    expect(g.stars).toBe(5);
    expect(g.wins).toBe(1);
    // Marbles are not part of the drawing: nothing was added to the page, and Reset clears them.
    expect(await bodies(page)).toEqual(before);
    await page.locator('[data-act="reset"]').click();
    expect(await (await game(page)).evaluate((x) => x.marbles())).toMatchObject({ released: 0, home: 0 });
    await expect(page.locator('#goal')).toHaveText('Press Play to let 5 marbles go');

    // The page, and how many marbles it uses, are kept separately from the sandbox.
    await open(page, '#/sandbox');
    await expect(page.locator('#title')).toHaveText('Sandbox');
    await expect(page.locator('#marble-only')).toBeHidden();
    expect(await bodies(page)).not.toContain('dispenser');
    await open(page, '#/marbles');
    await expect(page.locator('[data-marbles="5"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-gap="0.4"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await bodies(page)).toEqual(before);
  });

  test('a drawn track changes where the marbles go; Clear keeps the dispenser and cup; erased ones can be put back', async ({ page }) => {
    desktopOnly();
    await open(page, '#/marbles');
    await page.locator('[data-marbles="1"]').click();
    // A wall across the first track stops the marble getting any further.
    await page.locator('[data-tool="line"]').click();
    await dragWorld(page, [[-3.5, 5.6], [-3.5, 7.4]]);
    const mine = (await bodies(page)).at(-1)!;
    expect(await (await game(page)).evaluate((g, id) => g.store.doc.bodies.find((b) => b.id === id)!.kind, mine)).toBe('fixed');
    await page.locator('#play').click();
    await page.locator('#play').click();
    await runFor(page, 60 * 15);
    const stuck = await (await game(page)).evaluate((g) => ({ at: g.sim.state('marble-0')!, m: g.marbles() }));
    expect(stuck.m).toMatchObject({ released: 1, home: 0 });
    expect(stuck.at.x).toBeLessThan(-3.5);
    expect(stuck.at.y).toBeGreaterThan(5);

    await page.locator('[data-act="reset"]').click();
    await page.locator('[data-act="clear"]').click();
    expect(await bodies(page)).toEqual(['dispenser', 'cup']);
    await expect(page.locator('#marble-restore')).toBeHidden();
    // The cup is an ordinary drawing: it can be erased, and asked for again.
    await page.locator('[data-tool="eraser"]').click();
    await dragWorld(page, [[2.9, -1.0], [2.9, -1.05]]);
    expect(await bodies(page)).toEqual(['dispenser']);
    await expect(page.locator('#marble-restore')).toBeVisible();
    await page.locator('#marble-restore').click();
    expect(await bodies(page)).toEqual(['dispenser', 'cup']);
    await expect(page.locator('#marble-restore')).toBeHidden();
    // "Starting run" swaps the page as one undoable step.
    await page.locator('[data-act="marbleFresh"]').click();
    expect((await bodies(page)).length).toBeGreaterThan(5);
    await page.locator('[data-act="undo"]').click();
    expect(await bodies(page)).toEqual(['dispenser', 'cup']);
  });
});

test.describe('Inventor Workshop', () => {
  test('lists the challenges and opens the sandbox with a ready-made machine', async ({ page }) => {
    await open(page, '#/inventor');
    await expect(page.locator('.screen-head h2')).toHaveText('Inventor Workshop');
    await expect(page.locator('a.node')).toHaveCount(3);
    await expect(page.locator('.node-state')).toHaveText(['Open', 'Open', 'Open']);
    await open(page, '#/sandbox');
    const before = (await bodies(page)).length;
    await open(page, '#/inventor');
    await page.locator('[data-template="car"]').click();
    await expect(page).toHaveURL(/#\/sandbox$/);
    await expect(page.locator('#toast')).toContainText('Motor car added');
    expect((await bodies(page)).length).toBe(before + 3);
    await open(page, '#/inventor/nonsense');
    await expect(page).toHaveURL(/#\/inventor$/);
  });

  for (const id of PROMPTS) {
    test(`challenge ${id} does not finish itself, and its worked example finishes it`, async ({ page }) => {
      await open(page, `#/inventor/${id}`);
      await expect(page.locator('#title')).toContainText('Challenge');
      await expect(page.locator('#back-label')).toHaveText('Workshop');
      await expect(page.locator('#goal')).toBeVisible();
      // Every tool and material, and the machines, are on offer; only moving things can be drawn.
      await expect(page.locator('[data-tool]:visible')).toHaveCount(16);
      await expect(page.locator('[data-material]:visible')).toHaveCount(8);
      await expect(page.locator('[data-act="machines"]')).toBeVisible();
      await expect(page.locator('[data-act="scenes"]')).toBeHidden();
      await expect(page.locator('[data-kind]:visible')).toHaveCount(0);
      await page.locator('#play').click();
      await page.locator('#play').click();
      await runFor(page, 60 * 12);
      await expect(page.locator('#win')).toBeHidden();
      await page.locator('[data-act="reset"]').click();

      await page.locator('#hint-button').click();
      await page.locator('#hint-more').click();
      await page.locator('#hint-more').click();
      await page.locator('#play').click();
      await page.locator('#play').click();
      await runFor(page, 60 * 20);
      await expect(page.locator('#win')).toBeVisible();
      await expect(page.locator('#win-map')).toHaveText('Workshop');
      const p = await (await game(page)).evaluate((g) => g.progress());
      expect(p.inventions).toEqual([id]);
      // Challenges are not Adventure puzzles: the map's count is untouched.
      expect(Object.keys(p.levels)).toEqual([]);
      const next = page.locator('#win-next');
      if (id === 'inv-03') await expect(next).toBeHidden();
      else {
        await expect(next).toHaveText('Next challenge');
        await next.click();
        await expect(page).toHaveURL(new RegExp(`#/inventor/${PROMPTS[PROMPTS.indexOf(id) + 1]}$`));
      }
      await open(page, '#/inventor');
      await expect(page.locator(`[data-prompt="${id}"] .node-state`)).toHaveText('★ Done');
    });
  }

  test('a ready-made machine can be added inside a challenge, and finishing all three earns the notebook entry', async ({ page }) => {
    await open(page);
    await page.evaluate(() => localStorage.setItem('physics-workshop:v1:progress', JSON.stringify({ levels: {}, unaided: [], achievements: {}, drawn: 0, parts: 0, inventions: ['inv-01', 'inv-02'], marbles: 0 })));
    await page.reload();
    await open(page, '#/inventor/inv-03');
    await page.locator('[data-act="machines"]').click();
    await expect(page.locator('#scenes-title')).toHaveText('Machines');
    await expect(page.locator('[data-example]').first()).toBeHidden();
    await expect(page.locator('#save-form')).toBeHidden();
    const before = (await bodies(page)).length;
    await page.locator('[data-blueprint="pendulum"]').click();
    expect((await bodies(page)).length).toBe(before + 2);
    await page.locator('[data-act="undo"]').click();
    await page.locator('#hint-button').click();
    await page.locator('#hint-more').click();
    await page.locator('#hint-more').click();
    await page.locator('#play').click();
    await page.locator('#play').click();
    await runFor(page, 60 * 20);
    await expect(page.locator('#win-fresh')).toContainText('Inventor');
    await open(page);
    await expect(page.locator('[data-menu="inventor"] small')).toHaveText('3 of 3 challenges done');
  });
});

test.describe('ropes', () => {
  test('a hanging rope is drawn link by link and holds the crane’s crate in World 3', async ({ page }) => {
    await open(page);
    await page.evaluate(() => localStorage.setItem('physics-workshop:v1:progress', JSON.stringify({ levels: { 'w3-02': { solved: 1, bestPieces: 1, bestTime: 5 } }, unaided: [], achievements: {}, drawn: 0 })));
    await page.reload();
    await open(page, '#/level/w3-03');
    await page.locator('#play').click();
    await page.locator('#play').click();
    await runFor(page, 120);
    const r = await (await game(page)).evaluate((g) => ({ path: g.sim.ropePath('sling')!, crate: g.sim.state('crate')! }));
    expect(r.path.length).toBeGreaterThan(8);
    // The rope still runs from the jib down to the crate.
    expect(Math.hypot(r.path[0]![0] - r.crate.x, r.path[0]![1] - r.crate.y)).toBeLessThan(0.6);
    for (let i = 1; i < r.path.length; i++) expect(Math.hypot(r.path[i]![0] - r.path[i - 1]![0], r.path[i]![1] - r.path[i - 1]![1])).toBeLessThan(0.4);
  });
});

test.describe('settings: page styles and easier-to-use options', () => {
  test('each page style changes the page and the app around it, and is remembered', async ({ page }) => {
    await open(page, '#/sandbox');
    const cream = await paperColour(page);
    await open(page, '#/settings');
    await expect(page.locator('[data-theme-choice]')).toHaveCount(7);
    await expect(page.locator('[data-theme-choice="sketchbook"]')).toHaveAttribute('aria-checked', 'true');

    await page.locator('[data-theme-choice="chalk"]').click();
    await expect(page.locator('[data-theme-choice="chalk"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'chalk');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'chalk');
    await open(page, '#/sandbox');
    await page.waitForTimeout(100);
    const board = await paperColour(page);
    // A dark board, where the sketchbook was light.
    expect(board[0]! + board[1]! + board[2]!).toBeLessThan(300);
    expect(cream[0]! + cream[1]! + cream[2]!).toBeGreaterThan(650);
    // Text written straight on the board is light enough to read.
    await open(page, '#/map');
    const ink = await page.locator('.screen-head h2').evaluate((el) => getComputedStyle(el).color);
    expect(ink).toBe('rgb(243, 239, 226)');

    await open(page, '#/settings');
    await page.locator('[data-theme-choice="graph"]').click();
    await open(page, '#/sandbox');
    await page.waitForTimeout(100);
    const graph = await paperColour(page);
    expect(graph[2]!).toBeGreaterThan(cream[2]! + 8);
    expect((await (await game(page)).evaluate((g) => g.prefs())).theme).toBe('graph');
  });

  test('high contrast, bigger buttons and less motion each do what they say, and are remembered', async ({ page }) => {
    await open(page, '#/sandbox');
    const small = (await page.locator('[data-tool="crayon"]').boundingBox())!;
    const edge = await page.locator('[data-act="reset"]').evaluate((el) => getComputedStyle(el).borderTopWidth);
    await open(page, '#/settings');
    for (const key of ['contrast', 'bigButtons', 'reduceMotion']) {
      const toggle = page.locator(`[data-pref="${key}"]`);
      await expect(toggle).toHaveAttribute('aria-checked', 'false');
      await expect(toggle.locator('b')).toContainText('off');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
      await expect(toggle.locator('b')).toContainText('on');
      // The keyboard stays on the switch that was pressed.
      await expect(toggle).toBeFocused();
    }
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
    await expect(page.locator('html')).toHaveAttribute('data-big', 'on');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
    expect(await (await game(page)).evaluate((g) => g.prefs())).toMatchObject({ contrast: true, bigButtons: true, reduceMotion: true });

    await open(page, '#/sandbox');
    const big = (await page.locator('[data-tool="crayon"]').boundingBox())!;
    expect(big.width).toBeGreaterThan(small.width + 8);
    expect(big.height).toBeGreaterThan(small.height + 8);
    for (const sel of ['#play', '[data-act="undo"]', '[data-act="fit"]']) expect((await page.locator(sel).boundingBox())!.height).toBeGreaterThanOrEqual(54);
    expect(parseFloat(await page.locator('[data-act="reset"]').evaluate((el) => getComputedStyle(el).borderTopWidth))).toBeGreaterThan(parseFloat(edge));
    expect(await page.locator('[data-act="reset"]').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(0, 0, 0)');
    expect(await page.locator('.rail.left').evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');

    await open(page, '#/settings');
    await page.locator('[data-pref="reduceMotion"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');
  });

  test('less motion follows the device until the player chooses', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, '#/settings');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
    await expect(page.locator('[data-pref="reduceMotion"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('[data-pref="reduceMotion"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');
  });
});

test.describe('keyboard and screen readers', () => {
  test('the whole menu can be worked from the keyboard, and the workshop behind a screen is out of reach', async ({ page }) => {
    desktopOnly();
    await open(page);
    await expect(page.locator('.logo')).toBeFocused();
    const seen: string[] = [];
    for (let i = 0; i < 13; i++) {
      await page.keyboard.press('Tab');
      seen.push((await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.menu)) ?? '');
    }
    expect(seen).toEqual(['adventure', 'sandbox', 'marbles', 'inventor', 'engineering', 'rescue', 'chain', 'lab', 'creator', 'notebook', 'settings', 'players', 'tour']);
    // Nothing behind the menu takes the keyboard.
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#app > .bar, #app > .stage')].every((el) => el.inert))).toBe(true);
    for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/marbles$/);
    await expect(page.locator('#world')).toBeFocused();
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#app > .bar, #app > .stage')].some((el) => el.inert))).toBe(false);
    // Space plays from the keyboard.
    await page.keyboard.press('Space');
    await expect(page.locator('#mode')).toHaveText('Running');
    await expect(page.locator('#mode')).toHaveAttribute('role', 'status');
  });

  test('every button has a name, and pressed and chosen states are announced, not only coloured', async ({ page }) => {
    await open(page, '#/marbles');
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#app button, #app a, #app select, #app input')]
        .filter((el) => !(el.textContent ?? '').trim() && !el.getAttribute('aria-label') && !el.getAttribute('title') && !el.closest('label'))
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(unnamed).toEqual([]);
    await expect(page.locator('[data-tool="crayon"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-marbles="3"]')).toHaveAttribute('aria-pressed', 'true');
    // The chosen tool is bolder as well as a different colour.
    expect(Number(await page.locator('[data-tool="crayon"]').evaluate((el) => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(600);
    expect(Number(await page.locator('[data-tool="line"]').evaluate((el) => getComputedStyle(el).fontWeight))).toBeLessThan(600);
    await open(page, '#/settings');
    await expect(page.locator('[role="switch"]')).toHaveCount(7);
    await expect(page.locator('[role="radiogroup"]')).toHaveCount(2);
    expect(await page.locator('[data-theme-choice="sketchbook"] b').evaluate((el) => getComputedStyle(el, '::after').content)).toContain('✓');
  });

  test('solving a puzzle moves the keyboard to the result', async ({ page }) => {
    await open(page, '#/level/w1-01');
    await page.locator('#hint-button').click();
    await page.locator('#hint-more').click();
    await page.locator('#hint-more').click();
    await page.locator('#play').click();
    await page.locator('#play').click();
    await runFor(page, 60 * 20);
    await expect(page.locator('#win')).toBeVisible();
    await expect(page.locator('#win h2')).toBeFocused();
  });
});

test('the top bar keeps every button on screen, however narrow the window or long the goal', async ({ page }) => {
  for (const width of [1180, 1024, 820]) {
    await page.setViewportSize({ width, height: 720 });
    for (const hash of ['#/inventor/inv-02', '#/level/w1-01', '#/marbles', '#/sandbox']) {
      await open(page, hash);
      // Wider letters stand in for a device whose font is wider than this one's.
      await page.addStyleTag({ content: '.bar.top { letter-spacing: 0.08em; }' });
      const outside = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.bar.top > *')]
          .filter((el) => el.getBoundingClientRect().width > 0 && (el.getBoundingClientRect().right > innerWidth + 0.5 || el.getBoundingClientRect().left < 0))
          .map((el) => el.id || el.dataset.act || el.tagName),
      );
      expect(outside, `${hash} at ${width}`).toEqual([]);
    }
  }
  await open(page, '#/inventor/inv-02');
  await expect(page.locator('#goal')).toHaveAttribute('title', 'Knock the ball off the table and into the yard on the right.');
  await page.locator('#hint-button').click();
  await expect(page.locator('#hint')).toBeVisible();
});
