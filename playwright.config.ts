import { defineConfig } from '@playwright/test';

const WEB = 3100;
const API = 3101;
const db = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgresql://crm:crm_dev_password@localhost:5432/crmclinicas?schema=public';

/**
 * Testes de ponta a ponta do navegador: sobem API (build em apps/api/dist) e web (build em
 * apps/web/.next) de verdade. Rode `pnpm build` antes (o script `test:browser` faz isso).
 * Cada teste cria a própria clínica com e-mail único; nada é truncado.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB}`,
    trace: 'retain-on-failure',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
  },
  webServer: [
    {
      command: 'node apps/api/dist/main.js',
      url: `http://localhost:${API}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        NODE_ENV: 'development',
        PORT: String(API),
        DATABASE_URL: db,
        JWT_ACCESS_SECRET: 'e2e-secret-e2e-secret-e2e-secret-e2e-secret',
        CORS_ORIGIN: `http://localhost:${WEB}`,
        WEB_URL: `http://localhost:${WEB}`,
        AUTH_RATE_LIMIT: '1000', // a suíte cadastra muitas clínicas do mesmo IP; produção mantém 10/min
      },
    },
    {
      command: `pnpm --filter @crmclinicas/web exec next start -p ${WEB}`,
      url: `http://localhost:${WEB}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { API_URL: `http://localhost:${API}`, NODE_ENV: 'production' },
    },
  ],
});
