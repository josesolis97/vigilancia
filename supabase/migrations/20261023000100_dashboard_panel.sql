-- Slice 9 (9a): vistas de lectura del dashboard del supervisor (R7.1, R7.3, R7.4).
--
-- Todas son `security_invoker = true`: la consulta corre con los permisos de QUIEN la hace, asi
-- la RLS de las tablas de origen (fichaje, ronda_ejecucion, escaneo, novedad, perfil, objetivo)
-- acota cada empresa a si misma. Ademas filtran con los helpers de acceso (es_gestion /
-- puede_ver_objetivo, decision #253): un guardia, aunque tenga el objetivo asignado, no ve
-- nada por estas vistas (son del panel de gestion).
--
-- Ninguna vista expone lat/lng: el panel muestra hechos de fichaje y escaneo, nunca
-- posiciones (R7.4). "Hoy" es el dia local de la empresa (empresa.tz).

-- ---------------------------------------------------------------------------
-- Guardias en turno: ultimo fichaje del guardia = ingreso (turno_abierto).
-- ---------------------------------------------------------------------------
create view public.panel_guardias_en_turno with (security_invoker = true) as
  select t.empresa_id,
         t.guardia_id,
         p.nombre as guardia_nombre,
         t.objetivo_id,
         o.nombre as objetivo_nombre,
         t.desde,
         f.fuera_de_zona,
         f.precision_baja
    from public.turno_abierto t
    join public.fichaje f on f.id = t.fichaje_id
    join public.perfil p on p.id = t.guardia_id and p.empresa_id = t.empresa_id
    join public.objetivo o on o.id = t.objetivo_id and o.empresa_id = t.empresa_id
   where public.es_gestion()
     and public.puede_ver_objetivo(t.objetivo_id);

-- ---------------------------------------------------------------------------
-- Rondas del dia (hora local de la empresa) con estado efectivo: el cron cierra las vencidas
-- cada 5 min, pero el panel no debe mostrar "pendiente" una ronda cuya ventana ya paso.
-- ---------------------------------------------------------------------------
create view public.panel_rondas_hoy with (security_invoker = true) as
  select e.empresa_id,
         e.id as ejecucion_id,
         e.objetivo_id,
         o.nombre as objetivo_nombre,
         e.plan_ronda_id,
         e.snapshot ->> 'nombre' as plan_nombre,
         e.programada_inicio,
         e.ventana_fin,
         e.estado,
         case
           when e.estado = 'pendiente' and e.ventana_fin < now() then 'vencida'::public.estado_ronda
           when e.estado = 'en_curso' and e.ventana_fin < now() then 'incompleta'::public.estado_ronda
           else e.estado
         end as estado_efectivo,
         jsonb_array_length(e.snapshot -> 'puntos') as puntos_total,
         (select count(distinct s.punto_control_id)
            from public.escaneo s
           where s.ronda_ejecucion_id = e.id and s.valido) as puntos_ok,
         e.sincronizada_tarde
    from public.ronda_ejecucion e
    join public.objetivo o on o.id = e.objetivo_id and o.empresa_id = e.empresa_id
    join public.empresa m on m.id = e.empresa_id
   where public.es_gestion()
     and public.puede_ver_objetivo(e.objetivo_id)
     -- Acota por indice antes del calculo exacto del dia local (superconjunto seguro).
     and e.programada_inicio between now() - interval '2 days' and now() + interval '2 days'
     and (e.programada_inicio at time zone m.tz)::date = (now() at time zone m.tz)::date;

-- ---------------------------------------------------------------------------
-- Novedades (las mas recientes se piden con ORDER BY servidor_en desc LIMIT n).
-- ---------------------------------------------------------------------------
create view public.panel_novedades_recientes with (security_invoker = true) as
  select n.empresa_id,
         n.seq,
         n.id,
         n.objetivo_id,
         o.nombre as objetivo_nombre,
         n.guardia_id,
         p.nombre as guardia_nombre,
         n.tipo_novedad_id,
         t.nombre as tipo_nombre,
         n.gravedad,
         n.texto,
         n.servidor_en,
         n.corrige_a,
         exists (select 1 from public.novedad c where c.corrige_a = n.id) as corregida
    from public.novedad n
    join public.objetivo o on o.id = n.objetivo_id and o.empresa_id = n.empresa_id
    join public.perfil p on p.id = n.guardia_id and p.empresa_id = n.empresa_id
    join public.tipo_novedad t on t.id = n.tipo_novedad_id and t.empresa_id = n.empresa_id
   where public.es_gestion()
     and public.puede_ver_objetivo(n.objetivo_id);

-- ---------------------------------------------------------------------------
-- Escaneos invalidos del dia. El objetivo sale de la ronda o del punto; un token desconocido
-- no tiene ninguno (objetivo_id null): aparece solo sin filtro por objetivo.
-- ---------------------------------------------------------------------------
create view public.panel_escaneos_invalidos_hoy with (security_invoker = true) as
  select s.empresa_id,
         s.seq,
         s.id,
         coalesce(r.objetivo_id, pc.objetivo_id) as objetivo_id,
         o.nombre as objetivo_nombre,
         s.guardia_id,
         p.nombre as guardia_nombre,
         pc.nombre as punto_nombre,
         s.motivos,
         s.distancia_m,
         s.reloj_sospechoso,
         s.servidor_en,
         s.dispositivo_en
    from public.escaneo s
    join public.empresa m on m.id = s.empresa_id
    join public.perfil p on p.id = s.guardia_id and p.empresa_id = s.empresa_id
    left join public.ronda_ejecucion r on r.id = s.ronda_ejecucion_id
    left join public.punto_control pc on pc.id = s.punto_control_id
    left join public.objetivo o on o.id = coalesce(r.objetivo_id, pc.objetivo_id)
   where not s.valido
     and public.es_gestion()
     and (o.id is null or public.puede_ver_objetivo(o.id))
     and s.servidor_en between now() - interval '2 days' and now() + interval '1 day'
     and (s.servidor_en at time zone m.tz)::date = (now() at time zone m.tz)::date;

-- Solo usuarios autenticados (y, por RLS + es_gestion, solo gestion).
revoke all on public.panel_guardias_en_turno from public, anon;
revoke all on public.panel_rondas_hoy from public, anon;
revoke all on public.panel_novedades_recientes from public, anon;
revoke all on public.panel_escaneos_invalidos_hoy from public, anon;
grant select on public.panel_guardias_en_turno to authenticated;
grant select on public.panel_rondas_hoy to authenticated;
grant select on public.panel_novedades_recientes to authenticated;
grant select on public.panel_escaneos_invalidos_hoy to authenticated;
