import { expect, test, type Page } from '@playwright/test';

type Vec = [number, number];
interface Body { id: string; kind: string; material: string; locked?: boolean; shapes: { type: string; r?: number }[]; pose: { x: number; y: number }; props?: { role?: string; signal?: number } }
interface Joint { id: string; type: string; a: string; b: string | null; anchor: Vec; anchorB?: Vec; params?: { motor?: boolean; motorSpeed?: number; piston?: boolean; waitFor?: number; wheel?: Vec } }
interface Rule { id: string; when: Record<string, number>; join?: string; also?: Record<string, number>; wait: number; then: string; signal: number }
interface Game {
  camera: { zoom: number; worldToScreen(x: number, y: number): Vec };
  sim: { time: number; stepOnce(): void; state(id: string): { x: number; y: number; angle: number; omega: number } | undefined; signals(): boolean[] };
  store: { doc: { bodies: Body[]; joints: Joint[]; automation?: Rule[] }; joint: string | null };
  settings: { power: number | null };
}
const game = (page: Page) => page.evaluateHandle(() => (window as unknown as { __workshop: Game }).__workshop);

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
const doc = async (page: Page) => (await game(page)).evaluate((g) => ({ bodies: g.store.doc.bodies.filter((b) => !b.locked), joints: g.store.doc.joints, rules: g.store.doc.automation ?? [] }));
const desktopOnly = () => test.skip(test.info().project.name !== 'desktop', 'mouse test');
async function play(page: Page, seconds: number) {
  await page.locator('#play').click();
  await page.locator('#play').click();
  await runFor(page, Math.round(60 * seconds));
}
/** An empty sandbox (only its locked ground, whose top is at y = 0). */
async function emptySandbox(page: Page) {
  await open(page, '#/sandbox');
  if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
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

test.describe('the side panels', () => {
  test('the properties panel scrolls inside itself, so its last sections can be reached, and the page behind never moves', async ({ page }) => {
    await open(page, '#/sandbox');
    const sizes = () => page.evaluate(() => {
      const body = document.querySelector<HTMLElement>('.rail.right .rail-body')!;
      const stage = document.querySelector<HTMLElement>('.stage')!;
      return { panel: body.clientHeight, content: body.scrollHeight, scrolled: body.scrollTop, stage: stage.clientHeight, stageScrolled: stage.scrollTop };
    });
    const before = await sizes();
    expect(before.panel).toBeLessThanOrEqual(before.stage);
    expect(before.content).toBeGreaterThan(before.panel);
    // The mouse wheel over the panel scrolls the panel, and does not zoom the page behind it.
    const zoom = await (await game(page)).evaluate((g) => g.camera.zoom);
    const box = (await page.locator('.rail.right .rail-body').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 500);
    await expect.poll(async () => (await sizes()).scrolled).toBeGreaterThan(200);
    expect(await (await game(page)).evaluate((g) => g.camera.zoom)).toBe(zoom);
    // The very last control is reachable and works.
    await page.locator('[data-wind="2"]').click();
    await expect(page.locator('[data-wind="2"]')).toHaveAttribute('aria-pressed', 'true');
    const after = await sizes();
    expect(after.stageScrolled).toBe(0);
    const canvas = (await page.locator('#world').boundingBox())!;
    const stage = (await page.locator('.stage').boundingBox())!;
    expect(canvas.y).toBe(stage.y);
  });

  test('the page can still be drawn on beside and below the tool panel', async ({ page }) => {
    desktopOnly();
    await emptySandbox(page);
    const tools = (await page.locator('.rail.left .rail-body').boundingBox())!;
    const stage = (await page.locator('.stage').boundingBox())!;
    // Straight below the tools, where the tall invisible rail is.
    const y = Math.min(tools.y + tools.height + 40, stage.y + stage.height - 60);
    await page.locator('[data-tool="rect"]').click();
    await page.mouse.move(tools.x + 30, y);
    await page.mouse.down();
    await page.mouse.move(tools.x + 90, y + 40, { steps: 4 });
    await page.mouse.up();
    expect((await doc(page)).bodies).toHaveLength(1);
  });
});

test.describe('gears', () => {
  test('choosing Gear as the special kind turns a drawn box into a real, pinned, round gear', async ({ page }) => {
    desktopOnly();
    await emptySandbox(page);
    await page.locator('[data-tool="rect"]').click();
    await page.locator('#role').selectOption('gear');
    await dragWorld(page, [[-2.5, 3.5], [-1.5, 4.5]]);
    let made = await doc(page);
    expect(made.bodies).toHaveLength(1);
    expect(made.bodies[0]!.props?.role).toBe('gear');
    expect(made.bodies[0]!.kind).toBe('dynamic');
    expect(made.bodies[0]!.shapes).toHaveLength(1);
    expect(made.bodies[0]!.shapes[0]!.type).toBe('circle');
    expect(made.bodies[0]!.shapes[0]!.r).toBeCloseTo(0.5, 1);
    expect(made.joints.map((j) => [j.type, j.a, j.b])).toEqual([['revolute', made.bodies[0]!.id, null]]);
    // It hangs on its axle instead of falling like a block.
    await page.locator('#play').click();
    await runFor(page, 120);
    const at = await (await game(page)).evaluate((g, id) => g.sim.state(id), made.bodies[0]!.id);
    expect(at!.y).toBeCloseTo(4, 1);
    await page.locator('[data-act="reset"]').click();

    // An ordinary block that is selected and then made a gear changes the same way.
    await page.locator('#role').selectOption('');
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[1, 3.5], [2.4, 4.5]]);
    made = await doc(page);
    expect(made.bodies[1]!.shapes[0]!.type).not.toBe('circle');
    await page.locator('[data-tool="select"]').click();
    await clickWorld(page, [1.7, 4]);
    await page.locator('#role').selectOption('gear');
    made = await doc(page);
    expect(made.bodies[1]!.props?.role).toBe('gear');
    expect(made.bodies[1]!.shapes[0]!.type).toBe('circle');
    expect(made.bodies[1]!.shapes[0]!.r).toBeCloseTo(0.7, 1);
    expect(made.joints).toHaveLength(2);
  });

  test('the Gear tool makes a pinned gear, pulls a second one to mesh, and the pair turn opposite ways', async ({ page }) => {
    desktopOnly();
    await emptySandbox(page);
    await expect(page.locator('[data-tool]:visible')).toHaveCount(16);
    await page.locator('[data-tool="gear"]').click();
    await dragWorld(page, [[-2, 4], [-1.5, 4]]);
    // Drawn a little too small to reach: the rim is pulled out to meet the first gear.
    await dragWorld(page, [[-0.2, 4], [0.9, 4]]);
    const made = await doc(page);
    expect(made.bodies.map((b) => b.props?.role)).toEqual(['gear', 'gear']);
    expect(made.joints.map((j) => [j.type, j.b])).toEqual([['revolute', null], ['revolute', null]]);
    const [r1, r2] = made.bodies.map((b) => b.shapes[0]!.r!);
    expect(r1).toBeCloseTo(0.5, 1);
    expect(r1! + r2!).toBeCloseTo(1.8, 1);
    // A motor on the first gear's pin.
    await page.locator('[data-tool="motor"]').click();
    await clickWorld(page, [-2, 4]);
    expect((await doc(page)).joints[0]!.params?.motor).toBe(true);
    await play(page, 1.5);
    const spin = await (await game(page)).evaluate((g, ids) => ids.map((id) => g.sim.state(id)!.omega), made.bodies.map((b) => b.id));
    expect(Math.abs(spin[0]!)).toBeCloseTo(5, 0);
    expect(spin[1]! / spin[0]!).toBeCloseTo(-r1! / r2!, 1);
  });
});

