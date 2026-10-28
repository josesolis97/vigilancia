import { defineConfig, devices } from "@playwright/test";

import { API_SERVICE_KEY } from "./tests/integration/helpers";

// E2E_PORT: contra un build de produccion (`next build` + `next start -p E2E_PORT`), necesario
// para probar el service worker. Sin ella, el servidor de desarrollo en :3000.
const PORT = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: "./tests/e2e",
  // Los specs comparten usuarios sembrados (un guardia solo puede tener un turno abierto).
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: process.env.E2E_PORT ? `npx next start -p ${PORT}` : "npm run dev",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    // El server action de generacion de rondas usa la service key de Supabase local (publica).
    env: process.env.E2E_PORT
      ? { SUPABASE_SERVICE_ROLE_KEY: API_SERVICE_KEY }
      : undefined,
  },
});
