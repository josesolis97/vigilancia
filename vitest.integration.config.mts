import { defineConfig } from "vitest/config";

// Tests de integracion: requieren Supabase local corriendo (`npm run db:start`)
// y la base sembrada (`npm run db:reset`). No forman parte de `npm test`.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
