import { expect, test, type Page } from '@playwright/test';

/** Choose a ready-made object from the Objects page of the toolbar, or a tool from the Tools page. */
const pick = async (page: Page, what: string) => {
  await page.locator('[data-tool-tab="objects"]').click();
  await page.locator(`[data-tool="${what}"]`).click();
};

type Vec = [number, number];
interface Game {
  camera: { worldToScreen(x: number, y: number): Vec };
  music: { playing: boolean; notes: number; enabled: boolean };
  narrator: { last: string; enabled: boolean; supported: boolean };
  coach(): number;
  prefs(): { guide: boolean; music: boolean; narration: boolean; bigText: boolean; theme: string };
}
const game = (page: Page) => page.evaluateHandle(() => (window as unknown as { __workshop: Game }).__workshop);
const PREFS = 'physics-workshop:v1:prefs';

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
const desktopOnly = () => test.skip(test.info().project.name !== 'desktop', 'mouse test');
/** Start with chosen settings, as if they had been saved on an earlier visit. */
async function withPrefs(page: Page, prefs: Record<string, unknown>) {
  await page.goto('./');
  await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [PREFS, JSON.stringify(prefs)]);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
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

test.describe('page styles', () => {
  test('all seven can be chosen, each changes the page, and the choice is kept', async ({ page }) => {
    await open(page, '#/settings');
    const ids = ['sketchbook', 'graph', 'chalk', 'blueprint', 'whiteboard', 'watercolour', 'lab'];
    await expect(page.locator('[data-theme-choice]')).toHaveCount(7);
    const seen = new Set<string>();
    for (const id of ids) {
      await page.locator(`[data-theme-choice="${id}"]`).click();
      await expect(page.locator(`[data-theme-choice="${id}"]`)).toHaveAttribute('aria-checked', 'true');
      const look = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, dark: document.documentElement.dataset.dark, paper: getComputedStyle(document.body).backgroundColor, text: getComputedStyle(document.querySelector('.screen h2')!).color }));
      expect(look.theme).toBe(id);
      expect(look.dark).toBe(['chalk', 'blueprint', 'lab'].includes(id) ? 'on' : 'off');
      seen.add(look.paper);
      // Words written on the page stand out from it: light on a dark page, dark on a light one.
      const lum = (rgb: string) => {
        const [r, g, b] = rgb.match(/\d+/g)!.map(Number);
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      expect(Math.abs(lum(look.paper) - lum(look.text)), id).toBeGreaterThan(110);
    }
    expect(seen.size).toBe(7);
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('lab');
  });

  test('a puzzle opens and plays on every style without an error', async ({ page }) => {
    for (const theme of ['blueprint', 'whiteboard', 'watercolour', 'lab']) {
      await withPrefs(page, { theme, guide: false });
      await open(page, '#/level/w1-01');
      await page.locator('#hint-button').click();
      await page.locator('#hint-more').click();
      await page.locator('#hint-more').click();
      await page.locator('#play').click();
      await expect(page.locator('#win')).toBeVisible({ timeout: 20_000 });
    }
  });
});

test.describe('music', () => {
  test('is off to begin with, has its own switch apart from sound, plays when on and stops when off', async ({ page }) => {
    await open(page, '#/settings');
    const state = async () => (await game(page)).evaluate((g) => ({ playing: g.music.playing, notes: g.music.notes }));
    expect(await state()).toEqual({ playing: false, notes: 0 });
    await page.locator('[data-pref="music"]').click();
    await expect(page.locator('[data-pref="music"]')).toHaveAttribute('aria-checked', 'true');
    await expect.poll(async () => (await state()).playing).toBe(true);
    await expect.poll(async () => (await state()).notes).toBeGreaterThan(3);
    // Turning the sound effects off leaves the music alone.
    await page.locator('[data-sound]').click();
    expect((await state()).playing).toBe(true);
    await page.locator('[data-pref="music"]').click();
    expect((await state()).playing).toBe(false);
    const quiet = (await state()).notes;
    await page.waitForTimeout(1200);
    expect((await state()).notes).toBe(quiet);
    expect((await (await game(page)).evaluate((g) => g.prefs())).music).toBe(false);
  });

  test('a saved choice of music starts at the first click, not before', async ({ page }) => {
    await withPrefs(page, { music: true, guide: false });
    const playing = async () => (await game(page)).evaluate((g) => g.music.playing);
    expect(await playing()).toBe(false);
    await page.locator('[data-menu="sandbox"]').click();
    await expect.poll(playing).toBe(true);
  });
});

