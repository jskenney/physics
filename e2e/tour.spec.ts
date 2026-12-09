import { expect, test, type Page } from '@playwright/test';

async function ready(page: Page) {
  await page.waitForFunction(() => !!(window as unknown as { __workshop?: unknown }).__workshop);
}

test.describe('Physics Tour', () => {
  test('is with the other buttons at the bottom of the main menu, and lists its lessons by topic for a chosen grade range', async ({ page }) => {
    await page.goto('./');
    await ready(page);
    const first = page.locator('.menu-list a').last();
    await expect(first).toHaveAttribute('data-menu', 'tour');
    await expect(first).toContainText('Physics Tour');
    await expect(first).toContainText('Guided lessons');
    // It is an ordinary button, below the rest; Adventure stays the one that stands out.
    await expect(first).not.toHaveClass(/primary/);
    await expect(page.locator('[data-menu="adventure"]')).toHaveClass(/primary/);
    await first.click();
    await expect(page.locator('.sheet h2')).toHaveText('Physics Tour');
    await expect(page.locator('[data-grade]')).toHaveCount(3);
    await expect(page.locator('[data-grade="g48"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-lesson]')).toHaveCount(15);
    await expect(page.locator('[data-tour-start]')).toContainText('Lesson 1: Falling');
    // The choice of grades is remembered.
    await page.locator('[data-grade="g912"]').click();
    await expect(page.locator('[data-grade="g912"]')).toHaveAttribute('aria-checked', 'true');
    await page.reload();
    await ready(page);
    await expect(page.locator('[data-grade="g912"]')).toHaveAttribute('aria-checked', 'true');
  });

  test('a lesson runs its demonstration with the idea, formulas, explanation and graph, says what happened, and leads to the next', async ({ page }) => {
    await page.goto('./#/tour');
    await ready(page);
    await page.locator('[data-grade="g912"]').click();
    await page.locator('[data-tour-start]').click();
    await expect(page.locator('#title')).toHaveText('Physics Tour');
    await expect(page.locator('#tour')).toBeVisible();
    await expect(page.locator('#tour-count')).toHaveText('Lesson 1 of 15 · Motion');
    await expect(page.locator('#tour-title')).toHaveText('Falling');
    await expect(page.locator('#tour-idea')).toContainText('Newton’s second law');
    // High school gets the formulas, typeset, with a plain reading.
    await expect(page.locator('#tour-formulas')).toBeVisible();
    await expect(page.locator('#tour-formulas')).toHaveAttribute('aria-label', /v = g t; d = ½ g t²/);
    expect(await page.locator('#tour-formulas math').count()).toBe(4);
    // The tools give way to the lesson, the explanation is open at the Formulas level, and there is a graph.
    await expect(page.locator('.rail.left')).toBeHidden();
    await expect(page.locator('[data-act="clear"]')).toBeHidden();
    await expect(page.locator('#explain')).toBeVisible();
    await expect(page.locator('[data-explain-level="master"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#graph')).toBeVisible();
    await expect(page.locator('#tour-after')).toBeHidden();
    await expect(page.locator('#tour-go')).toBeVisible();
    await page.locator('#play').click();
    await expect(page.locator('#explain-name')).toHaveText('Steel ball');
    // Once it has run its course the lesson says what happened, and the lesson is marked as watched.
    await expect(page.locator('#tour-after')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#tour-why')).toContainText('Constant acceleration gives v = gt');
    expect(await page.evaluate(() => (window as unknown as { __workshop: { progress(): { inventions: string[] } } }).__workshop.progress().inventions)).toContain('tour-falling');
    await expect(page.locator('#tour-back')).toHaveText('‹ Lessons');
    await page.locator('#tour-next').click();
    await expect(page.locator('#tour-count')).toHaveText('Lesson 2 of 15 · Forces');
    await expect(page.locator('#tour-after')).toBeHidden();
    await page.locator('#tour-back').click();
    await expect(page.locator('#tour-title')).toHaveText('Falling');
    // Back on the list the lesson is ticked and the tour carries on from the next one.
    await page.locator('#back').click();
    await expect(page.locator('[data-lesson="falling"]')).toHaveClass(/solved/);
    await expect(page.locator('[data-tour-start]')).toContainText('Lesson 2');
    await page.locator('.sheet a.btn').first().click();
    await expect(page.locator('[data-menu="tour"]')).toContainText('1 of 15 lessons watched');
  });

  test('the same lesson is written differently for each range: plain words for the youngest, no formulas or graph', async ({ page }) => {
    await page.goto('./#/tour/pendulum');
    await ready(page);
    await expect(page.locator('#tour-title')).toHaveText('Pendulums');
    await expect(page.locator('[data-tour-grade="g48"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tour-idea')).toContainText('period');
    await expect(page.locator('#tour-formulas')).toBeVisible();
    await expect(page.locator('#graph')).toBeVisible();
    await expect(page.locator('[data-explain-level="explorer"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-tour-grade="k3"]').click();
    await expect(page.locator('#tour-idea')).toContainText('like swings');
    await expect(page.locator('#tour-formulas')).toBeHidden();
    await expect(page.locator('#graph')).toBeHidden();
    await expect(page.locator('[data-explain-level="little"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-tour-grade="g912"]').click();
    await expect(page.locator('#tour-idea')).toContainText('simple harmonic motion');
    await expect(page.locator('#tour-formulas')).toHaveAttribute('aria-label', /T = 2 π √\(L \/ g\)/);
    // The last lesson finishes back at the list; an unknown lesson goes there too.
    await page.goto('./#/tour/heat');
    await expect(page.locator('#tour-next')).toHaveText('Finish ✓');
    await page.goto('./#/tour/nonsense');
    await expect(page.locator('.sheet h2')).toHaveText('Physics Tour');
    // A lesson leaves the Sandbox as it was: the explanation is closed and the tools are back.
    await page.goto('./#/sandbox');
    await expect(page.locator('#tour')).toBeHidden();
    await expect(page.locator('#explain')).toBeHidden();
    await expect(page.locator('.rail.left')).toBeVisible();
    await expect(page.locator('[data-act="clear"]')).toBeVisible();
  });
});
