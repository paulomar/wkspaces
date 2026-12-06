import { expect, test, type World } from './support/fixtures';

/** Creates a workspace named `name` from the window via the launcher UI. */
async function createWorkspace(world: World, windowId: number, name: string): Promise<string> {
  const launcher = await world.openLauncherTab(windowId);
  await launcher.getByTestId('new-workspace').click();
  await launcher.getByTestId('new-name').fill(name);
  await launcher.getByTestId('new-name').press('Enter');
  await expect(
    launcher.getByTestId('workspace-row').filter({ hasText: name }).getByTestId('pill-current'),
  ).toBeVisible();
  return (await world.workspaceByName(name))!.id;
}

/** A window with pages a, b, c where a is pinned and b+c form the group "Docs". */
async function shapedWindow(world: World): Promise<number> {
  const windowId = await world.createWindow([world.url('a'), world.url('b'), world.url('c')]);
  await expect.poll(() => world.webUrlsOf(windowId)).toHaveLength(3);
  const tabs = (await world.tabsOf(windowId)).filter((t) => t.url.startsWith('http'));
  await world.pinTab(tabs[0]!.id);
  await world.groupTabs([tabs[1]!.id, tabs[2]!.id], 'Docs', 'blue');
  return windowId;
}

const shapeOf = async (world: World, windowId: number) => {
  const tabs = (await world.tabsOf(windowId)).filter((t) => t.url.startsWith('http'));
  return tabs.map(
    (t) =>
      `${new URL(t.url).pathname}:${t.pinned ? 'pinned' : t.groupId >= 0 ? 'grouped' : 'plain'}`,
  );
};

