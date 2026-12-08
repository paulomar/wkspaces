import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { FILE_NAME } from '../src/sync/google/drive';
import { expect, test, type WorldType as World } from './support/fixtures';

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

/** Opens the settings page and points sync at this test's fake Drive. */
async function syncSettings(world: World, endpoint: string): Promise<Page> {
  const options = await world.openExtensionPage('options.html', await world.firstWindowId());
  await world.command(options, 'sync.config.set', { endpoint });
  await expect(options.getByTestId('sync-connect')).toBeEnabled();
  return options;
}

const names = async (world: World) =>
  Object.values(await world.workspaces())
    .map((w) => w.name)
    .sort();

test.describe('Google Drive sync (fake Drive)', () => {
  test('two devices connect, merge and keep each other up to date', async ({
    world: a,
    newDevice,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    const endpoint = `${baseURL}/drive-api/${randomUUID()}`;
    await workspace(a, 'Shared', ['s1', 's2']);
    const aOptions = await syncSettings(a, endpoint);
    await aOptions.getByTestId('sync-connect').click();
    await expect(aOptions.getByTestId('sync-account')).toHaveText(
      'Connected as tester@example.com',
    );
    await expect(aOptions.getByTestId('sync-last')).toContainText('Last sync:');

    const b = await newDevice();
    await workspace(b, 'Laptop', ['l1']);
    const bOptions = await syncSettings(b, endpoint);
    await bOptions.getByTestId('sync-connect').click();
    await expect(bOptions.getByTestId('sync-wizard')).toBeVisible();
    await bOptions.getByTestId('sync-choice-merge').click();
    await expect(bOptions.getByTestId('sync-account')).toBeVisible();
    // The page shows the account as soon as the choice is saved; the merge may still be running.
    await expect.poll(() => names(b)).toEqual(['Laptop', 'Shared']);
    expect((await b.workspaceByName('Shared'))?.tabs.map((t) => t.url)).toEqual([
      a.url('s1'),
      a.url('s2'),
    ]);

    await aOptions.bringToFront();
    await aOptions.getByTestId('sync-now').click();
    await expect.poll(() => names(a)).toEqual(['Laptop', 'Shared']);

    // A rename on B reaches A by itself (push after a short debounce, pull by the periodic check).
    const laptop = (await b.workspaceByName('Laptop'))!;
    await b.command(bOptions, 'workspace.rename', { id: laptop.id, name: 'Laptop 2' });
    await expect
      .poll(() => names(a), { timeout: 60_000, intervals: [1000] })
      .toEqual(['Laptop 2', 'Shared']);
  });

  test('confirm-before-apply waits for Apply in the launcher', async ({
    world: a,
    newDevice,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    const endpoint = `${baseURL}/drive-api/${randomUUID()}`;
    const work = await workspace(a, 'Work', ['w1']);
    const aOptions = await syncSettings(a, endpoint);
    await aOptions.getByTestId('sync-connect').click();
    await expect(aOptions.getByTestId('sync-account')).toBeVisible();

    const b = await newDevice();
    const bOptions = await syncSettings(b, endpoint);
    await bOptions.getByTestId('sync-connect').click();
    await expect(bOptions.getByTestId('sync-account')).toBeVisible();
    await bOptions.getByTestId('sync-live-apply').uncheck();
    await expect(bOptions.getByTestId('sync-live-apply')).not.toBeChecked();

    // Open the workspace on B.
    const bWindow = await b.createWindow([b.url('blank')]);
    const bLauncher = await b.openLauncherTab(bWindow);
    await bLauncher.getByTestId('open-workspace').first().click();
    await expect.poll(async () => Object.values(await b.bindings())).toContain(work.id);
    const bWorkWindow = Number(
      Object.entries(await b.bindings()).find(([, id]) => id === work.id)![0],
    );
    await expect.poll(() => b.webUrlsOf(bWorkWindow)).toEqual([a.url('w1')]);

    // A adds a tab; B syncs but keeps its window until Apply.
    await a.createTab(work.windowId, a.url('w2'), false);
    await expect.poll(async () => (await a.workspaces())[work.id]?.tabs.length).toBe(2);
    await aOptions.bringToFront();
    await aOptions.getByTestId('sync-now').click();
    await bOptions.bringToFront();
    await bOptions.getByTestId('sync-now').click();
    const launcher = await b.openLauncherTab(bWorkWindow);
    await expect(launcher.getByTestId('apply-update')).toBeVisible();
    expect(await b.webUrlsOf(bWorkWindow)).toEqual([a.url('w1')]);

    await launcher.getByTestId('apply-update').click();
    await expect.poll(() => b.webUrlsOf(bWorkWindow)).toEqual([a.url('w1'), a.url('w2')]);
    await expect(launcher.getByTestId('apply-update')).toHaveCount(0);
  });

  test('a manual reorder and an icon on one device reach the other', async ({
    world: a,
    newDevice,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    const endpoint = `${baseURL}/drive-api/${randomUUID()}`;
    await workspace(a, 'One', ['o1']);
    const two = await workspace(a, 'Two', ['t1']);
    const aOptions = await syncSettings(a, endpoint);
    await aOptions.getByTestId('sync-connect').click();
    await expect(aOptions.getByTestId('sync-last')).toContainText('Last sync:');

    const b = await newDevice();
    const bOptions = await syncSettings(b, endpoint);
    await bOptions.getByTestId('sync-connect').click();
    await expect.poll(() => names(b)).toEqual(['One', 'Two']);
    const order = async (world: World, page: Page) =>
      (
        (await world.command(page, 'view.get', { windowId: -1 })).data!.workspaces as {
          name: string;
        }[]
      ).map((w) => w.name);
    await expect.poll(() => order(b, bOptions)).toEqual(['One', 'Two']);

    const launcher = await a.openLauncherTab(two.windowId);
    await launcher.getByTestId('manage-workspaces').click();
    await launcher
      .locator('[data-testid="manage-row"][data-name="Two"]')
      .getByTestId('manage-up')
      .click();
    await expect
      .poll(() => order(b, bOptions), { timeout: 60_000, intervals: [1000] })
      .toEqual(['Two', 'One']);

    // The icon chosen on device A reaches device B.
    await launcher
      .locator('[data-testid="manage-row"][data-name="Two"]')
      .getByTestId('manage-icon')
      .click();
    await launcher.getByTestId('icon-style-glyph').click();
    await launcher.locator('[data-testid="icon-option"][data-icon="glyph:7"]').click();
    const iconOf = async (name: string) =>
      (
        (await b.command(bOptions, 'view.get', { windowId: -1 })).data!.workspaces as {
          name: string;
          icon: string | null;
        }[]
      ).find((w) => w.name === name)?.icon;
    await expect.poll(() => iconOf('Two'), { timeout: 60_000, intervals: [1000] }).toBe('glyph:7');
  });

  test('an older device that drops icons cannot erase them, and a warning shows', async ({
    world: a,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    const endpoint = `${baseURL}/drive-api/${randomUUID()}`;
    const work = await workspace(a, 'Work', ['w1']);
    const options = await syncSettings(a, endpoint);
    await a.command(options, 'workspace.setIcon', { id: work.id, icon: 'badge:B' });
    await options.getByTestId('sync-connect').click();
    await expect(options.getByTestId('sync-last')).toContainText('Last sync:');

    // An older version rewrites the Drive document without icons and without a writer stamp.
    const auth = { authorization: 'Bearer test-token' };
    const files = (await (await fetch(`${endpoint}/drive/v3/files`, { headers: auth })).json()) as {
      files: { id: string; name: string }[];
    };
    const file = files.files.find((f) => f.name === FILE_NAME)!;
    const doc = (await (
      await fetch(`${endpoint}/drive/v3/files/${file.id}?alt=media`, { headers: auth })
    ).json()) as { writer?: unknown; workspaces: Record<string, { icon?: string }> };
    expect(doc.writer).toBeTruthy();
    delete doc.writer;
    for (const ws of Object.values(doc.workspaces)) delete ws.icon;
    await fetch(`${endpoint}/upload/drive/v3/files/${file.id}?uploadType=media`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify(doc),
    });

    await options.getByTestId('sync-now').click();
    await expect(options.getByTestId('sync-older-device')).toBeVisible({ timeout: 30_000 });
    expect((await a.workspaceByName('Work'))?.icon).toBe('badge:B');
    const after = (await (
      await fetch(`${endpoint}/drive/v3/files/${file.id}?alt=media`, { headers: auth })
    ).json()) as { workspaces: Record<string, { icon?: string }> };
    expect(after.workspaces[work.id]?.icon).toBe('badge:B');
  });
});
