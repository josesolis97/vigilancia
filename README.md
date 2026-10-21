# Vigilancia

Control de rondas, fichajes y novedades para personal de vigilancia (Next.js App Router + Supabase).

## Requisitos

- Node 22 y npm
- Docker (necesario para Supabase local)

## Arranque local

```bash
npm install
cp .env.example .env.local
npm run db:start    # Supabase local (requiere Docker); completar las claves con `npm run db:status`
npm run dev
```

## Scripts

| Script                               | Descripcion                          |
| ------------------------------------ | ------------------------------------ |
| `npm test`                           | Tests unitarios/componentes (Vitest) |
| `npm run test:e2e`                   | E2E (Playwright)                     |
| `npm run lint` / `typecheck`         | ESLint / TypeScript                  |
| `npm run format` / `format:check`    | Prettier                             |
| `npm run db:start/stop/reset/status` | Supabase local                       |

Primera vez con Playwright: `npx playwright install chromium`.

## Estructura

`src/features/<dominio>/{domain,application,infrastructure,ui}`, `src/shared/*`,
`supabase/migrations`, `tests/{integration,e2e,fixtures}`.
