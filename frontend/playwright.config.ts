import { defineConfig } from '@playwright/test';

const python = process.env.E2E_PYTHON ?? 'python';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  use: {
    baseURL: 'http://localhost:55173',
    channel: process.env.E2E_BROWSER_CHANNEL,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `"${python}" -m tests.e2e_server`,
      cwd: '../backend',
      url: 'http://localhost:58000/openapi.json',
    },
    {
      command: 'npm run preview -- --host localhost --port 55173 --strictPort',
      url: 'http://localhost:55173',
    },
  ],
});
