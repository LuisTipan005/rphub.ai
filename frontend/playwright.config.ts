import { defineConfig } from '@playwright/test';

const python = process.env.E2E_PYTHON ?? 'python';
const frontendPort = process.env.E2E_FRONTEND_PORT ?? '55173';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  use: {
    baseURL: `http://localhost:${frontendPort}`,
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
      command: `npm run preview -- --host localhost --port ${frontendPort} --strictPort`,
      url: `http://localhost:${frontendPort}`,
    },
  ],
});
