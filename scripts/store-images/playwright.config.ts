import { defineConfig } from '@playwright/test';

/** Generates the store images (`pnpm store:images`); not part of the test suites. */
export default defineConfig({
  testDir: '.',
  testMatch: 'store-images.ts',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4555' },
  webServer: {
    command: 'node e2e/support/server.mjs',
    cwd: '../..',
    url: 'http://127.0.0.1:4555/ready',
    reuseExistingServer: true,
  },
});
