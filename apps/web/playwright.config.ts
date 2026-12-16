import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4179';
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  outputDir: '../../test-results/e2e',
  use: { baseURL: url, launchOptions: { args: ['--enable-unsafe-swiftshader'] } },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
  webServer: { command: 'vite build && vite preview --port 4179 --strictPort', url },
});