test.describe('reading aloud', () => {
  test('reads the goal, the hint and the result, and only when switched on', async ({ page }) => {
    // A stand-in voice that writes down what it is asked to say.
    await page.addInitScript(() => {
      const said: string[] = [];
      (window as unknown as { said: string[] }).said = said;
      class Utterance { rate = 1; lang = ''; constructor(public text: string) {} }
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
      Object.defineProperty(window, 'speechSynthesis', { value: { speak: (u: Utterance) => said.push(u.text), cancel: () => {} }, configurable: true });
    });
    const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said);
    await open(page, '#/level/w1-01');
    expect(await said()).toEqual([]);
    await open(page, '#/settings');
    await page.locator('[data-pref="narration"]').click();
    await expect(page.locator('[data-pref="narration"]')).toHaveAttribute('aria-checked', 'true');
    await open(page, '#/level/w1-01');
    expect((await said()).at(-1)).toBe('First Mark. Get the ball to the star.');
    await page.locator('#hint-button').click();
    expect((await said()).at(-1)).toContain(await page.locator('#hint-text').innerText());
    await page.locator('#hint-more').click();
    await page.locator('#hint-more').click();
    await page.locator('[data-act="hintClose"]').click();
    await page.locator('#play').click();
    await expect(page.locator('#win')).toBeVisible({ timeout: 20_000 });
    expect((await said()).at(-1)).toBe('Solved! First Mark.');
    await open(page, '#/lab');
    expect((await said()).at(-1)).toContain('Which lands first');
  });

  test('where the browser has no voice, the switch is not offered and the reason is given', async ({ page }) => {
    await page.addInitScript(() => {
      delete (window as unknown as Record<string, unknown>).speechSynthesis;
      Object.defineProperty(window, 'speechSynthesis', { get: () => undefined, configurable: true });
      delete (Window.prototype as unknown as Record<string, unknown>).speechSynthesis;
    });
    await open(page, '#/settings');
    if (await (await game(page)).evaluate((g) => g.narrator.supported)) test.skip(true, 'this browser insists on having a voice');
    await expect(page.locator('[data-pref="narration"]')).toHaveCount(0);
    await expect(page.locator('.sheet')).toContainText('Reading aloud is not offered');
  });
});

test.describe('bigger writing', () => {
  test('makes the words larger, is kept, and the top bar still fits', async ({ page }) => {
    await open(page, '#/settings');
    const size = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.sheet .note')!).fontSize));
    const before = await size();
    await page.locator('[data-pref="bigText"]').click();
    expect(await size()).toBeGreaterThan(before * 1.12);
    expect(await page.evaluate(() => document.documentElement.dataset.text)).toBe('large');
    for (const width of [1366, 1024]) {
      await page.setViewportSize({ width, height: 720 });
      for (const hash of ['#/level/w1-01', '#/lab', '#/sandbox']) {
        await open(page, hash);
        const outside = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('.bar > *')]
            .filter((el) => el.getBoundingClientRect().width > 0 && (el.getBoundingClientRect().right > innerWidth + 0.5 || el.getBoundingClientRect().left < 0))
            .map((el) => el.id || el.dataset.act || el.tagName),
        );
        expect(outside, `${hash} at ${width}`).toEqual([]);
      }
    }
  });
});

