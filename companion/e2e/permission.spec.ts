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
  for (const wait of [300, 2000, 9000]) {
    await new Promise((r) => setTimeout(r, wait));
    await report(`after ${wait} ms`);
  }
});