test.describe('sliders and pistons', () => {
  test('the Slider tool lays a track, and the panel turns it into a pusher or a piston', async ({ page }) => {
    desktopOnly();
    await emptySandbox(page);
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[-1, 1], [1, 1.6]]);
    await page.locator('[data-tool="slider"]').click();
    await dragWorld(page, [[0, 1.3], [0, 4.3]]);
    let made = await doc(page);
    expect(made.joints).toHaveLength(1);
    expect(made.joints[0]!.type).toBe('slider');
    expect(made.joints[0]!.anchorB![1]).toBeCloseTo(4.3, 1);
    await expect(page.locator('#panel-title')).toHaveText('Selected: Slider');
    await expect(page.locator('[data-slide="off"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#part-slide-speed')).toBeHidden();
    await expect(page.locator('#part-wait')).toBeHidden();
    // Free: gravity holds it at the bottom of its track.
    await play(page, 1);
    const id = made.bodies[0]!.id;
    const y = async () => (await game(page)).evaluate((g, b) => g.sim.state(b)!.y, id);
    expect(await y()).toBeCloseTo(1.3, 1);
    await page.locator('[data-act="reset"]').click();
    // Pressing Play put the selection away: pick the slider again by clicking its track.
    const pick = async () => {
      await page.locator('[data-tool="select"]').click();
      await clickWorld(page, [0, 3.4]);
      await expect(page.locator('#panel-title')).toHaveText('Selected: Slider');
    };
    await pick();
    await page.locator('[data-slide="push"]').click();
    await expect(page.locator('#part-slide-speed')).toBeVisible();
    await expect(page.locator('#part-wait')).toBeVisible();
    await page.locator('[data-slidespeed="2"]').click();
    made = await doc(page);
    expect(made.joints[0]!.params).toMatchObject({ motor: true, motorSpeed: 2 });
    await play(page, 3);
    expect(await y()).toBeCloseTo(4.3, 1);
    await page.locator('[data-act="reset"]').click();
    await pick();
    await page.locator('[data-slide="piston"]').click();
    expect((await doc(page)).joints[0]!.params?.piston).toBe(true);
    await play(page, 1.5);
    expect(await y()).toBeGreaterThan(4);
    await runFor(page, 90);
    expect(await y()).toBeLessThan(1.6);
    // A short drag is refused with a reason.
    await page.locator('[data-act="reset"]').click();
    await page.locator('[data-tool="slider"]').click();
    await dragWorld(page, [[0.5, 1.3], [0.55, 1.35]]);
    await expect(page.locator('#toast')).toContainText('Drag further');
    expect((await doc(page)).joints).toHaveLength(1);
  });
});