test.describe('melting ice', () => {
  test('ice drawn on the page shrinks while it runs, disappears, and comes back on Reset; other materials do not', async ({ page }) => {
    desktopOnly();
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await expect(page.locator('#ice-note')).toBeHidden();
    await page.locator('[data-material="ice"]').click();
    await expect(page.locator('#ice-note')).toBeVisible();
    await expect(page.locator('#ice-note')).toContainText('Ice melts');
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[-3, 0.02], [-2.4, 0.5]]);
    await page.locator('[data-material="wood"]').click();
    await expect(page.locator('#ice-note')).toBeHidden();
    await dragWorld(page, [[2, 0.02], [2.6, 0.5]]);
    type G = { store: { doc: { bodies: { id: string; material: string; locked?: boolean }[] } }; sim: { stepOnce(): void; state(id: string): { mass: number } | undefined; melted: Map<string, unknown> } };
    const g = await page.evaluateHandle(() => (window as unknown as { __workshop: G }).__workshop);
    const [ice, wood] = await g.evaluate((w) => w.store.doc.bodies.filter((b) => !b.locked).map((b) => b.id));
    await page.locator('#play').click();
    await page.locator('#play').click();
    const massAfter = (steps: number) => g.evaluate((w, [n, a, b]) => { for (let i = 0; i < (n as number); i++) w.sim.stepOnce(); return [w.sim.state(a as string)?.mass ?? 0, w.sim.state(b as string)?.mass ?? 0]; }, [steps, ice, wood] as const);
    const start = await massAfter(1);
    const later = await massAfter(60 * 10);
    expect(later[0]).toBeLessThan(start[0]! * 0.75);
    expect(later[1]).toBeCloseTo(start[1]!, 6);
    // A quarter of a metre thick: gone well inside a minute.
    const end = await massAfter(60 * 40);
    expect(end[0]).toBe(0);
    expect(await g.evaluate((w, id) => w.sim.melted.get(id), ice!)).toBeNull();
    await page.locator('[data-act="step"]').click();
    await page.locator('[data-act="reset"]').click();
    expect((await massAfter(0))[0]).toBeCloseTo(start[0]!, 2);
    // It is still part of the construction: melting never changes what was built.
    expect(await g.evaluate((w) => w.store.doc.bodies.filter((b) => !b.locked).length)).toBe(2);
  });
});

