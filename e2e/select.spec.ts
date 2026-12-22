import { test, expect, type App } from './fixtures';

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

test.describe('Multi-select (⌘-click / ⌘-drag)', () => {
  test.beforeEach(async ({ app }) => {
    test.skip(app.phone, 'mouse only');
    await app.goto();
    await app.seed([
      { title: 'Alpha', date: '2026-11-17' },
      { title: 'Beta', date: '2026-11-18' },
      { title: 'Gamma', date: '2026-11-20' },
      { title: 'Trip', date: '2026-11-24', endDate: '2026-11-26' },
    ]);
  });

  const bar = (app: App) => app.page.getByTestId('selection-bar');
  const mod = { modifiers: [MOD as 'Meta' | 'Control'] };

  test('⌘-click toggles cards; a plain click ends the selection; Esc clears', async ({ app, page }) => {
    await app.card('2026-11-17', 'Alpha').click(mod);
    await app.bar('Trip').click(mod);
    await expect(bar(app)).toContainText('2 selected');
    await expect(app.peek).toBeHidden();
    await app.card('2026-11-17', 'Alpha').click(mod);
    await expect(bar(app)).toContainText('1 selected');
    await page.keyboard.press('Escape');
    await expect(bar(app)).toBeHidden();
    await app.card('2026-11-17', 'Alpha').click(mod);
    await app.card('2026-11-18', 'Beta').click();
    await expect(app.peek).toBeVisible();
    await expect(bar(app)).toBeHidden();
  });

  test('⌘-drag selects what the rectangle touches (also starting on a card); ⌫ deletes; undo restores', async ({ app, page }) => {
    const from = await app.center(app.card('2026-11-17', 'Alpha'));
    const to = await app.center(app.bar('Trip'));
    await page.keyboard.down(MOD);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await expect(page.getByTestId('marquee')).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up(MOD);
    await expect(page.getByTestId('marquee')).toBeHidden();
    // Tue 17 → Thu 26: Gamma (Fri 20) is outside the rectangle.
    await expect(bar(app)).toContainText('3 selected');
    await expect(app.card('2026-11-20', 'Gamma')).not.toHaveAttribute('data-selected', 'true');
    expect((await app.task('Alpha'))?.date).toBe('2026-11-17');
    await page.screenshot({ path: 'test-results/select.png' });
    await page.keyboard.press('Backspace');
    await expect(bar(app)).toBeHidden();
    await expect.poll(async () => (await app.tasks()).map((t) => t.title)).toEqual(['Gamma']);
    await app.toast.getByText('Undo').click();
    await expect.poll(async () => (await app.tasks()).length).toBe(4);
  });

  test('toolbar: shift, set time, move to a day', async ({ app, page }) => {
    await app.card('2026-11-17', 'Alpha').click(mod);
    await app.card('2026-11-18', 'Beta').click(mod);
    await page.getByTestId('batch-date').click();
    await page.getByRole('button', { name: '1 week later' }).click();
    await expect(app.card('2026-11-24', 'Alpha')).toBeVisible();
    await expect(app.card('2026-11-25', 'Beta')).toBeVisible();
    await page.screenshot({ path: 'test-results/select-move.png' });
    await page.getByTestId('batch-date-panel').getByRole('gridcell', { name: /November 27/ }).click();
    await expect(app.card('2026-11-27', 'Beta')).toBeVisible();
    await page.getByTestId('batch-time').click();
    await page.getByTestId('batch-time-input').fill('3pm');
    await page.getByTestId('batch-time-input').press('Enter');
    await expect.poll(async () => (await app.task('Alpha'))?.time).toBe('15:00');
    expect((await app.task('Beta'))?.time).toBe('15:00');
    await expect(bar(app)).toContainText('2 selected');
  });

  test('dragging one selected card moves them all by the same days', async ({ app }) => {
    await app.card('2026-11-17', 'Alpha').click(mod);
    await app.card('2026-11-18', 'Beta').click(mod);
    await app.drag(app.card('2026-11-17', 'Alpha'), app.cell('2026-11-19'));
    await expect(app.card('2026-11-19', 'Alpha')).toBeVisible();
    await expect(app.card('2026-11-20', 'Beta')).toBeVisible();
    await expect(bar(app)).toContainText('2 selected');
  });
});
