import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type WorldType as World } from './support/fixtures';

/**
 * docs/store/MIGRATE.md: removing the unpacked version deletes its storage, so installing from the
 * store starts like a new profile. Workspaces must come back from Drive or from the exported file.
 */
async function movingWorkspace(world: World) {
  const windowId = await world.createWindow([world.url('m1'), world.url('m2')]);
  await expect.poll(() => world.webUrlsOf(windowId)).toHaveLength(2);
  const launcher = await world.openLauncherTab(windowId);
  await world.createInLauncher(launcher, 'Moving');
  await expect
    .poll(async () => (await world.workspaceByName('Moving'))?.tabs.length, { timeout: 15_000 })
    .toBe(2);
}

async function expectMoved(from: World, to: World) {
  const before = (await from.workspaceByName('Moving'))!;
  await expect.poll(async () => (await to.workspaceByName('Moving'))?.tabs.length).toBe(2);
  const after = (await to.workspaceByName('Moving'))!;
  expect(after).toMatchObject({ id: before.id, color: before.color });
  expect(after.tabs.map((t) => t.url)).toEqual(before.tabs.map((t) => t.url));
}

test.describe('move to the store version', () => {
  test('workspaces come back from Google Drive', async ({ world, newDevice, baseURL }) => {
    test.setTimeout(120_000);
    const endpoint = `${baseURL}/drive-api/${randomUUID()}`;
    const connect = async (device: World) => {
      const options = await device.openExtensionPage('options.html', await device.firstWindowId());
      await device.command(options, 'sync.config.set', { endpoint });
      await options.getByTestId('sync-connect').click();
      await expect(options.getByTestId('sync-last')).toContainText('Last sync:');
    };
    await movingWorkspace(world);
    await connect(world);
    const installed = await newDevice();
    await connect(installed);
    await expectMoved(world, installed);
  });

  test('workspaces come back from the exported file', async ({ world, newDevice }) => {
    test.setTimeout(120_000);
    await movingWorkspace(world);
    const options = await world.openExtensionPage('options.html', await world.firstWindowId());
    const download = options.waitForEvent('download');
    await options.getByTestId('export').click();
    const file = readFileSync(await (await download).path());

    const installed = await newDevice();
    const target = await installed.openExtensionPage(
      'options.html',
      await installed.firstWindowId(),
    );
    await target.getByTestId('import-file').setInputFiles({
      name: 'openworkspaces.json',
      mimeType: 'application/json',
      buffer: file,
    });
    await expectMoved(world, installed);
  });
});