test.describe('temperature, heaters and puddles', () => {
  test('the page starts at 66 °F; freezing stops the melting; a heater and a puddle do what they say', async ({ page }) => {
    desktopOnly();
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await expect(page.locator('[data-temp]')).toHaveCount(5);
    await expect(page.locator('[data-temp="66"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-temp="20"]')).toHaveAttribute('title', /Freezing: 20 °F \(-7 °C\)/);
    type G = { store: { doc: { world: { temperature?: number }; bodies: { id: string; locked?: boolean; props?: { role?: string } }[] } }; sim: { stepOnce(): void; melted: Map<string, unknown>; drops(): { count: number; x: Float32Array } | null; warmth(x: number, y: number): number } };
    const g = await page.evaluateHandle(() => (window as unknown as { __workshop: G }).__workshop);
    await page.locator('[data-material="ice"]').click();
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[-3, 0.02], [-2.5, 0.5]]);
    // A heater, drawn as a fixed block well away from the ice.
    await pick(page, 'heater');
    await expect(page.locator('#role-about')).toContainText('Warms what is near');
    await expect(page.locator('#role-power')).toBeVisible();
    await dragWorld(page, [[5.5, 0.4], [5.5, 0.4]]);
    const made = await g.evaluate((w) => w.store.doc.bodies.filter((b) => !b.locked).map((b) => ({ id: b.id, role: b.props?.role })));
    expect(made.map((m) => m.role)).toEqual([undefined, 'heater']);
    const run = async (seconds: number) => {
      await page.locator('#play').click();
      await page.locator('#play').click();
      return g.evaluate((w, [n, id]) => { for (let i = 0; i < (n as number); i++) w.sim.stepOnce(); return { melted: w.sim.melted.has(id as string), gone: w.sim.melted.get(id as string) === null, water: (() => { const d = w.sim.drops(); return d ? { count: d.count, xs: [...d.x.subarray(0, d.count)] } : { count: 0, xs: [] }; })(), warm: [w.sim.warmth(5.3, 0.5), w.sim.warmth(-2.75, 0.25)] }; }, [seconds * 60, made[0]!.id] as const);
    };
    // Freezing: the ice is too far from the heater to feel it, and does not melt at all.
    await page.locator('[data-temp="20"]').click();
    expect(await g.evaluate((w) => w.store.doc.world.temperature)).toBe(20);
    let out = await run(20);
    expect(out.melted).toBe(false);
    expect(out.water.count).toBe(0);
    expect(out.warm[0]).toBeGreaterThan(160);
    expect(out.warm[1]).toBe(20);
    await page.locator('[data-act="step"]').click();
    await page.locator('[data-act="reset"]').click();
    // Hot: it is gone in well under half a minute, and has turned into water lying on the ground round where it stood.
    await page.locator('[data-temp="120"]').click();
    out = await run(25);
    expect(out.gone).toBe(true);
    expect(out.water.count).toBeGreaterThan(15);
    const mid = out.water.xs.reduce((a, b) => a + b, 0) / out.water.count;
    expect(Math.abs(mid - -2.75)).toBeLessThan(1.5);
    await page.locator('[data-act="step"]').click();
    await page.locator('[data-act="reset"]').click();
    // Back to an ordinary room: the page no longer carries a temperature of its own.
    await page.locator('[data-temp="66"]').click();
    expect(await g.evaluate((w) => 'temperature' in w.store.doc.world)).toBe(false);
  });
});

test.describe('fire', () => {
  test('wood drawn beside a heater catches, burns away and leaves a scorch; the panel says what burns', async ({ page }) => {
    desktopOnly();
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await expect(page.locator('#fire-note')).toContainText('Wood burns');
    await page.locator('[data-material="stone"]').click();
    await expect(page.locator('#fire-note')).toBeHidden();
    await page.locator('[data-material="cardboard"]').click();
    await expect(page.locator('#fire-note')).toContainText('140 °F');
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[0.5, 0.02], [1.1, 0.6]]);
    await pick(page, 'heater');
    await dragWorld(page, [[-0.3, 0.4], [-0.3, 0.4]]);
    type G = { store: { doc: { bodies: { id: string; locked?: boolean }[] } }; sim: { stepOnce(): void; burning(): string[]; scorches(): unknown[]; melted: Map<string, unknown> }; sound: { played: Record<string, number> } };
    const g = await page.evaluateHandle(() => (window as unknown as { __workshop: G }).__workshop);
    const card = await g.evaluate((w) => w.store.doc.bodies.filter((b) => !b.locked)[0]!.id);
    await page.locator('#play').click();
    await page.locator('#play').click();
    const after = (seconds: number) => g.evaluate((w, [n, id]) => { for (let i = 0; i < (n as number); i++) w.sim.stepOnce(); return { burning: w.sim.burning(), gone: w.sim.melted.get(id as string) === null, scorches: w.sim.scorches().length }; }, [seconds * 60, card] as const);
    expect((await after(1)).burning).toEqual([]);
    expect((await after(2)).burning).toEqual([card]);
    await page.locator('[data-act="step"]').click();
    expect(await g.evaluate((w) => w.sound.played.crackle ?? 0)).toBeGreaterThan(0);
    await expect(page.locator('#chain')).toHaveAttribute('title', /something caught fire/);
    const end = await after(20);
    expect(end).toEqual({ burning: [], gone: true, scorches: 1 });
    await page.locator('[data-act="step"]').click();
    await page.locator('[data-act="reset"]').click();
    expect((await after(0)).scorches).toBe(0);
    expect(await g.evaluate((w) => w.store.doc.bodies.filter((b) => !b.locked).length)).toBe(2);
  });
});

