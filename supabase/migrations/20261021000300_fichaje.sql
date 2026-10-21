-- Slice 4: fichaje (ingreso/egreso) inmutable, vista de turno abierto y RPCs idempotentes.

-- Trigger generico para hechos inmutables (fichaje; luego escaneo, novedad, adjunto).
-- Bloquea tambien a service_role y a funciones SECURITY DEFINER.
create function public.bloquear_mutacion() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  raise exception '% es inmutable (%)', tg_table_name, tg_op using errcode = '42501';
end;
$$;

-- Distancia en metros (Haversine, radio 6371000). Paridad con shared/geo/haversine.ts.
create function public.distancia_haversine_m(
  lat1 double precision, lng1 double precision,
  lat2 double precision, lng2 double precision
) returns double precision
  language sql immutable set search_path = ''
  as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    sin(radians(lat2 - lat1) / 2) ^ 2
    + cos(radians(lat1)) * cos(radians(lat2)) * sin(radians(lng2 - lng1) / 2) ^ 2
  )))
$$;
grant execute on function public.distancia_haversine_m(
  double precision, double precision, double precision, double precision
) to authenticated;

create type public.tipo_fichaje as enum ('ingreso', 'egreso');

create table public.fichaje (
  seq bigint generated always as identity,
  id uuid primary key, -- generado por el cliente (idempotencia)
  empresa_id uuid not null references public.empresa (id),
  guardia_id uuid not null,
  objetivo_id uuid not null,
  tipo public.tipo_fichaje not null,
  dispositivo_en timestamptz not null,
  servidor_en timestamptz not null default clock_timestamp(),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  precision_m double precision not null check (precision_m >= 0),
  fuera_de_zona boolean not null default false,
  precision_baja boolean not null default false,
  corrige_a uuid references public.fichaje (id),
  registrado_por uuid not null,
  foreign key (guardia_id, empresa_id) references public.perfil (id, empresa_id),
  foreign key (objetivo_id, empresa_id) references public.objetivo (id, empresa_id)
);
create index fichaje_guardia_idx on public.fichaje (guardia_id, seq desc);
create index fichaje_objetivo_idx on public.fichaje (objetivo_id, servidor_en desc);

create trigger fichaje_inmutable before update or delete on public.fichaje
  for each row execute function public.bloquear_mutacion();

alter table public.fichaje enable row level security;

-- Solo SELECT: toda escritura pasa por las RPC (no hay politicas INSERT/UPDATE/DELETE).
create policy fichaje_select on public.fichaje for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and (public.auth_rol() in ('supervisor', 'admin') or guardia_id = auth.uid())
  );

-- Turno abierto = el ultimo fichaje del guardia es un ingreso. Respeta RLS (invoker).
create view public.turno_abierto with (security_invoker = true) as
  select f.guardia_id, f.empresa_id, f.objetivo_id, f.id as fichaje_id, f.servidor_en as desde
    from public.fichaje f
   where f.tipo = 'ingreso'
     and f.seq = (select max(u.seq) from public.fichaje u where u.guardia_id = f.guardia_id);

-- Fichaje del guardia. Idempotente por p_id; serializado por guardia con lock.
create function public.registrar_fichaje(
  p_id uuid,
  p_objetivo_id uuid,
  p_tipo public.tipo_fichaje,
  p_lat double precision,
  p_lng double precision,
  p_precision_m double precision,
  p_dispositivo_en timestamptz
) returns public.fichaje
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid();
  v_obj public.objetivo;
  v_existente public.fichaje;
  v_ultimo public.fichaje;
  v_max_precision integer;
  v_fila public.fichaje;
