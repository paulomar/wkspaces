import { defineConfig } from '@playwright/test';
import base from '../../playwright.config';

// The taskbar only knows real windows: this suite always shows the browser.
process.env.OW_HEADLESS = '0';
// The first connection is tested with the normal build, everything else with prepare.mjs's copy.
process.env.OW_EXTENSION_PATH ??=
  process.env.npm_lifecycle_event === 'e2e:companion-first'
    ? '.output/chrome-mv3'
    : '.output/companion-test';

/** The companion app with a real browser (`pnpm e2e:companion`, Windows only). */
export default defineConfig({
  ...base,
  testDir: '.',
  outputDir: '../../test-results',
  retries: 0,
  timeout: 300_000,
  reporter: 'list',
  webServer: {
    command: 'node e2e/support/server.mjs',
    cwd: '../..',
    url: 'http://127.0.0.1:4555/ready',
    reuseExistingServer: !process.env.CI,
  },
});
