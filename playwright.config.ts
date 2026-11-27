import { defineConfig, devices } from '@playwright/test';

// Started by pnpm test:e2e inside the isolated school HTTP/database harness.
export default defineConfig({
  testDir: './tests/e2e/current',
  outputDir: 'test-results/current',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60000,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'qa/e2e-current/report', open: 'never' }],
    ['json', { outputFile: 'qa/e2e-current/results.json' }],
  ],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.SCHOOL_UI_BASE_URL,
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    navigationTimeout: 60000,
    actionTimeout: 15000,
  },
});
