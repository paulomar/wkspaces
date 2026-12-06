import { defineConfig } from '@playwright/test';

const port = Number(process.env.OW_E2E_PORT ?? 4555);

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // each test launches its own browser profile; keep window focus deterministic
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    baseURL: `http://127.0.0.1:${port}`,
  },
  webServer: {
    command: 'node e2e/support/server.mjs',
    url: `http://127.0.0.1:${port}/ready`,
    reuseExistingServer: !process.env.CI,
  },
});
