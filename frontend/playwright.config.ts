import { defineConfig } from '@playwright/test'

// Runs against an already running stack (Vite :5173 -> API). Use a disposable dev DB: the test creates an organization.
export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e-results',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173', viewport: { width: 1366, height: 820 }, locale: 'ru-RU' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
})