begin
  if v_uid is null or public.auth_rol() is distinct from 'guardia' then
    raise exception 'solo un guardia puede fichar' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_precision_m is null then
    raise exception 'ubicacion_requerida' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  select * into v_existente from public.fichaje where id = p_id;
  if found then
    if v_existente.guardia_id = v_uid then
      return v_existente;
    end if;
    raise exception 'fichaje no accesible' using errcode = '42501';
  end if;

  select o.* into v_obj
    from public.objetivo o
   where o.id = p_objetivo_id
     and o.empresa_id = public.auth_empresa_id()
     and o.activo
     and exists (
       select 1 from public.asignacion_objetivo a
        where a.objetivo_id = o.id and a.guardia_id = v_uid
     );
  if not found then
    raise exception 'objetivo no asignado o inactivo' using errcode = '42501';
  end if;

  select * into v_ultimo from public.fichaje where guardia_id = v_uid order by seq desc limit 1;
  if p_tipo = 'ingreso' then
    if v_ultimo.tipo = 'ingreso' then
      raise exception 'turno_ya_abierto';
    end if;
  elsif v_ultimo.tipo is distinct from 'ingreso' then
    raise exception 'sin_turno_abierto';
  elsif v_ultimo.objetivo_id <> p_objetivo_id then
    raise exception 'objetivo_distinto';
  end if;

  select precision_max_m into v_max_precision
    from public.empresa where id = public.auth_empresa_id();

  insert into public.fichaje (
    id, empresa_id, guardia_id, objetivo_id, tipo, dispositivo_en,
    lat, lng, precision_m, fuera_de_zona, precision_baja, registrado_por
  ) values (
    p_id, public.auth_empresa_id(), v_uid, p_objetivo_id, p_tipo, p_dispositivo_en,
    p_lat, p_lng, p_precision_m,
    coalesce(
      v_obj.lat is not null and v_obj.lng is not null
      and public.distancia_haversine_m(p_lat, p_lng, v_obj.lat, v_obj.lng) > v_obj.radio_m,
      false
    ),
    p_precision_m > v_max_precision,
    v_uid
  ) returning * into v_fila;
  return v_fila;
end;
$$;
revoke execute on function public.registrar_fichaje(
  uuid, uuid, public.tipo_fichaje, double precision, double precision, double precision, timestamptz
) from public, anon;
grant execute on function public.registrar_fichaje(
  uuid, uuid, public.tipo_fichaje, double precision, double precision, double precision, timestamptz
) to authenticated;

-- Correccion de supervisor/admin: NUEVA fila vinculada con corrige_a (el original no cambia).
create function public.corregir_fichaje(
  p_id uuid,
  p_corrige_a uuid,
  p_tipo public.tipo_fichaje,
  p_dispositivo_en timestamptz
) returns public.fichaje
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_orig public.fichaje;
  v_existente public.fichaje;
  v_fila public.fichaje;
begin
  if public.auth_rol() not in ('supervisor', 'admin') then
    raise exception 'solo supervisor o admin puede corregir' using errcode = '42501';
  end if;
  select * into v_orig from public.fichaje
   where id = p_corrige_a and empresa_id = public.auth_empresa_id();
  if not found then
    raise exception 'fichaje no encontrado' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_orig.guardia_id::text, 0));

  select * into v_existente from public.fichaje where id = p_id;
  if found then
    if v_existente.empresa_id = v_orig.empresa_id and v_existente.corrige_a = p_corrige_a then
      return v_existente;
    end if;
    raise exception 'fichaje no accesible' using errcode = '42501';
  end if;

  insert into public.fichaje (
    id, empresa_id, guardia_id, objetivo_id, tipo, dispositivo_en,
    lat, lng, precision_m, fuera_de_zona, precision_baja, corrige_a, registrado_por
  ) values (
    p_id, v_orig.empresa_id, v_orig.guardia_id, v_orig.objetivo_id, p_tipo, p_dispositivo_en,
    v_orig.lat, v_orig.lng, v_orig.precision_m, v_orig.fuera_de_zona, v_orig.precision_baja,
    p_corrige_a, auth.uid()
  ) returning * into v_fila;
  return v_fila;
end;
$$;
revoke execute on function public.corregir_fichaje(uuid, uuid, public.tipo_fichaje, timestamptz)
  from public, anon;
grant execute on function public.corregir_fichaje(uuid, uuid, public.tipo_fichaje, timestamptz)
  to authenticated;
