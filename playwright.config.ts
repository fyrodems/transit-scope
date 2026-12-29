import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: 'http://127.0.0.1:8787',
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  webServer: { command: process.env.NODE_PREVIEW ? 'npm run preview:node' : 'npm run preview:worker', url: 'http://127.0.0.1:8787/api/health', timeout: 60_000, reuseExistingServer: !process.env.CI },
})