test.describe('fire, smoke and fog', () => {
  test('a drawing can be made fire, smoke or fog; fire sets light to cardboard and a tap puts the fire out', async ({ page }) => {
    desktopOnly();
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await page.locator('[data-tool="rect"]').click();
    for (const [role, words, at] of [['smoke', 'hard to see what is inside', -6], ['fog', 'white mist', -3], ['fire', 'never burn down', 0]] as const) {
      await page.locator('#role').selectOption(role);
      await expect(page.locator('#role-about')).toContainText(words);
      await dragWorld(page, [[at, 0.02], [at + 1, 0.8]]);
    }
    await page.locator('#role').selectOption('');
    await page.locator('[data-kind="dynamic"]').click();
    await page.locator('[data-material="cardboard"]').click();
    await dragWorld(page, [[1.3, 0.02], [1.9, 0.6]]);
    await pick(page, 'tap');
    await page.locator('[data-power="0"]').click();
    await dragWorld(page, [[0.5, 3], [0.5, 3]]);
    type G = { store: { doc: { bodies: { id: string; locked?: boolean; props?: { role?: string } }[]; automation?: unknown[] } }; sim: { stepOnce(): void; burning(): string[]; doused(): string[]; setSignal?(i: number, on: boolean): void; state(id: string): { y: number } | undefined } };
    const g = await page.evaluateHandle(() => (window as unknown as { __workshop: G }).__workshop);
    const made = await g.evaluate((w) => w.store.doc.bodies.filter((b) => !b.locked).map((b) => ({ id: b.id, role: b.props?.role })));
    expect(made.map((m) => m.role)).toEqual(['smoke', 'fog', 'fire', undefined, 'tap']);
    await page.locator('#play').click();
    await page.locator('#play').click();
    const after = (steps: number) => g.evaluate((w, n) => { for (let i = 0; i < n; i++) w.sim.stepOnce(); return { burning: w.sim.burning(), doused: w.sim.doused() }; }, steps);
    // The tap waits for signal A, which nothing turns on: the fire burns on and the cardboard catches.
    const lit = await after(240);
    expect(lit.burning).toEqual([made[3]!.id]);
    expect(lit.doused).toEqual([]);
    await page.locator('[data-act="reset"]').click();
    // With the tap always running, the water lands in the flames and puts them out.
    await page.locator('[data-tool-tab="draw"]').click();
    await page.locator('[data-tool="select"]').click();
    await dragWorld(page, [[0.5, 3], [0.5, 3]]);
    await page.locator('[data-power=""]').click();
    await page.locator('#play').click();
    await page.locator('#play').click();
    expect((await after(240)).doused).toEqual([made[2]!.id]);
    // A breeze carries the smoke and the fog along; Reset puts them back.
    await page.locator('[data-act="reset"]').click();
    const xs = () => g.evaluate((w, ids) => ids.map((id) => (w.sim.state(id) as unknown as { x: number }).x), [made[0]!.id, made[1]!.id]);
    const before = await xs();
    await page.locator('[data-wind="1"]').click();
    await page.locator('#play').click();
    await page.locator('#play').click();
    await after(180);
    const blown = await xs();
    expect(blown[0]!).toBeGreaterThan(before[0]! + 1);
    expect(blown[1]!).toBeGreaterThan(before[1]! + 1);
    await page.locator('[data-act="reset"]').click();
    expect(await xs()).toEqual(before);
  });

  test('an electromagnet is an object with a signal: off until the signal comes on', async ({ page }) => {
    desktopOnly();
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await pick(page, 'electromagnet');
    await expect(page.locator('#panel-title')).toHaveText('Electromagnet');
    await expect(page.locator('#role-about')).toContainText('only while its signal is on');
    await expect(page.locator('#role-signal')).toBeVisible();
    await page.locator('[data-signal="1"]').click();
    await dragWorld(page, [[0, 0.3], [0, 0.3]]);
    // A timer on the same signal switches it on after a second.
    await pick(page, 'timer');
    await page.locator('[data-seconds="1"]').click();
    await dragWorld(page, [[-5, 3], [-5, 3]]);
    await page.locator('[data-tool-tab="draw"]').click();
    await page.locator('[data-tool="circle"]').click();
    await page.locator('[data-kind="dynamic"]').click();
    await page.locator('[data-material="steel"]').click();
    await dragWorld(page, [[2, 0.2], [2.18, 0.2]]);
    type G = { store: { doc: { bodies: { id: string; locked?: boolean; props?: { role?: string; signal?: number } }[] } }; sim: { stepOnce(): void; state(id: string): { x: number } | undefined } };
    const g = await page.evaluateHandle(() => (window as unknown as { __workshop: G }).__workshop);
    const made = await g.evaluate((w) => w.store.doc.bodies.filter((b) => !b.locked).map((b) => ({ id: b.id, role: b.props?.role, signal: b.props?.signal })));
    expect(made.map((m) => [m.role, m.signal])).toEqual([['electromagnet', 1], ['timer', 1], [undefined, undefined]]);
    await page.locator('#play').click();
    await page.locator('#play').click();
    const ballAfter = (steps: number) => g.evaluate((w, [n, id]) => { for (let i = 0; i < (n as number); i++) w.sim.stepOnce(); return w.sim.state(id as string)!.x; }, [steps, made[2]!.id] as const);
    expect(await ballAfter(45)).toBeGreaterThan(1.8);
    expect(await ballAfter(200)).toBeLessThan(1.2);
  });
});