test.describe('session fidelity', () => {
  test('pinned tabs and groups survive close and reopen', async ({ world }) => {
    const windowId = await shapedWindow(world);
    const id = await createWorkspace(world, windowId, 'Shaped');
    await expect
      .poll(async () => (await world.workspaces())[id]?.groups.map((g) => `${g.title}:${g.color}`))
      .toEqual(['Docs:blue']);

    const other = (await world.windowIds()).find((w) => w !== windowId)!;
    await world.closeWindow(windowId);
    await expect.poll(() => world.bindings()).toEqual({});

    const launcher = await world.openLauncherTab(other);
    await launcher
      .getByTestId('workspace-row')
      .filter({ hasText: 'Shaped' })
      .getByTestId('open-workspace')
      .click();
    await expect.poll(async () => Object.values(await world.bindings())).toEqual([id]);
    const reopened = Number(Object.keys(await world.bindings())[0]);
    await expect
      .poll(() => shapeOf(world, reopened))
      .toEqual(['/a:pinned', '/b:grouped', '/c:grouped']);
    const [group] = await world.groupsOf(reopened);
    expect(group).toMatchObject({ title: 'Docs', color: 'blue' });
  });

  test('close & save from the launcher menu, then edit the saved tabs', async ({ world }) => {
    const windowId = await world.createWindow([world.url('a'), world.url('b'), world.url('c')]);
    await expect.poll(() => world.webUrlsOf(windowId)).toHaveLength(3);
    const id = await createWorkspace(world, windowId, 'Editable');

    const other = (await world.windowIds()).find((w) => w !== windowId)!;
    const launcher = await world.openLauncherTab(other);
    const row = launcher.getByTestId('workspace-row').filter({ hasText: 'Editable' });
    await row.hover();
    await row.getByTestId('more').click();
    await launcher.getByTestId('menu-close-workspace').click();
    await expect.poll(() => world.windowIds()).not.toContain(windowId);
    await expect(row).toHaveAttribute('data-status', 'closed');

    await row.hover();
    await row.getByTestId('more').click();
    await launcher.getByTestId('menu-edit-tabs').click();
    const tabRows = launcher.getByTestId('editor-tab');
    await expect(tabRows).toHaveCount(3);
    await tabRows.nth(2).getByTestId('tab-up').click();
    await launcher
      .locator(`[data-testid="editor-tab"][data-url="${world.url('a')}"]`)
      .getByTestId('tab-remove')
      .click();
    await expect(tabRows).toHaveCount(2);
    await expect
      .poll(async () => (await world.workspaces())[id]?.tabs.map((t) => new URL(t.url).pathname))
      .toEqual(['/c', '/b']);

    await tabRows.first().getByTestId('tab-open-here').click();
    await expect.poll(() => world.webUrlsOf(other)).toContain(world.url('c'));
    await launcher.getByTestId('editor-back').click();
    await expect(launcher.getByTestId('workspace-row')).toHaveCount(1);
  });

  test('move a tab to an open and to a closed workspace', async ({ world }) => {
    const home = await world.createWindow([world.url('home')]);
    await expect.poll(() => world.webUrlsOf(home)).toHaveLength(1);
    const homeId = await createWorkspace(world, home, 'Home');
    const work = await world.createWindow([world.url('work')]);
    await expect.poll(() => world.webUrlsOf(work)).toHaveLength(1);
    await createWorkspace(world, work, 'Work');
    const travel = await world.createWindow([world.url('travel')]);
    await expect.poll(() => world.webUrlsOf(travel)).toHaveLength(1);
    const travelId = await createWorkspace(world, travel, 'Travel');
    await world.closeWindow(travel);
    await expect.poll(async () => Object.values(await world.bindings())).not.toContain(travelId);

    const page = await world.openLauncherTab(work);
    const live = await world.createTab(work, world.url('live'), false);
    await expect.poll(() => world.webUrlsOf(work)).toContain(world.url('live'));
    expect(
      await world.command(page, 'tab.moveToWorkspace', { tabId: live, workspaceId: homeId }),
    ).toMatchObject({ ok: true });
    await expect.poll(() => world.webUrlsOf(home)).toEqual([world.url('home'), world.url('live')]);

    const later = await world.createTab(work, world.url('later'), false);
    await expect.poll(() => world.webUrlsOf(work)).toContain(world.url('later'));
    expect(
      await world.command(page, 'tab.moveToWorkspace', { tabId: later, workspaceId: travelId }),
    ).toMatchObject({ ok: true });
    await expect.poll(() => world.webUrlsOf(work)).toEqual([world.url('work')]);
    await expect
      .poll(async () => (await world.workspaces())[travelId]?.tabs.map((t) => t.url))
      .toEqual([world.url('travel'), world.url('later')]);
  });

  test('a restored window is rebound to its workspace after a browser restart', async ({
    world,
  }) => {
    const windowId = await shapedWindow(world);
    const id = await createWorkspace(world, windowId, 'Persistent');
    await expect
      .poll(
        async () =>
          (await world.tabsOf(windowId)).find((t) => t.url.startsWith(world.launcherUrl))?.url,
      )
      .toContain(`ws=${id}`);
    const before = (await world.workspaces())[id]!;

    const restarted = await world.restart();
    await expect
      .poll(async () => Object.values(await restarted.bindings()), { timeout: 15_000 })
      .toEqual([id]);
    const windowAfter = Number(Object.keys(await restarted.bindings())[0]);
    await expect
      .poll(() => shapeOf(restarted, windowAfter))
      .toEqual(['/a:pinned', '/b:grouped', '/c:grouped']);

    // Stable ids: a navigation is captured into the same saved tabs and group.
    await restarted.createTab(windowAfter, restarted.url('d'));
    await expect
      .poll(async () =>
        (await restarted.workspaces())[id]?.tabs.map((t) => new URL(t.url).pathname),
      )
      .toEqual(['/a', '/b', '/c', '/d']);
    const after = (await restarted.workspaces())[id]!;
    expect(after.tabs.slice(0, 3).map((t) => t.id)).toEqual(before.tabs.map((t) => t.id));
    expect(after.groups.map((g) => g.id)).toEqual(before.groups.map((g) => g.id));
  });
});
