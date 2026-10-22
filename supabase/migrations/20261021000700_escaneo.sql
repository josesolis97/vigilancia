-- Slice 6 (6b): escaneo inmutable, RPC registrar_escaneo idempotente, recalculo de estado,
-- cierre periodico de rondas vencidas y baja de ejecuciones futuras al desactivar un plan.

-- ---------------------------------------------------------------------------
-- Helpers centralizados de acceso (decision #253): cuando se sumen los roles
-- operador y cliente solo hay que cambiar estas funciones, no cada politica.
-- ---------------------------------------------------------------------------

-- Rol de gestion: ve toda la empresa y escribe planes/correcciones.
create function public.es_gestion() returns boolean
  language sql stable set search_path = ''
  as $$ select coalesce(public.auth_rol() in ('supervisor', 'admin'), false) $$;

-- El usuario esta asignado al objetivo (de su empresa).
create function public.es_guardia_asignado(p_objetivo_id uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
  select exists (
    select 1 from public.asignacion_objetivo a
     where a.objetivo_id = p_objetivo_id
       and a.guardia_id = auth.uid()
       and a.empresa_id = public.auth_empresa_id()
  )
$$;

-- Puede ver el objetivo: es de su empresa y es gestion o guardia asignado.
create function public.puede_ver_objetivo(p_objetivo_id uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
  select exists (
    select 1 from public.objetivo o
     where o.id = p_objetivo_id
       and o.empresa_id = public.auth_empresa_id()
       and (public.es_gestion() or public.es_guardia_asignado(o.id))
  )
$$;

revoke execute on function public.es_gestion() from public, anon;
revoke execute on function public.es_guardia_asignado(uuid) from public, anon;
revoke execute on function public.puede_ver_objetivo(uuid) from public, anon;
grant execute on function public.es_gestion() to authenticated;
grant execute on function public.es_guardia_asignado(uuid) to authenticated;
grant execute on function public.puede_ver_objetivo(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Tabla escaneo
-- ---------------------------------------------------------------------------

alter table public.ronda_ejecucion
  add constraint ronda_ejecucion_id_empresa_uk unique (id, empresa_id);
alter table public.punto_control
  add constraint punto_control_id_empresa_uk unique (id, empresa_id);

create table public.escaneo (
  seq bigint generated always as identity,
  id uuid primary key, -- generado por el cliente (idempotencia)
  empresa_id uuid not null references public.empresa (id),
  ronda_ejecucion_id uuid,
  punto_control_id uuid,
  qr_token_leido text not null check (length(qr_token_leido) <= 200),
  guardia_id uuid not null,
  dispositivo_en timestamptz not null,
  servidor_en timestamptz not null default clock_timestamp(),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  precision_m double precision not null check (precision_m >= 0),
  distancia_m double precision,
  valido boolean not null,
  motivos text[] not null default '{}',
  reloj_sospechoso boolean not null default false,
  -- valido <=> sin motivos; un escaneo valido siempre apunta a su ronda y punto.
  check (valido = (cardinality(motivos) = 0)),
  check (not valido or (ronda_ejecucion_id is not null and punto_control_id is not null)),
  foreign key (guardia_id, empresa_id) references public.perfil (id, empresa_id),
  foreign key (ronda_ejecucion_id, empresa_id)
    references public.ronda_ejecucion (id, empresa_id),
  foreign key (punto_control_id, empresa_id) references public.punto_control (id, empresa_id)
);
create index escaneo_ronda_idx on public.escaneo (ronda_ejecucion_id, seq);
create index escaneo_guardia_idx on public.escaneo (guardia_id, seq desc);
-- Un punto cuenta una sola vez por ejecucion (R4.6), tambien a nivel de datos.
create unique index escaneo_punto_valido_uk
  on public.escaneo (ronda_ejecucion_id, punto_control_id) where valido;

create trigger escaneo_inmutable before update or delete on public.escaneo
  for each row execute function public.bloquear_mutacion();

alter table public.escaneo enable row level security;

-- Solo SELECT: toda escritura pasa por registrar_escaneo.
create policy escaneo_select on public.escaneo for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and (public.es_gestion() or guardia_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- recalcular_estado: estado derivado de los escaneos validos (espejo de estado-ronda.ts)
-- ---------------------------------------------------------------------------

create function public.recalcular_estado(p_ejecucion_id uuid) returns public.estado_ronda
  language plpgsql security definer set search_path = ''
  as $$
declare
  e public.ronda_ejecucion;
  v_req uuid[];
  v_total integer;
  v_contados integer;
  v_calc public.estado_ronda;
  v_nuevo public.estado_ronda;
  v_tarde boolean;
  v_rangos text[] := array['pendiente', 'en_curso', 'vencida', 'incompleta', 'completa'];
begin
  select * into e from public.ronda_ejecucion where id = p_ejecucion_id for update;
  if not found then
    raise exception 'ronda no encontrada' using errcode = '42501';
  end if;
  -- completa es terminal (decision #240).
  if e.estado = 'completa' then
    return e.estado;
  end if;

  select coalesce(array_agg((x ->> 'punto_control_id')::uuid), '{}')
    into v_req from jsonb_array_elements(e.snapshot -> 'puntos') x;
  v_total := cardinality(v_req);
  select count(distinct s.punto_control_id) into v_contados
    from public.escaneo s
   where s.ronda_ejecucion_id = e.id and s.valido and s.punto_control_id = any (v_req);

  v_calc := case
    when v_total > 0 and v_contados = v_total then 'completa'
    when clock_timestamp() > e.ventana_fin then
      case when v_contados > 0 then 'incompleta' else 'vencida' end
    else
      case when v_contados > 0 then 'en_curso' else 'pendiente' end
  end;
  -- Nunca se degrada: solo mejora (vencida -> incompleta -> completa).
  v_nuevo := case
    when array_position(v_rangos, v_calc::text) >= array_position(v_rangos, e.estado::text)
      then v_calc
    else e.estado
  end;

  -- Algun punto contado lo registro el servidor despues del cierre (escaneo offline).
  select coalesce(bool_or(q.primero > e.ventana_fin), false) into v_tarde
    from (
      select min(s.servidor_en) as primero
        from public.escaneo s
       where s.ronda_ejecucion_id = e.id and s.valido and s.punto_control_id = any (v_req)
       group by s.punto_control_id
    ) q;

  update public.ronda_ejecucion
     set estado = v_nuevo, sincronizada_tarde = sincronizada_tarde or v_tarde
   where id = e.id;
  return v_nuevo;
end;
$$;
revoke execute on function public.recalcular_estado(uuid) from public, anon, authenticated;
grant execute on function public.recalcular_estado(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- registrar_escaneo
-- ---------------------------------------------------------------------------

create function public.registrar_escaneo(
  p_id uuid,
  p_qr_token text,
  p_ronda_ejecucion_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_precision_m double precision,
  p_dispositivo_en timestamptz
) returns public.escaneo
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid();
  v_empresa uuid := public.auth_empresa_id();
  v_existente public.escaneo;
  v_punto public.punto_control;
  v_turno_obj uuid;
  v_ej public.ronda_ejecucion;
  v_emp public.empresa;
  v_servidor timestamptz := clock_timestamp();
  v_motivos text[] := '{}';
  v_dist double precision;
  v_reloj boolean;
  v_contados uuid[];
  v_orden integer;
  v_siguiente integer;
  v_fila public.escaneo;
begin
  if v_uid is null or public.auth_rol() is distinct from 'guardia' then
    raise exception 'solo un guardia puede escanear' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_precision_m is null then
    raise exception 'ubicacion_requerida' using errcode = '22023';
  end if;
  if p_qr_token is null or p_dispositivo_en is null then
    raise exception 'datos_requeridos' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  select * into v_existente from public.escaneo where id = p_id;
  if found then
    if v_existente.guardia_id = v_uid then
      return v_existente;
    end if;
    raise exception 'escaneo no accesible' using errcode = '42501';
  end if;

  select * into v_emp from public.empresa where id = v_empresa;
  v_reloj := abs(extract(epoch from (v_servidor - p_dispositivo_en)))
             > v_emp.umbral_reloj_min * 60;

  -- Punto por token (activo, objetivo activo) y visible para este guardia.
  select p.* into v_punto
    from public.punto_activo_por_token(p_qr_token) p
   where public.puede_ver_objetivo(p.objetivo_id);

  -- Ronda: la indicada por el cliente (si es visible) o la de la ventana que contiene el punto.
  if p_ronda_ejecucion_id is not null then
    select e.* into v_ej from public.ronda_ejecucion e
     where e.id = p_ronda_ejecucion_id and public.puede_ver_objetivo(e.objetivo_id);
  elsif v_punto.id is not null then
    select e.* into v_ej from public.ronda_ejecucion e
     where e.objetivo_id = v_punto.objetivo_id
       and p_dispositivo_en between e.programada_inicio and e.ventana_fin
       and exists (
         select 1 from jsonb_array_elements(e.snapshot -> 'puntos') x
          where (x ->> 'punto_control_id')::uuid = v_punto.id
       )
     order by exists (
                select 1 from public.escaneo s
                 where s.ronda_ejecucion_id = e.id and s.valido
                   and s.punto_control_id = v_punto.id
              ),
              e.programada_inicio
     limit 1;
  end if;

  if v_ej.id is not null then
    -- Serializa el conteo por ejecucion (dos guardias, mismo punto).
    perform pg_advisory_xact_lock(hashtextextended(v_ej.id::text, 1));
    select coalesce(array_agg(s.punto_control_id), '{}') into v_contados
      from public.escaneo s where s.ronda_ejecucion_id = v_ej.id and s.valido;
  else
    v_contados := '{}';
  end if;

  if v_punto.id is null then
    v_motivos := array['token_desconocido'];
  else
    select t.objetivo_id into v_turno_obj from public.turno_abierto t where t.guardia_id = v_uid;
    if v_turno_obj is null then
      v_motivos := array_append(v_motivos, 'sin_turno');
    elsif v_turno_obj <> v_punto.objetivo_id then
      v_motivos := array_append(v_motivos, 'objetivo_incorrecto');
    end if;

    v_dist := public.distancia_haversine_m(p_lat, p_lng, v_punto.lat, v_punto.lng);
    if v_dist > v_punto.radio_m then
      v_motivos := array_append(v_motivos, 'fuera_de_radio');
    end if;
    if p_precision_m > v_emp.precision_max_m then
      v_motivos := array_append(v_motivos, 'precision_baja');
    end if;

    if v_ej.id is null then
      v_motivos := array_append(v_motivos, 'fuera_de_ventana');
    elsif v_ej.objetivo_id <> v_punto.objetivo_id then
      if not 'objetivo_incorrecto' = any (v_motivos) then
        v_motivos := array_append(v_motivos, 'punto_ajeno');
      end if;
    else
      -- Valida contra el SNAPSHOT de la ejecucion, no contra el plan vivo.
      select (x ->> 'orden')::integer into v_orden
        from jsonb_array_elements(v_ej.snapshot -> 'puntos') x
       where (x ->> 'punto_control_id')::uuid = v_punto.id;
      if v_orden is null then
        v_motivos := array_append(v_motivos, 'punto_ajeno');
      end if;
      if p_dispositivo_en < v_ej.programada_inicio or p_dispositivo_en > v_ej.ventana_fin then
        v_motivos := array_append(v_motivos, 'fuera_de_ventana');
      end if;
      if v_orden is not null then
        if v_punto.id = any (v_contados) then
          v_motivos := array_append(v_motivos, 'duplicado_punto');
        elsif coalesce((v_ej.snapshot ->> 'orden_obligatorio')::boolean, false) then
          select min((x ->> 'orden')::integer) into v_siguiente
            from jsonb_array_elements(v_ej.snapshot -> 'puntos') x
           where not (x ->> 'punto_control_id')::uuid = any (v_contados);
          if v_orden <> v_siguiente then
            v_motivos := array_append(v_motivos, 'orden_incorrecto');
          end if;
        end if;
      end if;
    end if;
  end if;

  insert into public.escaneo (
    id, empresa_id, ronda_ejecucion_id, punto_control_id, qr_token_leido, guardia_id,
    dispositivo_en, servidor_en, lat, lng, precision_m, distancia_m, valido, motivos,
    reloj_sospechoso
  ) values (
    p_id, v_empresa, v_ej.id, v_punto.id, left(p_qr_token, 200), v_uid,
    p_dispositivo_en, v_servidor, p_lat, p_lng, p_precision_m, v_dist,
    cardinality(v_motivos) = 0, v_motivos, v_reloj
  ) returning * into v_fila;

  if v_fila.valido then
    perform public.recalcular_estado(v_ej.id);
  end if;
  return v_fila;
end;
$$;
revoke execute on function public.registrar_escaneo(
  uuid, text, uuid, double precision, double precision, double precision, timestamptz
) from public, anon;
grant execute on function public.registrar_escaneo(
  uuid, text, uuid, double precision, double precision, double precision, timestamptz
) to authenticated;

-- ---------------------------------------------------------------------------
-- cerrar_vencidas: pg_cron cada 5 minutos (R4.3)
-- ---------------------------------------------------------------------------

create function public.cerrar_vencidas() returns integer
  language plpgsql security definer set search_path = ''
  as $$
declare
  r record;
  v_cerradas integer := 0;
begin
  for r in
    select e.id from public.ronda_ejecucion e
     where e.estado in ('pendiente', 'en_curso') and e.ventana_fin < clock_timestamp()
     order by e.ventana_fin
  loop
    perform public.recalcular_estado(r.id);
    v_cerradas := v_cerradas + 1;
  end loop;
  return v_cerradas;
end;
$$;
revoke execute on function public.cerrar_vencidas() from public, anon, authenticated;
grant execute on function public.cerrar_vencidas() to service_role;

-- Mismo nombre = reemplaza el job: reaplicar la migracion es idempotente.
select cron.schedule('cerrar-vencidas', '*/5 * * * *', $job$select public.cerrar_vencidas()$job$);

-- ---------------------------------------------------------------------------
-- Desactivar un plan da de baja sus ejecuciones FUTURAS sin hechos.
-- Se borran (no se agrega un estado 'cancelada'): una ejecucion pendiente que aun no
-- empezo ni tiene escaneos no es historia, y asi no ensucia dashboards ni % de cumplimiento.
-- Las ya iniciadas (ventana abierta o pasada) y las que tienen escaneos se conservan.
-- ---------------------------------------------------------------------------

create function public.baja_ejecuciones_futuras() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
begin
  delete from public.ronda_ejecucion e
   where e.plan_ronda_id = new.id
     and e.estado = 'pendiente'
     and e.programada_inicio > clock_timestamp()
     and not exists (select 1 from public.escaneo s where s.ronda_ejecucion_id = e.id);
  return new;
end;
$$;
revoke execute on function public.baja_ejecuciones_futuras() from public, anon, authenticated;

create trigger plan_ronda_desactivado after update of activo on public.plan_ronda
  for each row when (old.activo and not new.activo)
  execute function public.baja_ejecuciones_futuras();
