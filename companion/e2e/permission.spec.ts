import { spawnSync } from 'node:child_process';
import { test } from '../../e2e/support/fixtures';

test('diagnosis: permission granted while the worker runs', async ({ world }) => {
  const session = await world.context.browser()!.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  const pid = processInfo.find((p) => p.type === 'browser')!.id;
  const page = await world.openExtensionPage('options.html', await world.firstWindowId());
  const probe = () => {
    try {
      chrome.runtime.connectNative('io.none').disconnect();
      return 'ok';
    } catch (e) {
      return `throws: ${(e as Error).message}`;
    }
  };
  const report = async (label: string) =>
    console.error(label, {
      granted: await world.sw.evaluate(() =>
        chrome.permissions.contains({ permissions: ['nativeMessaging'] }),
      ),
      worker: await world.sw.evaluate(probe),
      page: await page.evaluate(probe),
      state: await page
        .getByTestId('taskbar-state')
        .getAttribute('data-state', { timeout: 500 })
        .catch(() => '-'),
    });
  await report('before');
  await page.getByTestId('toggle-taskbar').click({ noWaitAfter: true });
  const out = spawnSync(
    'pwsh',
    ['-NoProfile', '-File', 'companion/e2e/accept-prompt.ps1', '-BrowserPid', String(pid)],
    { encoding: 'utf8' },
  );
  console.error('prompt:', out.stdout, out.stderr);
  await new Promise((r) => setTimeout(r, 1000));
  await report('after the grant');

  const fresh = await world.context.newPage();
  await fresh.goto(page.url());
  console.error('new page:', await fresh.evaluate(probe));

  const tabs = () => world.context.pages().map((p) => p.url());
  const cdp = await world.context.newCDPSession(fresh);
  await cdp.send('ServiceWorker.enable').catch((e) => console.error('enable:', String(e)));
  await cdp.send('ServiceWorker.stopAllWorkers').catch((e) => console.error('stop:', String(e)));
  await new Promise((r) => setTimeout(r, 1500));
  await fresh.evaluate(() => chrome.runtime.sendMessage({ type: 'wake' }).catch(() => null));
  await new Promise((r) => setTimeout(r, 1500));
  for (const sw of world.context.serviceWorkers())
    console.error('worker after stop:', await sw.evaluate(probe).catch((e) => String(e)));

  console.error('tabs before reload:', tabs());
  const next = world.context.waitForEvent('serviceworker', { timeout: 15_000 }).catch(() => null);
  await fresh.evaluate(() => chrome.runtime.reload()).catch(() => null);
  const sw = await next;
  await new Promise((r) => setTimeout(r, 3000));
  console.error('worker after reload:', sw ? await sw.evaluate(probe).catch(String) : 'none');
  console.error('tabs after reload:', tabs());
});
