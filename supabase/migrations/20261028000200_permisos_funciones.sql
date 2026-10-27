-- Re-afirma los permisos de EXECUTE de todas las funciones de la app.
--
-- En produccion las funciones de las primeras migraciones habian vuelto a quedar
-- ejecutables por PUBLIC y anon (deriva: los revoke de esas migraciones no estaban
-- vigentes). Con la anon key, que es publica, cualquiera podia llamar por /rest/v1/rpc
-- funciones internas como insertar_ejecuciones, cerrar_vencidas o recalcular_estado.
--
-- Regla: ninguna funcion de public es ejecutable por anon/PUBLIC. Las internas (cron,
-- hook, recalculos) solo por service_role o supabase_auth_admin; el resto por
-- authenticated (y service_role). Idempotente: se puede reaplicar.

do $$
declare
  f record;
  -- Solo el servidor (service_role); ni anon ni authenticated.
  internas text[] := array[
    'recalcular_estado', 'cerrar_vencidas', 'baja_ejecuciones_futuras',
    'insertar_ejecuciones'
  ];
begin
  for f in
    select p.oid::regprocedure as firma, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind in ('f', 'p')
       -- Las de extensiones instaladas en public no son nuestras.
       and not exists (
         select 1 from pg_depend d
          where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
       )
  loop
    execute format('revoke execute on function %s from public, anon', f.firma);
    if f.proname = 'custom_access_token_hook' then
      execute format('revoke execute on function %s from authenticated, service_role', f.firma);
      execute format('grant execute on function %s to supabase_auth_admin', f.firma);
    elsif f.proname = 'disparar_generacion_ejecuciones' then
      -- Solo pg_cron (corre como postgres).
      execute format('revoke execute on function %s from authenticated, service_role', f.firma);
    elsif f.proname = any (internas) then
      execute format('revoke execute on function %s from authenticated', f.firma);
      execute format('grant execute on function %s to service_role', f.firma);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.firma);
    end if;
  end loop;
end $$;

-- anon nunca lee ni escribe tablas de la app (todo pasa con sesion). RLS ya lo frenaba;
-- esto es defensa en profundidad.
revoke all on all tables in schema public from anon;

-- Que no vuelva a pasar con objetos nuevos creados por postgres (migraciones). El EXECUTE
-- de PUBLIC es un default global de Postgres: un revoke por esquema no lo saca.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon;
alter default privileges for role postgres in schema public
  revoke all on tables from anon;
