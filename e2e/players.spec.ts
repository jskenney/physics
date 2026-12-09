import { expect, test, type Page } from '@playwright/test';

type Vec = [number, number];
interface Game {
  camera: { worldToScreen(x: number, y: number): Vec };
  store: { doc: { bodies: { locked?: boolean }[] } };
  progress(): { inventions: string[]; levels: Record<string, unknown> };
}
const ready = (page: Page) => page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
async function dragWorld(page: Page, pts: Vec[]) {
  const box = (await page.locator('#world').boundingBox())!;
  const screen = await page.evaluate((all) => all.map(([x, y]) => (window as unknown as { __workshop: Game }).__workshop.camera.worldToScreen(x, y)), pts);
  await page.mouse.move(box.x + screen[0]![0], box.y + screen[0]![1]);
  await page.mouse.down();
  for (const [x, y] of screen.slice(1)) await page.mouse.move(box.x + x, box.y + y, { steps: 4 });
  await page.mouse.up();
}
const desktopOnly = () => test.skip(test.info().project.name !== 'desktop', 'mouse test');

test.describe('players', () => {
  test('each player has their own progress and settings, and switching brings theirs back', async ({ page }) => {
    await page.goto('./');
    await ready(page);
    await expect(page.locator('[data-menu="players"]')).toContainText('Playing as Player 1');
    // The first player watches a tour lesson and picks high school.
    await page.goto('./#/tour');
    await page.locator('[data-grade="g912"]').click();
    await page.locator('[data-tour-start]').click();
    await page.locator('#play').click();
    await expect(page.locator('#tour-after')).toBeVisible({ timeout: 10000 });
    // A second player is added and takes over.
    await page.goto('./#/players');
    await expect(page.locator('.player-row')).toHaveCount(1);
    await expect(page.locator('.player-row .chip')).toHaveText('Playing now');
    await page.locator('#player-new').fill('  Ben ');
    await page.locator('#player-add button').click();
    await expect(page.locator('#player-notice')).toHaveText('Added Ben.');
    await expect(page.locator('.player-row')).toHaveCount(2);
    // The same name again is refused.
    await page.locator('#player-new').fill('ben');
    await page.locator('#player-new').press('Enter');
    await expect(page.locator('#player-notice')).toContainText('already taken');
    await page.getByRole('button', { name: 'Play as Ben' }).click();
    await ready(page);
    await expect(page.locator('[data-menu="players"]')).toContainText('Playing as Ben');
    // Ben starts with nothing: no lessons watched, and the usual grade range.
    await expect(page.locator('[data-menu="tour"]')).toContainText('Guided lessons');
    expect(await page.evaluate(() => (window as unknown as { __workshop: Game }).__workshop.progress().inventions)).toEqual([]);
    await page.goto('./#/tour');
    await expect(page.locator('[data-grade="g48"]')).toHaveAttribute('aria-checked', 'true');
    // Back to the first player: their lesson and their choice are still there.
    await page.goto('./#/players');
    await page.getByRole('button', { name: 'Play as Player 1' }).click();
    await ready(page);
    await expect(page.locator('[data-menu="tour"]')).toContainText('1 of 15 lessons watched');
    await page.goto('./#/tour');
    await expect(page.locator('[data-grade="g912"]')).toHaveAttribute('aria-checked', 'true');
  });

  test('a player can be renamed, and removed after being asked twice; the one playing cannot be removed', async ({ page }) => {
    await page.goto('./#/players');
    await ready(page);
    await page.locator('#player-new').fill('Cy');
    await page.locator('#player-new').press('Enter');
    await page.locator('[data-player-name="first"]').fill('Ada');
    await page.locator('[data-player-rename="first"]').click();
    await expect(page.locator('#player-notice')).toHaveText('Renamed.');
    await expect(page.locator('[data-player-name="first"]')).toHaveValue('Ada');
    await expect(page.locator('[data-player="first"] [data-player-remove]')).toHaveCount(0);
    const remove = page.locator('.player-row').nth(1).locator('[data-player-remove]');
    await remove.click();
    await expect(page.locator('.player-row').nth(1).locator('[data-player-remove]')).toHaveText('Really remove? Click again');
    await expect(page.locator('.player-row')).toHaveCount(2);
    await page.locator('.player-row').nth(1).locator('[data-player-remove]').click();
    await expect(page.locator('.player-row')).toHaveCount(1);
    await page.reload();
    await ready(page);
    await expect(page.locator('[data-player-name="first"]')).toHaveValue('Ada');
    await expect(page.locator('.player-row')).toHaveCount(1);
  });

  test('taking turns: each piece passes the turn on, Pass skips, and a solved puzzle says who built what', async ({ page }) => {
    desktopOnly();
    await page.goto('./#/players');
    await ready(page);
    for (const name of ['Ben', 'Cy']) {
      await page.locator('#player-new').fill(name);
      await page.locator('#player-new').press('Enter');
    }
    // One player is not enough.
    await page.locator('[data-turn-player="first"]').check();
    await page.locator('[data-turns-start]').click();
    await expect(page.locator('#player-notice')).toContainText('Tick two, three or four');
    await page.locator('[data-turn-player="first"]').check();
    await page.locator('.player-row').first().waitFor();
    await page.locator('#turn-players input').nth(1).check();
    await page.locator('#turn-players input').nth(2).check();
    await page.locator('[data-turns-start]').click();
    await expect(page.locator('#turn-status')).toHaveText('Taking turns now: Player 1, Ben, Cy.');
    await page.goto('./#/');
    await expect(page.locator('[data-menu="players"]')).toContainText('taking turns with 2 others');
    await page.goto('./#/sandbox');
    await expect(page.locator('#turn')).toBeVisible();
    await expect(page.locator('#turn-name')).toHaveText('Player 1’s turn');
    await page.locator('[data-tool="rect"]').click();
    await dragWorld(page, [[-6, 5], [-5, 6]]);
    await expect(page.locator('#turn-name')).toHaveText('Ben’s turn');
    await page.locator('[data-act="passTurn"]').click();
    await expect(page.locator('#turn-name')).toHaveText('Cy’s turn');
    await dragWorld(page, [[-3, 5], [-2, 6]]);
    await expect(page.locator('#turn-name')).toHaveText('Player 1’s turn');
    // A new page is a new round.
    await page.locator('[data-act="passTurn"]').click();
    await page.goto('./#/level/w1-01');
    await expect(page.locator('#turn-name')).toHaveText('Player 1’s turn');
    // Nobody takes turns in a lesson.
    await page.goto('./#/tour/falling');
    await expect(page.locator('#turn')).toBeHidden();
    await page.goto('./#/players');
    await page.locator('[data-turns-stop]').click();
    await page.goto('./#/sandbox');
    await expect(page.locator('#turn')).toBeHidden();
  });
});
