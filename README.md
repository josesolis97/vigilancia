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

## Generacion de rondas (cron)

Las ejecuciones de ronda se generan por dos vias, ambas idempotentes
(`UNIQUE (plan_ronda_id, programada_inicio)` + `ON CONFLICT DO NOTHING`):

- **Cron**: `pg_cron` ejecuta cada 15 min `public.disparar_generacion_ejecuciones()`, que hace
  `POST` (via `pg_net`) a `/api/cron/ejecuciones` con `Authorization: Bearer $CRON_SECRET`
  y genera las proximas 24 h de todos los planes activos.
- **On-demand**: tras el ingreso de un guardia se generan las proximas 12 h de su objetivo.

Variables de entorno de la app: `CRON_SECRET` (secreto compartido, largo y aleatorio) y
`SUPABASE_SERVICE_ROLE_KEY` (solo servidor; la usa la generacion).

La URL y el secreto del cron no estan en la migracion: se cargan **por entorno** en Vault
(una sola vez; `vault.update_secret` para rotarlos):

```sql
select vault.create_secret('https://app.ejemplo.com/api/cron/ejecuciones', 'cron_ejecuciones_url');
select vault.create_secret('<mismo valor que CRON_SECRET>', 'cron_secret');
```

Sin esos secretos el job emite un WARNING y no hace nada. En local el contenedor de
Postgres no suele alcanzar el servidor de desarrollo de Windows: probar la ruta con
`curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/ejecuciones`.
Auto-hospedado: `pg_cron` debe estar en `shared_preload_libraries` y la base de `cron.database_name`.

## Estructura

`src/features/<dominio>/{domain,application,infrastructure,ui}`, `src/shared/*`,
`supabase/migrations`, `tests/{integration,e2e,fixtures}`.
