import { defineConfig } from '@playwright/test'

const baseURL = process.env.SPINNER_URL || 'http://127.0.0.1:47137/magic-arrow/'
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 35000,
  fullyParallel: true,
  workers: 3,
  use: {
    baseURL,
    browserName: 'chromium',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    trace: 'retain-on-failure',
  },
  webServer: process.env.SPINNER_URL
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port 47137 --strictPort',
        url: baseURL,
        reuseExistingServer: false,
      },
})
