/** Pictures of the settings page for a visual review (pnpm ui:images): not a test. */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { CompanionStatus } from '../../src/shared/messages';
import { expect, test } from '../../e2e/support/fixtures';

const OUT = path.resolve('.output/ui-images');
mkdirSync(OUT, { recursive: true });

const STATES: Record<string, CompanionStatus> = {
  off: { state: 'off', version: null, reason: null },
  waiting: { state: 'not-found', version: null, reason: null },
  connected: { state: 'connected', version: '1.0.0', reason: null },
  failed: { state: 'failed', version: null, reason: 'Native host has exited.' },
};

for (const locale of ['en-US', 'pt-BR']) {
  test.describe(locale, () => {
    test.use({ locale });
    test('settings page', async ({ world }) => {
      const page = await world.openExtensionPage('options.html', await world.firstWindowId());
      for (const [name, status] of Object.entries(STATES)) {
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await page.setViewportSize({ width: 900, height: 1000 });
          await page.addInitScript((answer) => {
            chrome.runtime.getPlatformInfo = (async () => ({ os: 'win' })) as never;
            const send = chrome.runtime.sendMessage.bind(chrome.runtime) as (m: unknown) => unknown;
            chrome.runtime.sendMessage = ((m: { name?: string }) =>
              m.name === 'companion.check'
                ? Promise.resolve({ ok: true, data: answer })
                : send(m)) as never;
          }, status);
          await page.reload();
          await expect(page.getByTestId('taskbar-badge')).toBeVisible();
          await page.waitForTimeout(300);
          const file = (kind: string) => path.join(OUT, `${kind}-${locale}-${name}-${scheme}.png`);
          if (name === 'off') await page.screenshot({ path: file('page'), fullPage: true });
          else await page.getByTestId('taskbar').screenshot({ path: file('taskbar') });
        }
      }
      await page.setViewportSize({ width: 400, height: 900 });
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(OUT, `narrow-${locale}.png`), fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}