test.describe('pulleys', () => {
  test('drag up to the wheel, click the other end: the heavy side comes down and the light side goes up', async ({ page }) => {
    desktopOnly();
    await emptySandbox(page);
    await page.locator('[data-tool="rect"]').click();
    await page.locator('[data-material="stone"]').click();
    await dragWorld(page, [[-2.5, 3], [-1.5, 4]]);
    await page.locator('[data-material="wood"]').click();
    await dragWorld(page, [[1.5, 0.02], [2.5, 1]]);
    await page.locator('[data-tool="pulley"]').click();
    await dragWorld(page, [[-2, 3.9], [0, 7]]);
    await expect(page.locator('#toast')).toContainText('Now click');
    expect((await doc(page)).joints).toHaveLength(0);
    // The empty page is not a second end.
    await clickWorld(page, [5, 5]);
    await expect(page.locator('#toast')).toContainText('second thing');
    expect((await doc(page)).joints).toHaveLength(0);
    await dragWorld(page, [[-2, 3.9], [0, 7]]);
    await clickWorld(page, [2, 0.9]);
    const made = await doc(page);
    expect(made.joints).toHaveLength(1);
    expect(made.joints[0]).toMatchObject({ type: 'pulley', a: made.bodies[0]!.id, b: made.bodies[1]!.id });
    expect(made.joints[0]!.params!.wheel![1]).toBeCloseTo(7, 1);
    await expect(page.locator('#panel-title')).toHaveText('Selected: Pulley');
    await expect(page.locator('#part-pulley')).toBeVisible();
    await play(page, 2);
    const ys = await (await game(page)).evaluate((g, ids) => ids.map((id) => g.sim.state(id)!.y), made.bodies.map((b) => b.id));
    expect(ys[0]).toBeLessThan(1.5);
    expect(ys[1]).toBeGreaterThan(2);
  });
});

