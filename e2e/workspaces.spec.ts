import { expect, test } from './support/fixtures';

test.describe('workspace lifecycle', () => {
  test('create from window, capture navigation, close and reopen with the same tabs', async ({
    world,
  }) => {
    const windowId = await world.firstWindowId();
    const [first] = (await world.tabsOf(windowId)).filter(
      (t) => !t.url.startsWith(world.launcherUrl),
    );
    await world.sw.evaluate(([id, url]) => chrome.tabs.update(id, { url }), [
      first!.id,
      world.url('a'),
    ] as const);
    await world.createTab(windowId, world.url('b'));
    await expect.poll(() => world.webUrlsOf(windowId)).toEqual([world.url('a'), world.url('b')]);

    const launcher = await world.openLauncherTab(windowId);
    await world.createInLauncher(launcher, 'Research');
    const row = launcher.getByTestId('workspace-row').filter({ hasText: 'Research' });
    await expect(row.getByTestId('pill-current')).toBeVisible();
    await expect(row).toContainText('2 tabs');

    // Navigation is captured automatically.
    await world.sw.evaluate(([id, url]) => chrome.tabs.update(id, { url }), [
      first!.id,
      world.url('c'),
    ] as const);
    await expect
      .poll(async () => (await world.workspaceByName('Research'))?.tabs.map((t) => t.url))
      .toEqual([world.url('c'), world.url('b')]);

    // Keep the browser alive with a second window, then close the workspace window.
    const other = await world.createWindow([world.url('other')]);
    await world.closeWindow(windowId);
    await expect.poll(() => world.bindings()).toEqual({});
    expect((await world.workspaceByName('Research'))?.tabs.map((t) => t.url)).toEqual([
      world.url('c'),
      world.url('b'),
    ]);

    // Reopen from the other window's launcher tab.
    const otherLauncher = await world.openLauncherTab(other);
    const closedRow = otherLauncher.getByTestId('workspace-row').filter({ hasText: 'Research' });
    await expect(closedRow).toHaveAttribute('data-status', 'closed');
    await closedRow.getByTestId('open-workspace').click();
    await expect.poll(async () => Object.keys(await world.bindings()).length).toBe(1);
    const reopened = Number(Object.keys(await world.bindings())[0]);
    expect(reopened).not.toBe(other);
    await expect.poll(() => world.webUrlsOf(reopened)).toEqual([world.url('c'), world.url('b')]);
    await world.waitForLauncherTab(reopened);
  });

  test('selecting an open workspace focuses its window without creating another', async ({
    world,
  }) => {
    const w1 = await world.firstWindowId();
    const launcher1 = await world.openLauncherTab(w1);
    await world.createInLauncher(launcher1, 'Alpha');
    await expect(launcher1.getByTestId('pill-current')).toBeVisible();

    const w2 = await world.createWindow([world.url('x')]);
    const launcher2 = await world.openLauncherTab(w2);
    const row = launcher2.getByTestId('workspace-row').filter({ hasText: 'Alpha' });
    await expect(row.getByTestId('pill-open')).toBeVisible();
    const before = (await world.windowIds()).length;
    await row.getByTestId('open-workspace').click();
    // Dismissed: the launcher tab is no longer active in its window.
    await expect
      .poll(async () => (await world.tabsOf(w2)).find((t) => t.active)?.url)
      .toBe(world.url('x'));
    expect((await world.windowIds()).length).toBe(before);
  });

  test('rename, recolor and delete from the popup page', async ({ world }) => {
    const windowId = await world.firstWindowId();
    const popup = await world.openExtensionPage('popup.html', windowId);
    await world.createInLauncher(popup, 'Temp');
    const row = popup.getByTestId('workspace-row').filter({ hasText: 'Temp' });
    await expect(row).toBeVisible();

    await row.hover();
    await row.getByTestId('more').click();
    await popup.getByTestId('menu-rename').click();
    await popup.getByTestId('rename-input').fill('  Deep Research ');
    await popup.getByTestId('rename-input').press('Enter');
    await expect
      .poll(async () => (await world.workspaceByName('Deep Research'))?.name)
      .toBe('Deep Research');

    const renamed = popup.getByTestId('workspace-row').filter({ hasText: 'Deep Research' });
    await renamed.hover();
    await renamed.getByTestId('more').click();
    await popup.getByTestId('menu-color').click();
    await popup.getByTestId('swatch').nth(3).click();
    await expect
      .poll(async () => (await world.workspaceByName('Deep Research'))?.color)
      .toBe('#D83B01');

    await renamed.hover();
    await renamed.getByTestId('more').click();
    await popup.getByTestId('menu-delete').click();
    await popup.getByTestId('confirm-delete').click();
    await expect(popup.getByTestId('empty')).toBeVisible();
    expect(await world.workspaces()).toEqual({});
    expect(await world.windowIds()).toContain(windowId);
  });

  test('popup keyboard flow: filter + Enter opens the workspace', async ({ world }) => {
    const windowId = await world.firstWindowId();
    const launcher = await world.openLauncherTab(windowId);
    for (const name of ['Home', 'Work']) {
      await world.createInLauncher(launcher, name);
      await expect(launcher.getByTestId('workspace-row').filter({ hasText: name })).toBeVisible();
    }
    // "Work" was created from an already-bound window, so it lives in its own window: close it.
    const work = await world.workspaceByName('Work');
    const workWindow = Object.entries(await world.bindings()).find(
      ([, id]) => id === work?.id,
    )?.[0];
    expect(workWindow).toBeDefined();
    await world.closeWindow(Number(workWindow));
    await expect.poll(async () => Object.values(await world.bindings())).not.toContain(work?.id);

    const popup = await world.openExtensionPage('popup.html', windowId);
    await expect(popup.getByTestId('filter')).toBeFocused();
    await popup.getByTestId('filter').fill('wor');
    await popup.getByTestId('filter').press('ArrowDown');
    await popup.getByTestId('filter').press('Enter');
    await expect.poll(async () => Object.values(await world.bindings())).toContain(work?.id);
  });

  test('the filter ignores accents', async ({ world }) => {
    const windowId = await world.firstWindowId();
    const launcher = await world.openLauncherTab(windowId);
    await world.createInLauncher(launcher, 'Música');
    await expect(launcher.getByTestId('workspace-row')).toHaveCount(1);
    await launcher.getByTestId('filter').fill('musica');
    await expect(launcher.getByTestId('workspace-name')).toHaveText(['Música']);
    await launcher.getByTestId('filter').fill('xyz');
    await expect(launcher.getByTestId('no-matches')).toBeVisible();
  });
});
