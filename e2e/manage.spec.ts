import type { Page } from '@playwright/test';
import { expect, test, type World } from './support/fixtures';

async function workspace(world: World, name: string, pages: string[]) {
  const windowId = await world.createWindow(pages.map((p) => world.url(p)));
  await expect.poll(() => world.webUrlsOf(windowId)).toHaveLength(pages.length);
  const launcher = await world.openLauncherTab(windowId);
  await world.createInLauncher(launcher, name);
  await expect
    .poll(async () => (await world.workspaceByName(name))?.tabs.length, { timeout: 15_000 })
    .toBe(pages.length);
  return { id: (await world.workspaceByName(name))!.id, windowId, launcher };
}

const listed = (page: Page) => page.getByTestId('workspace-name').allTextContents();
const manageRow = (page: Page, name: string) =>
  page.locator(`[data-testid="manage-row"][data-name="${name}"]`);

test.describe('manage workspaces', () => {
  test('reorder with buttons shows in another window', async ({ world }) => {
    const alpha = await workspace(world, 'Alpha', ['a1']);
    await workspace(world, 'Beta', ['b1']);
    const gamma = await workspace(world, 'Gamma', ['g1']);

    const launcher = await world.openLauncherTab(alpha.windowId);
    await launcher.getByTestId('manage-workspaces').click();
    await manageRow(launcher, 'Alpha').getByTestId('manage-down').click();
    await expect
      .poll(() =>
        launcher
          .getByTestId('manage-name')
          .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value)),
      )
      .toEqual(['Beta', 'Alpha', 'Gamma']);
    await launcher.getByTestId('manage-done').click();

    const other = await world.openLauncherTab(gamma.windowId);
    await expect.poll(() => listed(other)).toEqual(['Beta', 'Alpha', 'Gamma']);
  });

  test('Name A-Z keeps a new workspace sorted; Manual restores the order', async ({ world }) => {
    const zulu = await workspace(world, 'Zulu', ['z1']);
    await workspace(world, 'Mike', ['m1']);
    const launcher = await world.openLauncherTab(zulu.windowId);
    await launcher.getByTestId('manage-workspaces').click();
    await launcher.getByTestId('manage-sort').selectOption('name-asc');
    await expect(launcher.getByTestId('manage-sorted-hint')).toBeVisible();
    await launcher.getByTestId('manage-done').click();
    await expect.poll(() => listed(launcher)).toEqual(['Mike', 'Zulu']);

    await workspace(world, 'Alpha', ['a1']);
    await expect.poll(() => listed(launcher)).toEqual(['Alpha', 'Mike', 'Zulu']);

    await launcher.getByTestId('manage-workspaces').click();
    await launcher.getByTestId('manage-sort').selectOption('manual');
    await launcher.getByTestId('manage-done').click();
    await expect.poll(() => listed(launcher)).toEqual(['Zulu', 'Mike', 'Alpha']);
  });

  test('bulk delete takes a backup that restores the workspaces', async ({ world }) => {
    const home = await world.firstWindowId();
    const one = await workspace(world, 'One', ['o1']);
    await workspace(world, 'Two', ['t1']);
    await workspace(world, 'Three', ['h1']);
    const launcher = await world.openLauncherTab(one.windowId);
    await launcher.getByTestId('manage-workspaces').click();
    await launcher.getByTestId('manage-select-mode').click();
    await manageRow(launcher, 'One').getByTestId('manage-select').check();
    await manageRow(launcher, 'Three').getByTestId('manage-select').check();
    await launcher.getByTestId('manage-delete').click();
    await expect(launcher.getByTestId('manage-confirm')).toContainText('Delete 2 workspaces?');
    await launcher.getByTestId('manage-confirm-delete').click();
    await expect
      .poll(async () => Object.values(await world.workspaces()).map((w) => w.name))
      .toEqual(['Two']);

    const options = await world.openExtensionPage('options.html', home);
    await expect(options.getByTestId('backup')).toHaveCount(1);
    await expect(options.getByTestId('backup')).toContainText('Before deleting workspaces');
    await options.getByTestId('restore-backup').click();
    await options.getByTestId('confirm-restore').click();
    await expect
      .poll(async () =>
        Object.values(await world.workspaces())
          .map((w) => w.name)
          .sort(),
      )
      .toEqual(['One', 'Three', 'Two']);
  });
});
