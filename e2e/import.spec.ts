import { expect, test, type World } from './support/fixtures';
import type { Page } from '@playwright/test';

const row = (page: Page, windowId: number) =>
  page.locator(`[data-testid="candidate"][data-window-id="${windowId}"]`);

async function windowWith(world: World, names: string[]): Promise<number> {
  const id = await world.createWindow(names.map((n) => world.url(n)));
  await expect.poll(() => world.webUrlsOf(id)).toHaveLength(names.length);
  return id;
}

test.describe('import windows', () => {
  test('imports selected open windows from the launcher entry point', async ({ world }) => {
    const home = await world.firstWindowId();
    const alpha = await windowWith(world, ['a1', 'a2']);
    const beta = await windowWith(world, ['b1']);

    const launcher = await world.openLauncherTab(home);
    const pagePromise = world.context.waitForEvent('page', (p) => p.url().includes('import.html'));
    await launcher.getByTestId('import-windows').click();
    const page = await pagePromise;
    await expect(page.getByTestId('import-page')).toBeVisible();
    await expect(row(page, alpha)).toBeVisible();
    await expect(row(page, beta)).toBeVisible();

    await row(page, alpha).getByTestId('candidate-select').check();
    await row(page, alpha).getByTestId('candidate-name').fill('Alpha');
    await row(page, beta).getByTestId('candidate-select').check();
    await row(page, beta).getByTestId('candidate-name').fill('Beta');
    await row(page, beta).getByTestId('candidate-close-after').check();
    await page.getByTestId('import-selected').click();
    await expect(page.getByTestId('imported')).toHaveCount(2);

    const alphaWs = await world.workspaceByName('Alpha');
    const betaWs = await world.workspaceByName('Beta');
    expect(alphaWs?.tabs.map((t) => t.url)).toEqual([world.url('a1'), world.url('a2')]);
    expect(betaWs?.tabs.map((t) => t.url)).toEqual([world.url('b1')]);
    await expect.poll(() => world.bindings()).toEqual({ [String(alpha)]: alphaWs!.id });
    await expect.poll(() => world.windowIds()).not.toContain(beta);
    await expect(row(page, alpha)).toHaveCount(0);
  });

  test('guided capture imports a window opened while watching', async ({ world }) => {
    const home = await world.firstWindowId();
    const page = await world.openExtensionPage('import.html', home);
    await page.getByTestId('start-watching').click();
    await expect(page.getByTestId('watching')).toBeVisible();
    await expect(page.getByTestId('no-new-windows')).toBeVisible();

    const opened = await windowWith(world, ['e1', 'e2', 'e3']);
    const candidate = page.getByTestId('new-windows').locator(`[data-window-id="${opened}"]`);
    await expect(candidate).toBeVisible();
    await expect(candidate.getByTestId('candidate-select')).toBeEnabled({ timeout: 10_000 });
    await candidate.getByTestId('candidate-name').fill('From Edge');
    await candidate.getByTestId('candidate-select').check();
    await page.getByTestId('import-selected').click();
    await expect(page.getByTestId('imported')).toHaveText('Imported "From Edge".');
    expect((await world.workspaceByName('From Edge'))?.tabs).toHaveLength(3);

    await page.getByTestId('stop-watching').click();
    await expect(page.getByTestId('start-watching')).toBeVisible();
  });

  test('re-importing updates the similar closed workspace', async ({ world }) => {
    const home = await world.firstWindowId();
    const original = await windowWith(world, ['p', 'q', 'r', 's', 't']);
    const launcher = await world.openLauncherTab(original);
    await launcher.getByTestId('new-workspace').click();
    await launcher.getByTestId('new-name').fill('Work');
    await launcher.getByTestId('new-name').press('Enter');
    await expect.poll(async () => (await world.workspaceByName('Work'))?.tabs.length).toBe(5);
    const workId = (await world.workspaceByName('Work'))!.id;
    await world.closeWindow(original);
    await expect.poll(() => world.bindings()).toEqual({});

    const copy = await windowWith(world, ['p', 'q', 'r', 's', 'u']);
    const page = await world.openExtensionPage('import.html', home);
    await expect(row(page, copy).getByTestId('candidate-similar')).toHaveText('Looks like "Work".');
    await row(page, copy).getByTestId('candidate-update').check();
    await row(page, copy).getByTestId('candidate-select').check();
    await page.getByTestId('import-selected').click();
    await expect(page.getByTestId('imported')).toHaveText('Imported "Work".');
    await expect.poll(() => world.bindings()).toEqual({ [String(copy)]: workId });
    await expect
      .poll(async () => (await world.workspaces())[workId]?.tabs.map((t) => t.url).at(-1))
      .toBe(world.url('u'));
    expect(Object.keys(await world.workspaces())).toEqual([workId]);
  });
});
