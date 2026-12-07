import { defineConfig, devices } from '@playwright/test'

/**
 * The mainline check runs against a production build.
 * The dev server double-invokes effects, which would play a word twice.
 */
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'mainline.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 90_000,
  outputDir: 'test-results/mainline',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/mainline' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
    colorScheme: 'light',
    ...devices['Desktop Chrome'],
  },
  webServer: [
    {
      // 独立的测试数据库和端口，避免影响本地开发数据
      command: 'yarn server:e2e',
      url: 'http://127.0.0.1:3101/api/health',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'yarn build && yarn preview:e2e',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
})
