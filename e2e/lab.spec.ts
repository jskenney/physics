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
interface Body { id: string; kind: string; material: string; locked?: boolean; pose: { x: number; y: number }; props?: { role?: string } }
interface Game {
  camera: { worldToScreen(x: number, y: number): Vec };
  sim: { time: number; steps: number; playing: boolean; stepOnce(): void; state(id: string): { x: number; y: number; vy: number } | undefined };
  store: { doc: { world: { gravity: Vec; wind?: number }; bodies: Body[] }; selection: Set<string> };
  sound: { played: Record<string, number> };
  progress(): { inventions: string[]; achievements: Record<string, number> };
  lab(): { id: string; measure: Record<string, boolean>; following: string | null; viewAt: number | null; remembered: number };
}
const game = (page: Page) => page.evaluateHandle(() => (window as unknown as { __workshop: Game }).__workshop);
const IDS = ['drop', 'ramp', 'bounce', 'pendulum', 'balance', 'float', 'magnet', 'wind', 'rocket', 'moon', 'orbit', 'melt', 'fire', 'flow'];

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
const lab = async (page: Page) => (await game(page)).evaluate((g) => g.lab());
const desktopOnly = () => test.skip(test.info().project.name !== 'desktop', 'mouse test');
/** Press Play and Pause, then advance exactly: the result does not depend on how fast the machine is. */
async function play(page: Page, seconds: number) {
  await page.locator('#play').click();
  await page.locator('#play').click();
  await runFor(page, Math.round(60 * seconds));
  // One Step through the interface so the page catches up with the run.
  await page.locator('[data-act="step"]').click();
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

test.describe('Science Lab', () => {
  test('opens from the menu on the first experiment, and running it is written down', async ({ page }) => {
    await open(page);
    await expect(page.locator('[data-menu="lab"] small')).toHaveText('0 of 14 experiments run');
    await page.locator('[data-menu="lab"]').click();
    await expect(page).toHaveURL(/#\/lab$/);
    await expect(page.locator('#title')).toHaveText('Science Lab');
    await expect(page.locator('#lab-pick option')).toHaveCount(14);
    await expect(page.locator('#lab-pick')).toHaveValue('drop');
    await expect(page.locator('#lab-question')).toContainText('Which lands first');
    await expect(page.locator('#goal')).toContainText('Which lands first');
    await expect(page.locator('#lab-tries li')).toHaveCount(3);
    // The explanation is there, but only shown when asked for.
    await expect(page.locator('#lab-why p')).toBeHidden();
    await page.locator('#lab-why summary').click();
    await expect(page.locator('#lab-why p')).toContainText('same rate');
    await page.locator('#play').click();
    await page.locator('#play').click();
    expect((await (await game(page)).evaluate((g) => g.progress().inventions))).toEqual(['lab-drop']);
    await page.locator('#back').click();
    await expect(page.locator('[data-menu="lab"] small')).toHaveText('1 of 14 experiments run');
  });

  test('every experiment sets itself up, runs, and shows what its own notes say it measures', async ({ page }) => {
    await open(page, '#/lab');
    for (const id of IDS) {
      await page.locator('#lab-pick').selectOption(id);
      const state = await lab(page);
      expect(state.id).toBe(id);
      await expect(page.locator('#graph')).toBeVisible({ visible: state.measure.graph });
      await expect(page.locator('[data-measure="graph"]')).toHaveAttribute('aria-pressed', String(state.measure.graph));
      await expect(page.locator('#mode')).toHaveText('Building');
      await play(page, 1.5);
      expect(await (await game(page)).evaluate((g) => g.sim.time)).toBeGreaterThan(1.4);
      expect((await lab(page)).remembered).toBeGreaterThan(80);
      await page.locator('[data-act="reset"]').click();
    }
    const done = await (await game(page)).evaluate((g) => g.progress());
    expect(done.inventions.sort()).toEqual(IDS.map((id) => `lab-${id}`).sort());
    expect(done.achievements['curious-mind']).toBeGreaterThan(0);
    await page.locator('#back').click();
    await page.locator('[data-menu="notebook"]').click();
    await expect(page.locator('[data-achievement="curious-mind"]')).toHaveClass(/earned/);
  });

  test('the float experiment really floats and sinks on the page, with a splash', async ({ page }) => {
    await open(page, '#/lab');
    await page.locator('#lab-pick').selectOption('float');
    await play(page, 9);
    const y = await (await game(page)).evaluate((g) => Object.fromEntries(['foam', 'wood', 'ice', 'stone', 'steel'].map((m) => [m, g.sim.state(`x-${m}`)!.y])));
    expect(y.foam).toBeGreaterThan(y.wood!);
    expect(y.wood).toBeGreaterThan(2.5);
    expect(y.ice).toBeGreaterThan(2.5);
    expect(y.stone).toBeLessThan(0.6);
    expect(y.steel).toBeLessThan(0.6);
    expect(await (await game(page)).evaluate((g) => g.sound.played.splash ?? 0)).toBeGreaterThan(0);
  });

  test('changes are kept across a reload, and "Set it up again" undoes them', async ({ page }) => {
    await open(page, '#/lab');
    await page.locator('#lab-pick').selectOption('magnet');
    await page.locator('[data-tool="select"]').click();
    const at = await (await game(page)).evaluate((g) => g.store.doc.bodies.find((b) => b.id === 'x-wood1')!.pose);
    await dragWorld(page, [[at.x, at.y], [at.x, at.y]]);
    await page.locator('[data-material="steel"]').click();
    expect(await (await game(page)).evaluate((g) => g.store.doc.bodies.find((b) => b.id === 'x-wood1')!.material)).toBe('steel');
    await page.waitForTimeout(450);
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
    await expect(page.locator('#lab-pick')).toHaveValue('magnet');
    expect(await (await game(page)).evaluate((g) => g.store.doc.bodies.find((b) => b.id === 'x-wood1')!.material)).toBe('steel');
    // The changed ball is now pulled in like the others.
    await play(page, 5);
    expect(await (await game(page)).evaluate((g) => g.sim.state('x-wood1')!.x)).toBeLessThan(1.5);
    await page.locator('[data-act="labAgain"]').click();
    expect(await (await game(page)).evaluate((g) => g.store.doc.bodies.find((b) => b.id === 'x-wood1')!.material)).toBe('wood');
    await expect(page.locator('#mode')).toHaveText('Building');
  });
});

test.describe('gravity and wind', () => {
  test('gravity can be changed, is part of the page, and changes how things fall', async ({ page }) => {
    await open(page, '#/lab');
    await expect(page.locator('[data-gravity="9.8"]')).toHaveAttribute('aria-pressed', 'true');
    await play(page, 1);
    const earth = await (await game(page)).evaluate((g) => g.sim.state('x-steel')!.y);
    // Not while it runs.
    await page.locator('[data-gravity="1.6"]').click();
    await expect(page.locator('#toast')).toContainText('Press Reset');
    await page.locator('[data-act="reset"]').click();
    await page.locator('[data-gravity="1.6"]').click();
    await expect(page.locator('[data-gravity="1.6"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await (await game(page)).evaluate((g) => g.store.doc.world.gravity)).toEqual([0, -1.6]);
    await play(page, 1);
    const moon = await (await game(page)).evaluate((g) => g.sim.state('x-steel')!.y);
    expect(7 - moon).toBeLessThan((7 - earth) / 4);
    await page.locator('[data-act="reset"]').click();
    await page.locator('[data-gravity="0"]').click();
    await play(page, 1);
    expect(await (await game(page)).evaluate((g) => g.sim.state('x-steel')!.y)).toBeCloseTo(7, 3);
    // Undo is an ordinary undo.
    await page.locator('[data-act="reset"]').click();
    await page.locator('[data-act="undo"]').click();
    await expect(page.locator('[data-gravity="1.6"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('wind blows the light ball away and can be turned round', async ({ page }) => {
    await open(page, '#/lab');
    await expect(page.locator('[data-wind="0"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-wind="2"]').click();
    expect(await (await game(page)).evaluate((g) => g.store.doc.world.wind)).toBe(2);
    await play(page, 1);
    const right = await (await game(page)).evaluate((g) => ({ foam: g.sim.state('x-foam')!.x, steel: g.sim.state('x-steel')!.x }));
    expect(right.foam).toBeGreaterThan(3);
    expect(right.steel).toBeLessThan(-1.5);
    await page.locator('[data-act="reset"]').click();
    await page.locator('[data-wind="-2"]').click();
    await play(page, 1);
    expect(await (await game(page)).evaluate((g) => g.sim.state('x-foam')!.x)).toBeLessThan(1);
    await page.locator('[data-act="reset"]').click();
    await page.locator('[data-wind="0"]').click();
    expect(await (await game(page)).evaluate((g) => 'wind' in g.store.doc.world)).toBe(false);
  });

  test('puzzles keep their own gravity: the controls are not offered there', async ({ page }) => {
    await open(page, '#/level/w1-01');
    await expect(page.locator('#world-only')).toBeHidden();
    await expect(page.locator('[data-measure="velocity"]')).toBeVisible();
    await open(page, '#/sandbox');
    await expect(page.locator('[data-gravity="1.6"]')).toBeVisible();
  });
});

test.describe('looking back over a run', () => {
  test('a paused run can be wound back and returned to, and Play carries on from where it had got to', async ({ page }) => {
    await open(page, '#/lab');
    await expect(page.locator('#rewind')).toBeHidden();
    await play(page, 2);
    await expect(page.locator('#rewind')).toBeVisible();
    const before = await (await game(page)).evaluate((g) => ({ steps: g.sim.steps, y: g.sim.state('x-steel')!.y }));
    await expect(page.locator('#rewind-slider')).toHaveAttribute('max', String(before.steps - 1));
    await expect(page.locator('#rewind-now')).toBeDisabled();
    await page.locator('#rewind-slider').fill('29');
    expect((await lab(page)).viewAt).toBe(29);
    await expect(page.locator('#rewind-time')).toHaveText('0.5 s');
    await expect(page.locator('#rewind-now')).toBeEnabled();
    // Looking back changes nothing in the run itself.
    expect(await (await game(page)).evaluate((g) => ({ steps: g.sim.steps, y: g.sim.state('x-steel')!.y }))).toEqual(before);
    // The page shows the ball where it was then: well above where it is now.
    const then = await (await game(page)).evaluate((g) => (g as unknown as { recorder: { at(i: number, id: string): { pose: { y: number } } } }).recorder.at(29, 'x-steel').pose.y);
    expect(then).toBeGreaterThan(before.y + 3);
    await page.locator('#rewind-now').click();
    expect((await lab(page)).viewAt).toBeNull();
    await expect(page.locator('#rewind-time')).toHaveText(`${(before.steps / 60).toFixed(1)} s`);
    await page.locator('#rewind-slider').fill('10');
    await page.locator('[data-act="step"]').click();
    expect((await lab(page)).viewAt).toBeNull();
    expect(await (await game(page)).evaluate((g) => g.sim.steps)).toBe(before.steps + 1);
    await page.locator('[data-act="reset"]').click();
    await expect(page.locator('#rewind')).toBeHidden();
    expect((await lab(page)).remembered).toBe(0);
  });

  test('the strip, the graph and the panels stay clear of each other', async ({ page }) => {
    await open(page, '#/lab');
    await page.locator('#lab-pick').selectOption('bounce');
    await play(page, 1);
    const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
    const [stage, graph, strip, rail, tools] = await Promise.all([box('.stage'), box('#graph'), box('#rewind'), box('.rail.right .rail-body'), box('.rail.left .rail-body')]);
    for (const b of [graph, strip]) {
      expect(b.x).toBeGreaterThanOrEqual(stage.x);
      expect(b.y).toBeGreaterThanOrEqual(stage.y);
      expect(b.y + b.height).toBeLessThanOrEqual(stage.y + stage.height + 1);
      expect(b.x + b.width).toBeLessThanOrEqual(rail.x);
    }
    const apart = (a: typeof graph, b: typeof graph) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    expect(apart(graph, strip)).toBe(true);
    expect(apart(graph, tools)).toBe(true);
    await expect(page.locator('#graph-height')).not.toHaveText('0.0');
  });
});

test.describe('measuring', () => {
  test('the graph and trail follow the first moving thing, or the one chosen', async ({ page }) => {
    desktopOnly();
    await open(page, '#/lab');
    await page.locator('#lab-pick').selectOption('bounce');
    expect((await lab(page)).following).toBe('x-rubber');
    await expect(page.locator('#follow-note')).toContainText('the rubber ball');
    await expect(page.locator('#follow')).toBeDisabled();
    await page.locator('[data-tool="select"]').click();
    await dragWorld(page, [[3, 6], [3, 6]]);
    await page.locator('#follow').click();
    expect((await lab(page)).following).toBe('x-steel');
    await expect(page.locator('#follow-note')).toContainText('the steel ball');
    // Turning both off puts the choice away.
    await page.locator('[data-measure="graph"]').click();
    await page.locator('[data-measure="trace"]').click();
    await expect(page.locator('#graph')).toBeHidden();
    await expect(page.locator('#follow')).toBeHidden();
  });

  test('measuring is offered in the sandbox too, and not at the Little Inventor level', async ({ page }) => {
    await open(page, '#/sandbox');
    await expect(page.locator('#graph')).toBeHidden();
    for (const m of ['velocity', 'centre', 'trace', 'graph']) {
      await page.locator(`[data-measure="${m}"]`).click();
      await expect(page.locator(`[data-measure="${m}"]`)).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(page.locator('#graph')).toBeVisible();
    await page.locator('#play').click();
    await page.waitForTimeout(400);
    await page.locator('#play').click();
    await page.goto('./#/settings');
    await page.locator('[data-complexity="little"]').click();
    await page.goto('./#/sandbox');
    await expect(page.locator('#science')).toBeHidden();
    await expect(page.locator('#graph')).toBeHidden();
  });
});

test.describe('explanations', () => {
  test('Explain says what is happening to a falling block, more fully at each level, and gives way to the properties panel when closed', async ({ page }) => {
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await page.evaluate(() => {
      const g = (window as unknown as { __workshop: { store: { doc: { bodies: unknown[] }; commit(d: unknown): void } } }).__workshop;
      const d = structuredClone(g.store.doc) as { bodies: unknown[] };
      d.bodies.push({ id: 'blk', kind: 'dynamic', material: 'stone', shapes: [{ type: 'box', hw: 0.2, hh: 0.2 }], pose: { x: 0, y: 30, angle: 0 } });
      g.store.commit(d);
    });
    await expect(page.locator('#explain')).toBeHidden();
    await page.locator('#explain-button').click();
    await expect(page.locator('#explain')).toBeVisible();
    await expect(page.locator('#explain-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.rail.right')).toBeHidden();
    await expect(page.locator('#explain-note')).toContainText('Press Play');
    await page.locator('#play').click();
    await page.waitForTimeout(500);
    await page.locator('#play').click();
    await expect(page.locator('#explain-name')).toHaveText('Stone block');
    await expect(page.locator('#explain-headline')).toHaveText('Falling, faster and faster');
    await page.locator('[data-explain-level="little"]').click();
    await expect(page.locator('#explain-lines')).toContainText('Gravity is pulling it down.');
    await expect(page.locator('#explain-lines math')).toHaveCount(0);
    await page.locator('[data-explain-level="explorer"]').click();
    await expect(page.locator('#explain-lines')).toContainText('Gravity pulls it down with 4.1 N');
    await page.locator('[data-explain-level="master"]').click();
    // Formulas are set as mathematics, with a plain reading for screen readers.
    await expect(page.locator('#explain-lines .formula').first()).toHaveAttribute('aria-label', 'W = m × g = 0.42 kg × 9.8 m/s² = 4.1 N');
    expect(await page.locator('#explain-lines math mfrac').count()).toBeGreaterThan(0);
    await expect(page.locator('#explain-lines')).toContainText('Newton’s second law');
    await expect(page.locator('#explain-lines')).toContainText('Energy is conserved');
    // Let it land: the knock is told under "Just happened", with its impulse.
    await page.locator('#play').click();
    await expect(page.locator('#explain-moments li').first()).toContainText('collision with the', { timeout: 15000 });
    await page.locator('#play').click();
    expect(await page.locator('#explain-moments .formula').first().getAttribute('aria-label')).toMatch(/^J = m × Δv = 0\.42 kg × /);
    await page.locator('[data-explain-level="little"]').click();
    await expect(page.locator('#explain-moments li').first()).toContainText(/Thump!|Bump!/);
    await page.locator('[data-explain-level="master"]').click();
    // The whole page is summed up underneath.
    await expect(page.locator('#explain-scene')).toContainText('Gravity');
    await expect(page.locator('#explain-scene')).toContainText('taken together');
    // Looking back to the fall: that moment is explained, and the landing has not happened yet.
    await page.locator('#rewind-slider').evaluate((el) => {
      (el as HTMLInputElement).value = '12';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#explain-headline')).toHaveText('Falling, faster and faster');
    await expect(page.locator('#explain-moments li')).toHaveCount(0);
    await expect(page.locator('#explain-lines .formula').first()).toHaveAttribute('aria-label', 'W = m × g = 0.42 kg × 9.8 m/s² = 4.1 N');
    // Reset: there is nothing to explain until it runs again.
    await page.locator('[data-act="reset"]').click();
    await expect(page.locator('#explain-note')).toContainText('Press Play');
    await expect(page.locator('#explain-moments li')).toHaveCount(0);
    await page.locator('#explain .btn.small').click();
    await expect(page.locator('#explain')).toBeHidden();
    await expect(page.locator('.rail.right')).toBeVisible();
  });

  test('Explain is there for Little Inventors and in a puzzle', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => localStorage.setItem('physics-workshop:v1:prefs', JSON.stringify({ guide: false, complexity: 'little' })));
    await page.reload();
    await open(page, '#/level/w1-01');
    await page.locator('#explain-button').click();
    await expect(page.locator('#explain')).toBeVisible();
    // It starts at the level chosen for the whole game.
    await expect(page.locator('[data-explain-level="little"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#play').click();
    await expect(page.locator('#explain-headline')).not.toHaveText('', { timeout: 5000 });
  });
});

test.describe('forces as special parts', () => {
  test('fan, thruster and magnet are objects on the toolbar, each with its options; water is still given to a drawing', async ({ page }) => {
    await open(page, '#/sandbox');
    for (const [what, name] of [['fan', 'Fan'], ['thruster', 'Thruster'], ['magnet', 'Magnet']] as const) {
      await pick(page, what);
      await expect(page.locator('#panel-title')).toHaveText(name);
      await expect(page.locator('#role-about')).toBeVisible();
      await expect(page.locator('#object-how')).toBeVisible();
      await expect(page.locator('#role-power')).toBeVisible();
      await expect(page.locator('#role-signal')).toBeHidden();
      // An object has no material to choose and no arrow buttons: it is aimed by dragging.
      await expect(page.locator('#skin')).toBeHidden();
      await expect(page.locator('#role-dir')).toBeHidden();
    }
    await tool(page, 'crayon');
    await expect(page.locator('#skin')).toBeVisible();
    await page.locator('#role').selectOption('water');
    await expect(page.locator('#role-about')).toBeVisible();
    await page.locator('#role').selectOption('');
  });

  test('a planet drawn on a page with no gravity pulls a ball in, and a launcher has three strengths', async ({ page }) => {
    desktopOnly();
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await page.locator('[data-gravity="0"]').click();
    await pick(page, 'launcher');
    await expect(page.locator('#role-kick')).toBeVisible();
    await expect(page.locator('[data-kick="11"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-kick="3"]').click();
    await expect(page.locator('[data-kick="3"]')).toHaveAttribute('aria-pressed', 'true');
    await pick(page, 'planet');
    await expect(page.locator('#role-kick')).toBeHidden();
    await expect(page.locator('#role-about')).toContainText('towards its middle');
    // Dragging out from the middle makes a bigger one.
    await dragWorld(page, [[0, 6], [1.5, 6]]);
    await tool(page, 'circle');
    await page.locator('[data-kind="dynamic"]').click();
    await dragWorld(page, [[5, 6], [5.3, 6]]);
    const made = await (await game(page)).evaluate((g) => g.store.doc.bodies.filter((b) => !b.locked).map((b) => ({ id: b.id, role: b.props?.role, kind: b.kind })));
    expect(made.map((m) => [m.role, m.kind])).toEqual([['planet', 'fixed'], [undefined, 'dynamic']]);
    await play(page, 4);
    const ball = await (await game(page)).evaluate((g, id) => g.sim.state(id)!, made[1]!.id);
    // It has fallen sideways onto the planet: nothing else on this page pulls at all.
    expect(Math.hypot(ball.x, ball.y - 6)).toBeLessThan(2.1);
  });

  test('a fan drawn on the page holds a foam ball up', async ({ page }) => {
    desktopOnly();
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    // Pressing and dragging upwards points it up.
    await pick(page, 'fan');
    await dragWorld(page, [[0, 0.35], [0, 1.35]]);
    await tool(page, 'circle');
    await page.locator('[data-kind="dynamic"]').click();
    await page.locator('[data-material="foam"]').click();
    await dragWorld(page, [[0, 2], [0.3, 2]]);
    const made = await (await game(page)).evaluate((g) => g.store.doc.bodies.filter((b) => !b.locked).map((b) => ({ id: b.id, role: b.props?.role, kind: b.kind, material: b.material })));
    expect(made.map((m) => [m.role, m.kind, m.material])).toEqual([['fan', 'fixed', 'steel'], [undefined, 'dynamic', 'foam']]);
    await play(page, 8);
    const ball = await (await game(page)).evaluate((g, id) => g.sim.state(id)!, made[1]!.id);
    expect(ball.y).toBeGreaterThan(4);
    expect(ball.y).toBeLessThan(8);
    expect(Math.abs(ball.x)).toBeLessThan(0.5);
  });
});
