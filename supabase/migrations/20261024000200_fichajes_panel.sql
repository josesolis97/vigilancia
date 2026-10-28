-- Slice 13b: panel de fichajes. Correccion con motivo (cadena lineal), turno abierto coherente con
-- las correcciones y vista de lectura para gestion (sin coordenadas).

-- ---------------------------------------------------------------------------
-- 1) Motivo de la correccion y cadena lineal.
-- ---------------------------------------------------------------------------
alter table public.fichaje add column motivo_correccion text;

-- Una correccion lleva motivo (3 a 500 caracteres); un fichaje original no. NOT VALID: las
-- correcciones anteriores a este cambio (sin motivo) no se revalidan.
alter table public.fichaje add constraint fichaje_motivo_correccion_check check (
  (corrige_a is null and motivo_correccion is null)
  or (
    corrige_a is not null
    and motivo_correccion is not null
    and length(btrim(motivo_correccion)) between 3 and 500
  )
) not valid;

-- Cada fichaje se corrige a lo sumo una vez (la cadena es lineal): se corrige la version vigente.
create unique index fichaje_corrige_a_uk on public.fichaje (corrige_a) where corrige_a is not null;

-- ---------------------------------------------------------------------------
-- 2) Version vigente de un fichaje: el final de su cadena de correcciones. Invoker: respeta RLS.
-- ---------------------------------------------------------------------------
create function public.fichaje_vigente(p_id uuid) returns setof public.fichaje
  language sql stable set search_path = ''
  as $$
  with recursive c as (
    select f.id, 0 as n from public.fichaje f where f.id = p_id
    union all
    select x.id, c.n + 1 from public.fichaje x join c on x.corrige_a = c.id
  )
  select f.* from public.fichaje f where f.id = (select id from c order by n desc limit 1)
$$;
revoke execute on function public.fichaje_vigente(uuid) from public, anon;
grant execute on function public.fichaje_vigente(uuid) to authenticated;

-- Turno abierto = el ULTIMO fichaje original del guardia (corrige_a nulo), en su version vigente,
-- es un ingreso. Antes se miraba el ultimo por seq: corregir un fichaje viejo lo convertia en
-- "el ultimo" y dejaba al guardia con un turno fantasma.
create or replace view public.turno_abierto with (security_invoker = true) as
  select r.guardia_id,
         r.empresa_id,
         e.objetivo_id,
         e.id as fichaje_id,
         case when e.corrige_a is null then e.servidor_en else e.dispositivo_en end as desde
    from public.fichaje r
   cross join lateral public.fichaje_vigente(r.id) e
   where r.corrige_a is null
     and r.seq = (
       select max(u.seq) from public.fichaje u
        where u.guardia_id = r.guardia_id and u.corrige_a is null
     )
     and e.tipo = 'ingreso';

-- registrar_fichaje: mismo criterio para el estado previo del guardia (unico cambio: v_ultimo).
create or replace function public.registrar_fichaje(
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

  -- Ultimo fichaje ORIGINAL del guardia, en su version vigente (con las correcciones aplicadas).
  select e.* into v_ultimo
    from public.fichaje r
   cross join lateral public.fichaje_vigente(r.id) e
   where r.guardia_id = v_uid and r.corrige_a is null
   order by r.seq desc
   limit 1;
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

-- ---------------------------------------------------------------------------
-- 3) Correccion con motivo obligatorio. Reemplaza la firma de 4 argumentos.
-- ---------------------------------------------------------------------------
drop function public.corregir_fichaje(uuid, uuid, public.tipo_fichaje, timestamptz);

create function public.corregir_fichaje(
  p_id uuid,
  p_corrige_a uuid,
  p_tipo public.tipo_fichaje,
  p_dispositivo_en timestamptz,
  p_motivo text
) returns public.fichaje
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_motivo text := btrim(p_motivo);
  v_orig public.fichaje;
  v_existente public.fichaje;
  v_fila public.fichaje;
begin
  if coalesce(public.auth_rol() in ('supervisor', 'admin'), false) is not true then
    raise exception 'solo supervisor o admin puede corregir' using errcode = '42501';
  end if;
  if v_motivo is null or length(v_motivo) < 3 or length(v_motivo) > 500 then
    raise exception 'motivo_requerido' using errcode = '22023';
  end if;
  -- Tolerancia de 5 min por diferencias de reloj; una correccion no puede ser del futuro.
  if p_dispositivo_en is null or p_dispositivo_en > now() + interval '5 minutes' then
    raise exception 'fecha_futura' using errcode = '22023';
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

  if exists (select 1 from public.fichaje where corrige_a = p_corrige_a) then
    raise exception 'fichaje_ya_corregido' using errcode = '23505';
  end if;

  insert into public.fichaje (
    id, empresa_id, guardia_id, objetivo_id, tipo, dispositivo_en,
    lat, lng, precision_m, fuera_de_zona, precision_baja, corrige_a, motivo_correccion, registrado_por
  ) values (
    p_id, v_orig.empresa_id, v_orig.guardia_id, v_orig.objetivo_id, p_tipo, p_dispositivo_en,
    v_orig.lat, v_orig.lng, v_orig.precision_m, v_orig.fuera_de_zona, v_orig.precision_baja,
    p_corrige_a, v_motivo, auth.uid()
  ) returning * into v_fila;
  return v_fila;
end;
$$;
revoke execute on function public.corregir_fichaje(
  uuid, uuid, public.tipo_fichaje, timestamptz, text
) from public, anon;
grant execute on function public.corregir_fichaje(
  uuid, uuid, public.tipo_fichaje, timestamptz, text
) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Lectura del panel: solo gestion, security_invoker (la RLS de fichaje acota la empresa).
--    Sin lat/lng: se muestran distancia al objetivo y precision.
-- ---------------------------------------------------------------------------
create view public.panel_fichajes with (security_invoker = true) as
  select f.id,
         f.seq,
         f.empresa_id,
         f.guardia_id,
         g.nombre as guardia_nombre,
         f.objetivo_id,
         o.nombre as objetivo_nombre,
         f.tipo,
         f.dispositivo_en,
         f.servidor_en,
         f.precision_m,
         f.fuera_de_zona,
         f.precision_baja,
         case
           when o.lat is not null and o.lng is not null
           then round(public.distancia_haversine_m(f.lat, f.lng, o.lat, o.lng))::integer
         end as distancia_m,
         o.radio_m,
         f.corrige_a,
         f.motivo_correccion,
         f.registrado_por,
         r.nombre as registrado_por_nombre
    from public.fichaje f
    join public.objetivo o on o.id = f.objetivo_id and o.empresa_id = f.empresa_id
    join public.perfil g on g.id = f.guardia_id and g.empresa_id = f.empresa_id
    left join public.perfil r on r.id = f.registrado_por and r.empresa_id = f.empresa_id
   where public.es_gestion()
     and public.puede_ver_objetivo(f.objetivo_id);

revoke all on public.panel_fichajes from public, anon;
grant select on public.panel_fichajes to authenticated;
