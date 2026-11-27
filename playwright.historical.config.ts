import { defineConfig } from '@playwright/test';

// Retained for diagnosis only. October contracts are not the current release gate.
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /0[123]-.*\.spec\.ts/,
  outputDir: 'test-results/historical',
  workers: 1,
  use: { baseURL: process.env.E2E_BASE_URL || 'http://localhost:3001' },
  globalSetup: './tests/e2e/global-setup.ts',
});