test.describe('loose water', () => {
  test('a drawing of loose water pours when Play is pressed, and a tap pours more; Reset puts the drawing back', async ({ page }) => {
    desktopOnly();
    await open(page, '#/sandbox');
    if (await page.locator('[data-act="clear"]').isEnabled()) await page.locator('[data-act="clear"]').click();
    await page.locator('[data-kind="fixed"]').click();
    await page.locator('#role').selectOption('liquid');
    await expect(page.locator('#role-about')).toContainText('drops of water');
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[-2, 2], [0, 3]]);
    // A tap comes pointing down.
    await pick(page, 'tap');
    await expect(page.locator('#role-power')).toBeVisible();
    await dragWorld(page, [[3.25, 4.2], [3.25, 4.2]]);
    type G = { store: { doc: { bodies: { id: string; locked?: boolean; props?: { role?: string } }[] } }; sim: { stepOnce(): void; drops(): { count: number; y: Float32Array } | null; state(id: string): unknown } };
    const g = await page.evaluateHandle(() => (window as unknown as { __workshop: G }).__workshop);
    const made = await g.evaluate((w) => w.store.doc.bodies.filter((b) => !b.locked).map((b) => ({ id: b.id, role: b.props?.role })));
    expect(made.map((m) => m.role)).toEqual(['liquid', 'tap']);
    // Nothing is loose until Play.
    expect(await g.evaluate((w) => w.sim.drops())).toBeNull();
    await page.locator('#play').click();
    await page.locator('#play').click();
    const after = (steps: number) => g.evaluate((w, n) => { for (let i = 0; i < n; i++) w.sim.stepOnce(); const d = w.sim.drops()!; return { count: d.count, top: Math.max(...d.y.subarray(0, d.count)) }; }, steps);
    const start = await after(1);
    // Two square metres of water is about 160 drops.
    expect(start.count).toBeGreaterThan(140);
    expect(start.count).toBeLessThan(190);
    const later = await after(180);
    // The tap has added to it, and the block of water has fallen and spread out along the ground.
    expect(later.count).toBeGreaterThan(start.count + 80);
    expect(await g.evaluate((w, id) => w.sim.state(id), made[0]!.id)).toBeUndefined();
    await page.locator('[data-act="step"]').click();
    await expect(page.locator('#chain')).toHaveAttribute('title', /water poured/);
    await page.locator('[data-act="reset"]').click();
    expect(await g.evaluate((w) => w.sim.drops())).toBeNull();
    expect(await g.evaluate((w) => w.store.doc.bodies.filter((b) => !b.locked).length)).toBe(2);
  });
});

