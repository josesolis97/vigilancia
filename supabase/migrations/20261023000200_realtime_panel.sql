-- Slice 9 (9b): Realtime del dashboard (R7.2). Se publican las tablas cuyos cambios mueven el
-- panel. Supabase Realtime (postgres_changes) evalua la RLS de cada TABLA con el JWT de quien
-- se suscribe, asi que cada usuario recibe solo lo que sus politicas le dejan ver (empresa y,
-- para un guardia, objetivos asignados). Las vistas panel_* NO se publican (no admiten
-- Realtime): el cliente usa el evento como aviso y vuelve a consultarlas.
--
-- Atencion: el payload de un evento trae la fila completa de la tabla; el panel lo ignora y
-- no lo muestra (R7.4: nada de posiciones).

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['novedad', 'escaneo', 'fichaje', 'ronda_ejecucion'] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
