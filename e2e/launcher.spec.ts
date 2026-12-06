import { expect, test } from './support/fixtures';

test.describe('launcher tab', () => {
  test('every new normal window gets exactly one pinned launcher tab at index 0', async ({
    world,
  }) => {
    const windowId = await world.createWindow([world.url('a'), world.url('b')]);
    const launcher = await world.waitForLauncherTab(windowId);
    expect(launcher.active).toBe(false);
    const launchers = (await world.tabsOf(windowId)).filter((t) =>
      t.url.startsWith(world.launcherUrl),
    );
    expect(launchers).toHaveLength(1);
  });

  test('closing the launcher tab brings it back; duplicates are removed', async ({ world }) => {
    const windowId = await world.firstWindowId();
    const launcher = await world.waitForLauncherTab(windowId);
    await world.sw.evaluate((id) => chrome.tabs.remove(id), launcher.id);
    await world.waitForLauncherTab(windowId);
    await world.createTab(windowId, world.launcherUrl, false);
    await expect
      .poll(
        async () =>
          (await world.tabsOf(windowId)).filter((t) => t.url.startsWith(world.launcherUrl)).length,
      )
      .toBe(1);
  });

  test('Escape, backdrop click and close button return to the previous tab', async ({ world }) => {
    const windowId = await world.firstWindowId();
    const target = await world.createTab(windowId, world.url('target'));
    await world.createTab(windowId, world.url('later'), false);
    const activeUrl = async () => (await world.tabsOf(windowId)).find((t) => t.active)?.url;

    let page = await world.openLauncherTab(windowId);
    await page.keyboard.press('Escape');
    await expect.poll(activeUrl).toBe(world.url('target'));

    await world.activateTab(target);
    page = await world.openLauncherTab(windowId);
    await page.getByTestId('backdrop').click({ position: { x: 900, y: 500 } });
    await expect.poll(activeUrl).toBe(world.url('target'));

    page = await world.openLauncherTab(windowId);
    await page.getByTestId('close').click();
    await expect.poll(activeUrl).toBe(world.url('target'));
  });

  test('the settings toggle removes and restores launcher tabs', async ({ world }) => {
    const windowId = await world.firstWindowId();
    const second = await world.createWindow([world.url('a')]);
    await world.waitForLauncherTab(second);
    const options = await world.openExtensionPage('options.html', windowId);
    const toggle = options.getByTestId('toggle-launcher-tab');
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    const launcherCount = async () => {
      let count = 0;
      for (const id of await world.windowIds()) {
        count += (await world.tabsOf(id)).filter((t) => t.url.startsWith(world.launcherUrl)).length;
      }
      return count;
    };
    await expect.poll(launcherCount).toBe(0);
    const third = await world.createWindow([world.url('b')]);
    await options.waitForTimeout(500);
    expect((await world.tabsOf(third)).some((t) => t.url.startsWith(world.launcherUrl))).toBe(
      false,
    );

    await toggle.check();
    await expect.poll(launcherCount).toBe((await world.windowIds()).length);
  });
});