test.describe('first steps', () => {
  // These tests are about a brand-new player, so they start with nothing saved at all.
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a new player is walked through draw, play and reset, each tip put away by doing it', async ({ page }) => {
    desktopOnly();
    await open(page, '#/level/w1-01');
    await expect(page.locator('#coach')).toBeVisible();
    await expect(page.locator('#coach-steps')).toHaveText('Step 1 of 3');
    await expect(page.locator('#coach-text')).toContainText('Draw a line or a shape');
    await expect(page.locator('[data-tool="crayon"]')).toHaveClass(/coached/);
    // The tip is out of the way of the drawing: it does not cover the ball, the star or the ground.
    const card = (await page.locator('#coach').boundingBox())!;
    const canvas = (await page.locator('#world').boundingBox())!;
    const ball = await (await game(page)).evaluate((g) => g.camera.worldToScreen(-4, 4));
    expect(canvas.y + ball[1]).toBeGreaterThan(card.y + card.height);
    await page.locator('[data-tool="line"]').click();
    await dragWorld(page, [[-3.4, 4.2], [0.5, 1.2]]);
    await expect(page.locator('#coach-steps')).toHaveText('Step 2 of 3');
    await expect(page.locator('#play')).toHaveClass(/coached/);
    await expect(page.locator('[data-tool="crayon"]')).not.toHaveClass(/coached/);
    await page.locator('#play').click();
    await expect(page.locator('#coach-steps')).toHaveText('Step 3 of 3');
    await expect(page.locator('#coach-text')).toContainText('Hint');
    await page.locator('#play').click();
    await page.locator('[data-act="reset"]').click();
    await expect(page.locator('#coach')).toBeHidden();
    expect(await page.locator('.coached').count()).toBe(0);
    expect((await (await game(page)).evaluate((g) => g.prefs())).guide).toBe(false);
    // It does not come back.
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
    await expect(page.locator('#coach')).toBeHidden();
    await open(page, '#/sandbox');
    await expect(page.locator('#coach')).toBeHidden();
  });

  test('it can be skipped, shows in the Sandbox too, and can be asked for again in Settings', async ({ page }) => {
    await open(page, '#/sandbox');
    await expect(page.locator('#coach')).toBeVisible();
    // Other puzzles and pages are left alone.
    await open(page, '#/marbles');
    await expect(page.locator('#coach')).toBeHidden();
    await open(page, '#/sandbox');
    await page.locator('[data-act="coachSkip"]').click();
    await expect(page.locator('#coach')).toBeHidden();
    await open(page, '#/level/w1-01');
    await expect(page.locator('#coach')).toBeHidden();
    await open(page, '#/settings');
    await expect(page.locator('[data-pref="guide"]')).toHaveAttribute('aria-checked', 'false');
    await page.locator('[data-pref="guide"]').click();
    await open(page, '#/level/w1-01');
    await expect(page.locator('#coach')).toBeVisible();
    // Solving the puzzle also puts it away for good.
    await page.locator('#hint-button').click();
    await page.locator('#hint-more').click();
    await page.locator('#hint-more').click();
    await page.locator('#play').click();
    await expect(page.locator('#win')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#coach')).toBeHidden();
    expect((await (await game(page)).evaluate((g) => g.prefs())).guide).toBe(false);
  });
});
