/** What a user does the first time, with the browser's real question. Uses the normal build. */
import { expect, test } from '../../e2e/support/fixtures';
import {
  browserPid,
  installQuietly,
  picture,
  pidsOf,
  press,
  refuseIfInstalled,
  removeLeftovers,
  screenPicture,
  start,
} from './support';

test.beforeAll(refuseIfInstalled);
test.afterAll(removeLeftovers);

test('connecting for the first time works without reloading anything', async ({ world }) => {
  // Browsers turn off unpacked extensions that restart, unless the developer mode is on.
  const admin = await world.context.newPage();
  await admin.goto('chrome://extensions');
  await admin.evaluate(() =>
    (
      chrome as unknown as {
        developerPrivate: { updateProfileConfiguration(c: object): Promise<void> };
      }
    ).developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }),
  );
  await admin.close();

  installQuietly();
  const first = await world.firstWindowId();
  const settings = await world.openExtensionPage('options.html', first);
  const created = await world.command(settings, 'workspace.create', {
    name: 'Alpha',
    windowId: first,
  });
  expect(created).toMatchObject({ ok: true });
  // A window with nothing but a page of the extension must survive the restart too.
  const lonely = await world.sw.evaluate(
    async (url) => (await chrome.windows.create({ url }))!.id!,
    settings.url(),
  );
  await expect(settings.getByTestId('taskbar-connect')).toBeEnabled();
  await settings.getByTestId('taskbar-connect').click({ noWaitAfter: true });

  press('Allow', await browserPid(world));
  const accepted = Date.now();
  const find = () =>
    world.context.pages().findLast((p) => !p.isClosed() && p.url().endsWith('#taskbar'));
  const page = await test.step('the settings page comes back connected', async () => {
    try {
      await expect.poll(() => Boolean(find()), { timeout: 15_000 }).toBe(true);
    } catch (e) {
      screenPicture('failed-first-connection');
      console.error(
        'pages:',
        world.context.pages().map((p) => p.url()),
      );
      if (!settings.isClosed())
        console.error(
          'state:',
          await settings.getByTestId('taskbar').innerText(),
          await settings.evaluate(() =>
            chrome.permissions.contains({ permissions: ['nativeMessaging'] }),
          ),
        );
      throw e;
    }
    const back = find()!;
    await expect(back.getByTestId('taskbar-state')).toHaveAttribute('data-state', 'connected');
    return back;
  });
  console.error(`connected ${Date.now() - accepted} ms after the permission`);
  expect(Date.now() - accepted).toBeLessThan(10_000);

  const state = await page.evaluate(async () => ({
    windows: (await chrome.windows.getAll()).map((w) => w.id),
    device: (await chrome.storage.local.get('ow.device'))['ow.device'] as {
      bindings: Record<string, string>;
    },
  }));
  expect(state.windows).toEqual(expect.arrayContaining([first, lonely]));
  expect(Object.keys(state.device.bindings)).toContain(String(first));
  expect(pidsOf('browser')).toHaveLength(1);
  expect(pidsOf('icon')).toHaveLength(1);

  await page.setViewportSize({ width: 900, height: 900 });
  start('installed', 'pt');
  picture('status-connected');
  screenPicture('screen-connected');
  press('Close');
});