test.describe('automation rules', () => {
  test('rules are written as sentences, kept with the page, and undone like any other edit', async ({ page }) => {
    await emptySandbox(page);
    await expect(page.locator('#rules-count')).toHaveText('Rules');
    await page.locator('#rules-button').click();
    await expect(page.locator('#rules')).toBeVisible();
    await expect(page.locator('#rule-list li')).toHaveCount(1);
    await expect(page.locator('#rule-list li')).toContainText('No rules yet');
    await page.locator('#rule-add').click();
    await expect(page.locator('[data-rule="0"]')).toBeVisible();
    expect((await doc(page)).rules).toEqual([{ id: 'r1', when: { on: 0 }, wait: 0, then: 'on', signal: 1 }]);
    await expect(page.locator('[data-rule="0"] [data-field="also"]')).toBeHidden();
    await page.locator('[data-rule="0"] [data-field="when"]').selectOption('count:2:3');
    await page.locator('[data-rule="0"] [data-field="join"]').selectOption('or');
    await expect(page.locator('[data-rule="0"] [data-field="also"]')).toBeVisible();
    await page.locator('[data-rule="0"] [data-field="also"]').selectOption('off:3');
    await page.locator('[data-rule="0"] [data-field="wait"]').selectOption('2');
    await page.locator('[data-rule="0"] [data-field="then"]').selectOption('reverse');
    await page.locator('[data-rule="0"] [data-field="signal"]').selectOption('0');
    expect((await doc(page)).rules).toEqual([{ id: 'r1', when: { count: 2, times: 3 }, join: 'or', also: { off: 3 }, wait: 2, then: 'reverse', signal: 0 }]);
    // Every list has a name for screen readers.
    expect(await page.locator('#rule-list select:not([aria-label])').count()).toBe(0);
    for (let i = 0; i < 7; i++) await page.locator('#rule-add').click();
    await expect(page.locator('#rule-list li')).toHaveCount(8);
    await expect(page.locator('#rule-add')).toBeDisabled();
    await page.locator('[data-rule-remove="0"]').click();
    await expect(page.locator('#rule-list li')).toHaveCount(7);
    expect((await doc(page)).rules.map((r) => r.id)).toEqual(['r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']);
    await page.keyboard.press('Escape');
    await expect(page.locator('#rules')).toBeHidden();
    await expect(page.locator('#rules-count')).toHaveText('Rules (7)');
    await page.locator('[data-act="undo"]').click();
    expect((await doc(page)).rules).toHaveLength(8);
    // Kept across a reload.
    await page.waitForTimeout(450);
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
    await expect(page.locator('#rules-count')).toHaveText('Rules (8)');
    // Clear takes the rules away with everything else.
    await page.locator('[data-act="clear"]').click();
    expect((await doc(page)).rules).toHaveLength(0);
  });

  test('WHEN a ball lands on the switch THEN wait a second THEN the fan comes on', async ({ page }) => {
    desktopOnly();
    await emptySandbox(page);
    // A switch on the ground, a ball above it, and a fan that works on signal B.
    await page.locator('[data-kind="fixed"]').click();
    await page.locator('#role').selectOption('switch');
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[-4.6, 0.02], [-3.4, 0.25]]);
    await page.locator('#role').selectOption('fan');
    await expect(page.locator('#role-power')).toBeVisible();
    await expect(page.locator('[data-power=""]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-power="1"]').click();
    await page.locator('[data-dir="1"]').click();
    await dragWorld(page, [[3, 0.02], [4.4, 0.5]]);
    await page.locator('#role').selectOption('');
    await page.locator('[data-kind="dynamic"]').click();
    await page.locator('[data-tool="circle"]').click();
    await dragWorld(page, [[-4, 2], [-3.7, 2]]);
    await page.locator('[data-material="foam"]').click();
    await dragWorld(page, [[3.7, 1.2], [4, 1.2]]);
    const made = await doc(page);
    expect(made.bodies.map((b) => [b.props?.role, b.props?.signal])).toEqual([['switch', 0], ['fan', 1], [undefined, undefined], [undefined, undefined]]);
    await page.locator('#rules-button').click();
    await page.locator('#rule-add').click();
    await page.locator('[data-rule="0"] [data-field="wait"]').selectOption('1');
    await page.locator('[data-act="closeRules"]').click();
    const foam = made.bodies[3]!.id;
    const snap = async () => (await game(page)).evaluate((g, id) => ({ t: g.sim.time, on: g.sim.signals(), y: g.sim.state(id)!.y }), foam);
    await play(page, 1.2);
    // The ball has landed on the switch; the fan has not started, so the foam ball lies on the fan.
    let now = await snap();
    expect(now.on.slice(0, 2)).toEqual([true, false]);
    expect(now.y).toBeLessThan(1);
    await runFor(page, 150);
    now = await snap();
    expect(now.on.slice(0, 2)).toEqual([true, true]);
    expect(now.y).toBeGreaterThan(2.5);
    // While running, the rules cannot be changed.
    await page.locator('#rules-button').click();
    await page.locator('[data-rule-remove="0"]').click();
    await expect(page.locator('#toast')).toContainText('Press Reset');
    expect((await doc(page)).rules).toHaveLength(1);
  });

  test('a level made in the Level Creator keeps its rules, and the player can read but not change them', async ({ page }) => {
    await open(page, '#/creator');
    await page.locator('#rules-button').click();
    await page.locator('#rule-add').click();
    await page.locator('[data-act="closeRules"]').click();
    await (await game(page)).evaluate((g) => (g as unknown as { actions: { setChainGoal(n: number): void } }).actions.setChainGoal(1));
    await page.locator('#level-test').click();
    await expect(page.locator('#title')).toContainText('Playing');
    await expect(page.locator('#rules-count')).toHaveText('Rules (1)');
    await page.locator('#rules-button').click();
    await expect(page.locator('[data-rule="0"] [data-field="when"]')).toBeDisabled();
    await expect(page.locator('[data-rule-remove="0"]')).toBeDisabled();
    await expect(page.locator('#rule-add')).toBeHidden();
    expect((await doc(page)).rules).toHaveLength(1);
  });

  test('a puzzle that is about rules lets the player write them, keeps them, and is solved by them', async ({ page }) => {
    await page.goto('./');
    const all = Array.from({ length: 8 }, (_w, w) => Array.from({ length: 10 }, (_n, n) => `w${w + 1}-${String(n + 1).padStart(2, '0')}`)).flat();
    await page.evaluate((solved) => localStorage.setItem('physics-workshop:v1:progress', JSON.stringify({ levels: Object.fromEntries(solved.map((id) => [id, { solved: 1, bestPieces: 2, bestTime: 5 }])), unaided: [], achievements: {}, drawn: 0, parts: 0, inventions: [], marbles: 0 })), all);
    await page.evaluate(() => localStorage.setItem('physics-workshop:v1:prefs', JSON.stringify({ sound: true, complexity: 'little', theme: 'sketchbook', contrast: false, bigButtons: false, reduceMotion: null })));
    await page.reload();
    await open(page, '#/level/w8-01');
    await expect(page.locator('#title')).toContainText('Missing Link');
    // Even at the Little Inventor level, where the free pages do not offer rules: no puzzle is ever locked out.
    await expect(page.locator('#rules-button')).toBeVisible();
    await expect(page.locator('#science')).toBeHidden();
    // Nothing happens without a rule: the weight presses A, and the hatch stays shut.
    await play(page, 4);
    expect(await (await game(page)).evaluate((g) => g.sim.signals().slice(0, 2))).toEqual([true, false]);
    await expect(page.locator('#win')).toBeHidden();
    await page.locator('[data-act="reset"]').click();
    await page.locator('#rules-button').click();
    await page.locator('#rule-add').click();
    // The rule a new one starts as is the very one this puzzle needs: When A is on, turn on B.
    await expect(page.locator('[data-rule="0"] [data-field="when"]')).toHaveValue('on:0');
    await expect(page.locator('[data-rule="0"] [data-field="signal"]')).toHaveValue('1');
    await page.locator('[data-act="closeRules"]').click();
    await page.waitForTimeout(450);
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
    await expect(page.locator('#rules-count')).toHaveText('Rules (1)');
    await page.locator('#play').click();
    await expect(page.locator('#win')).toBeVisible({ timeout: 20_000 });
    await page.locator('[data-act="winClose"]').click();
    await page.locator('[data-act="reset"]').click();
    await page.locator('[data-act="clear"]').click();
    expect((await doc(page)).rules).toHaveLength(0);
    await page.locator('[data-act="undo"]').click();
    expect((await doc(page)).rules).toHaveLength(1);
  });

  test('rules are not offered in puzzles, nor at the Little Inventor level', async ({ page }) => {
    await open(page, '#/level/w1-01');
    await expect(page.locator('#auto-only')).toBeHidden();
    await page.goto('./#/settings');
    await page.locator('[data-complexity="little"]').click();
    await page.goto('./#/sandbox');
    await expect(page.locator('#rules-button')).toBeHidden();
  });
});

