import type { Page } from '@playwright/test';
import { expect, test, type World } from './support/fixtures';

/** The launcher page's favicon, decoded (an SVG data URL). */
const favicon = async (page: Page) =>
  decodeURIComponent((await page.locator('link[rel="icon"]').getAttribute('href')) ?? '');

/** Title the browser shows for the window's launcher tab. */
const tabTitle = async (world: World, windowId: number) =>
  (await world.waitForLauncherTab(windowId)).title;

const manageRow = (page: Page, name: string) =>
  page.locator(`[data-testid="manage-row"][data-name="${name}"]`);

test.describe('launcher tab shows the workspace', () => {
  test('unbound window keeps the app identity; opening a workspace shows its name and color', async ({
    world,
  }) => {
    const windowId = await world.createWindow([world.url('a1')]);
    await expect.poll(() => world.webUrlsOf(windowId)).toHaveLength(1);
    const launcher = await world.openLauncherTab(windowId);
    await expect.poll(() => launcher.title()).toBe('OpenWorkspaces');
    expect(await favicon(launcher)).toContain('#0078D4');
    expect(await favicon(launcher)).not.toContain('<text');

    await world.createInLauncher(launcher, 'Work');
    await expect.poll(async () => Boolean(await world.workspaceByName('Work'))).toBe(true);
    const color = (await world.workspaceByName('Work'))!.color.toUpperCase();
    await expect.poll(() => tabTitle(world, windowId)).toBe('Work');
    await expect.poll(() => favicon(launcher)).toContain(`fill="${color}"`);
    expect(await favicon(launcher)).not.toContain('<circle');
    // The browser itself uses the page's icon for the tab.
    const tabId = (await world.waitForLauncherTab(windowId)).id;
    await expect
      .poll(async () => decodeURIComponent(await world.tabFavicon(tabId)))
      .toContain(`fill="${color}"`);
  });

  test('icon chosen in Manage reaches the pinned tab; deleting restores the default', async ({
    world,
  }) => {
    const windowId = await world.createWindow([world.url('t1')]);
    await expect.poll(() => world.webUrlsOf(windowId)).toHaveLength(1);
    const launcher = await world.openLauncherTab(windowId);
    await world.createInLauncher(launcher, 'Travel');
    await expect.poll(() => tabTitle(world, windowId)).toBe('Travel');

    await launcher.getByTestId('manage-workspaces').click();
    await manageRow(launcher, 'Travel').getByTestId('manage-icon').click();
    await launcher.getByTestId('icon-style-badge').click();
    await expect.poll(() => favicon(launcher)).toContain('>T</text>');
    expect(await favicon(launcher)).toContain('<circle');
    await launcher.locator('[data-testid="icon-option"][data-icon="badge:B"]').click();
    await expect.poll(() => favicon(launcher)).toContain('>B</text>');

    await launcher.getByTestId('icon-style-glyph').click();
    await launcher.locator('[data-testid="icon-option"][data-icon="glyph:s:plane"]').click();
    await expect
      .poll(async () => (await world.workspaceByName('Travel'))?.icon)
      .toBe('glyph:s:plane');
    await expect.poll(() => favicon(launcher)).toContain('<path');
    expect(await favicon(launcher)).not.toContain('<text');

    await launcher.keyboard.press('Escape');
    await launcher.getByTestId('manage-select-mode').click();
    await manageRow(launcher, 'Travel').getByTestId('manage-select').check();
    await launcher.getByTestId('manage-delete').click();
    await launcher.getByTestId('manage-confirm-delete').click();
    await expect.poll(() => tabTitle(world, windowId)).toBe('OpenWorkspaces');
    expect(await favicon(launcher)).toContain('#0078D4');
  });
});
