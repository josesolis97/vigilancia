-- Slice 5 (5.6): disparador de la generacion de rondas con pg_cron + pg_net.
-- Cada 15 minutos Postgres llama a POST {cron_ejecuciones_url} con `Authorization: Bearer {cron_secret}`
-- (ruta Next /api/cron/ejecuciones, que valida CRON_SECRET y genera las proximas 24 h).
--
-- La URL y el secreto NO viven en la migracion: se guardan en Vault por entorno (ver README):
--   select vault.create_secret('https://app.ejemplo.com/api/cron/ejecuciones', 'cron_ejecuciones_url');
--   select vault.create_secret('<mismo valor que CRON_SECRET>', 'cron_secret');
-- Si faltan, el job emite un WARNING y no hace nada (no rompe).

create extension if not exists pg_cron;
create extension if not exists pg_net;

create function public.disparar_generacion_ejecuciones() returns bigint
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_url text;
  v_secreto text;
begin
  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'cron_ejecuciones_url';
  select decrypted_secret into v_secreto
    from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secreto is null then
    raise warning 'cron ejecuciones: faltan los secretos cron_ejecuciones_url / cron_secret en Vault';
    return null;
  end if;
  -- Asincrono: devuelve el id de la peticion; el resultado queda en net._http_response.
  return net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secreto
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;
revoke execute on function public.disparar_generacion_ejecuciones()
  from public, anon, authenticated, service_role;

-- cron.schedule con el mismo nombre reemplaza el job: reaplicar la migracion es idempotente.
select cron.schedule(
  'generar-ejecuciones',
  '*/15 * * * *',
  $job$select public.disparar_generacion_ejecuciones()$job$
);