test.describe('new worlds', () => {
  test('the map shows eight worlds and 51 puzzles, and the Level Creator offers the new parts', async ({ page }) => {
    await open(page, '#/map');
    await expect(page.locator('h3.world')).toHaveText(['World 1: Doodle Meadows', 'World 2: Tinker Town', 'World 3: Bridgewood Valley', 'World 4: Contraption Factory', 'World 5: Splashwater Islands', 'World 6: Skybound Kingdom', 'World 7: Cosmic Sketchbook', 'World 8: Grand Inventor’s Laboratory']);
    await expect(page.locator('[data-level]')).toHaveCount(51);
    await open(page, '#/creator');
    await expect(page.locator('[data-level-part]')).toHaveCount(9);
    for (const t of ['gear', 'pulley', 'slider']) await expect(page.locator(`[data-level-part="${t}"]`)).toBeAttached();
  });

  test('a puzzle offers only its own parts: Gate Keeper has the Gear and Motor tools and no Special list', async ({ page }) => {
    await page.goto('./');
    const ids = ['w1-01', 'w1-02', 'w1-03', 'w1-04', 'w1-05', 'w1-06', 'w1-07', 'w1-08', 'w1-09', 'w1-10', 'w2-01', 'w2-02', 'w2-03', 'w2-04', 'w2-05', 'w2-06', 'w2-07', 'w2-08', 'w3-01', 'w3-02', 'w3-03', 'w3-04', 'w3-05', 'w3-06', 'w4-01'];
    await page.evaluate((solved) => localStorage.setItem('physics-workshop:v1:progress', JSON.stringify({ levels: Object.fromEntries(solved.map((id) => [id, { solved: 1, bestPieces: 2, bestTime: 5 }])), unaided: [], achievements: {}, drawn: 0, parts: 0, inventions: [], marbles: 0 })), ids);
    await page.reload();
    await open(page, '#/level/w4-02');
    await expect(page.locator('#title')).toContainText('Gate Keeper');
    expect(await page.locator('[data-tool]:visible').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.tool))).toEqual(['crayon', 'line', 'rect', 'circle', 'polygon', 'select', 'eraser', 'motor', 'gear']);
    await expect(page.locator('#special')).toBeHidden();
    // Without a gear the gate stays shut.
    await play(page, 4);
    expect(await (await game(page)).evaluate((g) => g.sim.state('ball')!.x)).toBeLessThan(-6);
  });
});
