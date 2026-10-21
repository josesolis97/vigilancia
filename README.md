# Vigilancia

Control de rondas, fichajes y novedades para personal de vigilancia (Next.js App Router + Supabase).

## Requisitos

- Node 22 y npm
- Docker (necesario para Supabase local). En este entorno Docker corre dentro de
  WSL (Ubuntu) y se usa el Supabase CLI nativo de Linux (`~/.local/bin/supabase`);
  los scripts `db:*` lo invocan via `wsl.exe`. Los endpoints locales
  (`127.0.0.1:54321` API, `:54322` DB, `:54323` Studio) son accesibles desde Windows.

## Arranque local

```bash
npm install
cp .env.example .env.local
npm run db:start    # Supabase local; completar las claves con `npm run db:status`
npm run db:reset    # aplica migraciones + supabase/seed.sql (usuarios de prueba)
npm run dev
```

Usuarios sembrados (password `password123`): `{guardia|supervisor|admin}.{x|y}@test.local`
(empresas X e Y). Solo para entorno local.

Despues de cambiar `supabase/config.toml` (p. ej. el Auth Hook) hay que reiniciar:
`npm run db:stop && npm run db:start`.

## Scripts

| Script                               | Descripcion                                                    |
| ------------------------------------ | -------------------------------------------------------------- |
| `npm test`                           | Tests unitarios/componentes (Vitest)                           |
| `npm run test:integration`           | Integracion RLS/RPC (Vitest); requiere Supabase local sembrado |
| `npm run test:e2e`                   | E2E (Playwright); requiere Supabase local + `.env.local`       |
| `npm run lint` / `typecheck`         | ESLint / TypeScript                                            |
| `npm run format` / `format:check`    | Prettier                                                       |
| `npm run db:start/stop/reset/status` | Supabase local                                                 |

Primera vez con Playwright: `npx playwright install chromium`.

## Estructura

`src/features/<dominio>/{domain,application,infrastructure,ui}`, `src/shared/*`,
`supabase/migrations`, `tests/{integration,e2e,fixtures}`.
