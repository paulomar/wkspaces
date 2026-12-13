import extensionKey from '../extension-key.json' with { type: 'json' };
import { expect, test } from './support/fixtures';

test('loads the extension with the fixed ID and adds the launcher tab', async ({ world }) => {
  // The store package has no `key`: unpacked, the browser gives it another ID.
  if (process.env.OW_STORE_PACKAGE) expect(world.extensionId).not.toBe(extensionKey.extensionId);
  else expect(world.extensionId).toBe(extensionKey.extensionId);
  const windowId = await world.firstWindowId();
  const launcher = await world.waitForLauncherTab(windowId);
  expect(launcher).toMatchObject({ index: 0, pinned: true });
});
