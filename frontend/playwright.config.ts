import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { E2E } from './e2e/env.mjs';

/**
 * End-to-end tests. They start their own backend (fresh SQLite DB on port 8010) and their own
 * `ng serve` (port 4210, proxied to 8010), so the development servers and data are never touched.
 *   npx playwright test            # headless
 *   npx playwright test --ui       # interactive
 * Browser: the locally installed Microsoft Edge (channel "msedge"); set PW_CHANNEL=chromium to use Playwright's Chromium.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: E2E.frontendUrl,
    locale: 'fr-FR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], channel: process.env['PW_CHANNEL'] === 'chromium' ? undefined : 'msedge' },
    },
  ],
  webServer: [
    {
      command: 'node e2e/start-backend.mjs',
      url: `http://localhost:${E2E.backendPort}/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `npx ng serve --port ${E2E.frontendPort} --proxy-config e2e/proxy.e2e.json`,
      url: E2E.frontendUrl,
      timeout: 180_000,
      reuseExistingServer: false,
      // Windows Smart App Control blocks the native bundler: use its WebAssembly build when it is installed.
      env: existsSync('node_modules/@rolldown/binding-wasm32-wasi') ? { NAPI_RS_FORCE_WASI: '1' } : {},
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
