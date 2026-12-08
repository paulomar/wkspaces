import { readFileSync } from 'node:fs';
import { expect, test, type World } from './support/fixtures';

async function workspace(
  world: World,
  name: string,
  pages: string[],
): Promise<{ id: string; windowId: number }> {
  const windowId = await world.createWindow(pages.map((p) => world.url(p)));
  await expect.poll(() => world.webUrlsOf(windowId)).toHaveLength(pages.length);
  const launcher = await world.openLauncherTab(windowId);
  await world.createInLauncher(launcher, name);
  await expect
    .poll(async () => (await world.workspaceByName(name))?.tabs.length, { timeout: 15_000 })
    .toBe(pages.length);
  return { id: (await world.workspaceByName(name))!.id, windowId };
}

test.describe('backups and portability', () => {
  test('settings show the version and where backups are kept', async ({ world }) => {
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    const options = await world.openExtensionPage('options.html', await world.firstWindowId());
    await expect(options.getByTestId('settings-version')).toHaveText(`v${version}`);
    await expect(options.getByTestId('backup-location')).toContainText('not in Google Drive');
    await expect(options.getByTestId('backup-usage')).toContainText('keeps up to 10 automatic');
    await options.getByTestId('create-backup').click();
    await expect(options.getByTestId('backup-usage')).toContainText(/Using [1-9][0-9.,]* (B|kB)/);
  });

  test('export, delete, then import (merge) brings the workspace back', async ({ world }) => {
    const home = await world.firstWindowId();
    const travel = await workspace(world, 'Travel', ['t1', 't2']);
    await world.closeWindow(travel.windowId);
    const options = await world.openExtensionPage('options.html', home);

    const downloadPromise = options.waitForEvent('download');
    await options.getByTestId('export').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^openworkspaces-\d{4}-\d{2}-\d{2}\.json$/);
    const filePath = await download.path();

    await world.command(options, 'workspace.delete', { id: travel.id });
    await expect.poll(async () => Object.keys(await world.workspaces())).toEqual([]);

    await options.getByTestId('import-file').setInputFiles(filePath);
    await expect(options.getByTestId('import-status')).toHaveText(
      'Import complete. Workspaces: 1.',
    );
    expect((await world.workspaceByName('Travel'))?.tabs.map((t) => t.url)).toEqual([
      world.url('t1'),
      world.url('t2'),
    ]);
    await expect(options.getByTestId('backup')).toHaveCount(1);
  });

  test('a manual backup restores a deleted workspace and resets an open window', async ({
    world,
  }) => {
    const home = await world.firstWindowId();
    const work = await workspace(world, 'Work', ['w1', 'w2']);
    const notes = await workspace(world, 'Notes', ['n1']);
    await world.closeWindow(notes.windowId);
    const options = await world.openExtensionPage('options.html', home);
    await options.getByTestId('create-backup').click();
    await expect(options.getByTestId('backup')).toHaveCount(1);

    await world.command(options, 'workspace.delete', { id: notes.id });
    await world.createTab(work.windowId, world.url('w3'), false);
    await expect.poll(async () => (await world.workspaces())[work.id]?.tabs.length).toBe(3);

    await options.bringToFront();
    await options.getByTestId('restore-backup').last().click();
    await options.getByTestId('confirm-restore').click();
    await expect(options.getByTestId('backup-status')).toHaveText('Backup restored.');
    await expect
      .poll(async () => Object.keys(await world.workspaces()).sort())
      .toEqual([notes.id, work.id].sort());
    await expect
      .poll(() => world.webUrlsOf(work.windowId))
      .toEqual([world.url('w1'), world.url('w2')]);
    await expect.poll(async () => (await world.bindings())[String(work.windowId)]).toBe(work.id);
    await expect(options.getByTestId('backup')).toHaveCount(2);
  });

  test('replace import asks for confirmation and updates open windows', async ({ world }) => {
    const home = await world.firstWindowId();
    const work = await workspace(world, 'Work', ['r1']);
    const options = await world.openExtensionPage('options.html', home);
    const exported = JSON.parse(
      (await world.command(options, 'data.export', {})).data!.json as string,
    ) as {
      workspaces: { tabs: { id: string; url: string; title: string }[] }[];
    };
    exported.workspaces[0]!.tabs.push({ id: 'added', url: world.url('r2'), title: 'r2' });

    await options.getByTestId('mode-replace').check();
    await options.getByTestId('import-file').setInputFiles({
      name: 'edited.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(exported)),
    });
    await options.getByTestId('confirm-import').click();
    await expect(options.getByTestId('import-status')).toHaveText(
      'Import complete. Workspaces: 1.',
    );
    await expect
      .poll(() => world.webUrlsOf(work.windowId))
      .toEqual([world.url('r1'), world.url('r2')]);
  });
});
