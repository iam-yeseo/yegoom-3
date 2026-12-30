import { defineConfig } from '@playwright/test';
import { workerStartupTimeout } from './tests/e2e/fixture-timeouts';
// E2E_PORT lets two checkouts run their browser tests at the same time (scripts/e2e-server.mjs reads the same variable).
const port = Number(process.env.E2E_PORT ?? 8788);
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 390, height: 844 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] },
    trace: 'retain-on-failure',
  },
  webServer: { command: 'node scripts/e2e-server.mjs', url: `http://localhost:${port}/api/health`, reuseExistingServer: false, timeout: workerStartupTimeout },
});
