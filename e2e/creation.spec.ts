import { expect, test, type World } from './support/fixtures';

async function windowWith(world: World, names: string[]): Promise<number> {
  const id = await world.createWindow(names.map((n) => world.url(n)));
  await expect.poll(() => world.webUrlsOf(id)).toHaveLength(names.length);
  return id;
}

async function askToCreate(world: World, windowId: number, name: string) {
  const launcher = await world.openLauncherTab(windowId);
  await launcher.getByTestId('new-workspace').click();
  await launcher.getByTestId('new-name').fill(name);
  await launcher.getByTestId('new-name').press('Enter');
  await expect(launcher.getByTestId('import-question')).toContainText(
    'Import 2 tabs from this window?',
  );
  return launcher;
}

test.describe('workspace creation and import', () => {
  test('Import adopts the window and its tabs', async ({ world }) => {
    const windowId = await windowWith(world, ['a1', 'a2']);
    const launcher = await askToCreate(world, windowId, 'Alpha');
    await launcher.getByTestId('import-yes').click();
    await expect
      .poll(async () => (await world.workspaceByName('Alpha'))?.tabs.map((t) => t.url))
      .toEqual([world.url('a1'), world.url('a2')]);
    const alpha = await world.workspaceByName('Alpha');
    await expect.poll(() => world.bindings()).toEqual({ [String(windowId)]: alpha!.id });
  });

  test('No creates the workspace in a new window and leaves this one alone', async ({ world }) => {
    const windowId = await windowWith(world, ['b1', 'b2']);
    const before = await world.windowIds();
    const launcher = await askToCreate(world, windowId, 'Beta');
    await launcher.getByTestId('import-no').click();
    await expect.poll(async () => (await world.workspaceByName('Beta'))?.tabs).toEqual([]);
    const beta = await world.workspaceByName('Beta');
    await expect.poll(async () => (await world.windowIds()).length).toBe(before.length + 1);
    const bindings = await world.bindings();
    expect(bindings[String(windowId)]).toBeUndefined();
    expect(Object.values(bindings)).toEqual([beta!.id]);
    expect(await world.webUrlsOf(windowId)).toEqual([world.url('b1'), world.url('b2')]);
  });

  test('an empty window becomes the workspace without a question', async ({ world }) => {
    const windowId = await world.firstWindowId();
    const launcher = await world.openLauncherTab(windowId);
    await launcher.getByTestId('new-workspace').click();
    await launcher.getByTestId('new-name').fill('Fresh');
    await launcher.getByTestId('new-name').press('Enter');
    await expect(
      launcher
        .getByTestId('workspace-row')
        .filter({ hasText: 'Fresh' })
        .getByTestId('pill-current'),
    ).toBeVisible();
    await expect(launcher.getByTestId('import-question')).toHaveCount(0);
  });

  test('Import opens the guide', async ({ world }) => {
    const windowId = await world.firstWindowId();
    const launcher = await world.openLauncherTab(windowId);
    const pagePromise = world.context.waitForEvent('page', (p) => p.url().includes('import.html'));
    await launcher.getByTestId('import-windows').click();
    const guide = await pagePromise;
    await expect(guide.getByTestId('import-guide')).toBeVisible();
    await expect(guide.getByTestId('import-guide-step')).toHaveCount(5);
  });
});
