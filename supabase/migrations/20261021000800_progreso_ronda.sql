-- Slice 6 (UI guardia): progreso de rondas. La RLS de escaneo solo deja leer los propios,
-- pero el progreso de una ronda es de todos los que pueden verla (otro guardia del mismo
-- objetivo, supervisor). Devuelve solo los puntos con escaneo VALIDO, sin datos del autor.

create function public.puntos_escaneados(p_ejecuciones uuid[])
  returns table (ronda_ejecucion_id uuid, punto_control_id uuid)
  language sql stable security definer set search_path = ''
  as $$
  select distinct s.ronda_ejecucion_id, s.punto_control_id
    from public.escaneo s
    join public.ronda_ejecucion e on e.id = s.ronda_ejecucion_id
   where s.ronda_ejecucion_id = any (coalesce(p_ejecuciones, '{}'))
     and s.valido
     and public.puede_ver_objetivo(e.objetivo_id)
$$;
revoke execute on function public.puntos_escaneados(uuid[]) from public, anon;
grant execute on function public.puntos_escaneados(uuid[]) to authenticated;
