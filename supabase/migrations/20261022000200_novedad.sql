-- Slice 7 (7b): libro de novedades. novedad inmutable (correcciones con corrige_a),
-- RPC registrar_novedad / corregir_novedad idempotentes. Los adjuntos y el bucket de
-- Storage estan en la migracion siguiente.

create table public.novedad (
  seq bigint generated always as identity,
  id uuid primary key, -- generado por el cliente (idempotencia)
  empresa_id uuid not null references public.empresa (id),
  objetivo_id uuid not null,
  guardia_id uuid not null,
  tipo_novedad_id uuid not null,
  -- Gravedad congelada al registrar: editar el tipo despues no reescribe la historia.
  gravedad public.gravedad_novedad not null,
  texto text not null check (length(btrim(texto)) between 1 and 2000),
  punto_control_id uuid,
  ronda_ejecucion_id uuid,
  corrige_a uuid,
  -- Fotos que el cliente se compromete a subir. requiere_foto se valida contra este numero
  -- al registrar (la foto puede llegar despues, p. ej. cola offline); cada adjunto subido
  -- queda en novedad_adjunto y el libro marca las pendientes.
  adjuntos_declarados smallint not null default 0 check (adjuntos_declarados between 0 and 10),
  dispositivo_en timestamptz not null,
  servidor_en timestamptz not null default clock_timestamp(),
  -- Ubicacion puntual y opcional (Ley 25.326: solo con turno abierto, nunca continua).
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  precision_m double precision check (precision_m >= 0),
  -- Quien la cargo: el guardia, o el supervisor/admin que corrige.
  registrado_por uuid not null,
  check ((lat is null) = (lng is null)),
  unique (id, empresa_id),
  foreign key (guardia_id, empresa_id) references public.perfil (id, empresa_id),
  foreign key (objetivo_id, empresa_id) references public.objetivo (id, empresa_id),
  -- Sin ON DELETE: un tipo con novedades no se puede borrar fisicamente (R5.1).
  foreign key (tipo_novedad_id, empresa_id) references public.tipo_novedad (id, empresa_id),
  foreign key (punto_control_id, empresa_id) references public.punto_control (id, empresa_id),
  foreign key (ronda_ejecucion_id, empresa_id)
    references public.ronda_ejecucion (id, empresa_id),
  foreign key (corrige_a, empresa_id) references public.novedad (id, empresa_id)
);
create index novedad_objetivo_idx on public.novedad (objetivo_id, servidor_en desc);
create index novedad_guardia_idx on public.novedad (guardia_id, seq desc);
-- Cadena lineal: una novedad se corrige a lo sumo una vez (tambien a nivel de datos).
create unique index novedad_corrige_a_uk on public.novedad (corrige_a) where corrige_a is not null;

create trigger novedad_inmutable before update or delete on public.novedad
  for each row execute function public.bloquear_mutacion();

alter table public.novedad enable row level security;

-- Solo SELECT: toda escritura pasa por las RPC. Gestion ve toda la empresa; el guardia, el
-- libro de los objetivos que tiene asignados (turnos sucesivos leen lo que dejo el anterior).
create policy novedad_select on public.novedad for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and public.puede_ver_objetivo(objetivo_id)
  );

-- ---------------------------------------------------------------------------
-- registrar_novedad (guardia con turno abierto en el objetivo)
-- ---------------------------------------------------------------------------

create function public.registrar_novedad(
  p_id uuid,
  p_objetivo_id uuid,
  p_tipo_novedad_id uuid,
  p_texto text,
  p_adjuntos_declarados integer,
  p_dispositivo_en timestamptz,
  p_lat double precision default null,
  p_lng double precision default null,
  p_precision_m double precision default null,
  p_punto_control_id uuid default null,
  p_ronda_ejecucion_id uuid default null,
  p_corrige_a uuid default null
) returns public.novedad
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid();
  v_empresa uuid := public.auth_empresa_id();
  v_existente public.novedad;
  v_turno_obj uuid;
  v_tipo public.tipo_novedad;
  v_texto text := btrim(coalesce(p_texto, ''));
  v_declaradas integer := coalesce(p_adjuntos_declarados, 0);
  v_fila public.novedad;
begin
  if v_uid is null or public.auth_rol() is distinct from 'guardia' then
    raise exception 'solo un guardia puede registrar novedades' using errcode = '42501';
  end if;
  if p_dispositivo_en is null then
    raise exception 'datos_requeridos' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  -- Idempotencia: el reenvio responde con la fila existente, antes de revalidar el estado
  -- actual (el turno pudo cerrarse o el tipo desactivarse entre el alta y el reenvio).
  select * into v_existente from public.novedad where id = p_id;
  if found then
    if v_existente.guardia_id = v_uid then
      return v_existente;
    end if;
    raise exception 'novedad no accesible' using errcode = '42501';
  end if;

  -- Turno abierto en ESTE objetivo (la misma regla que el escaneo).
  select t.objetivo_id into v_turno_obj from public.turno_abierto t where t.guardia_id = v_uid;
  if v_turno_obj is null then
    raise exception 'sin_turno_abierto';
  elsif v_turno_obj <> p_objetivo_id then
    raise exception 'objetivo_distinto';
  end if;
  -- El definer no pasa por RLS: revalida que siga asignado (pudieron quitarle el objetivo).
  if not public.puede_ver_objetivo(p_objetivo_id) then
    raise exception 'objetivo no accesible' using errcode = '42501';
  end if;

  select * into v_tipo from public.tipo_novedad
   where id = p_tipo_novedad_id and empresa_id = v_empresa;
  if not found then
    raise exception 'tipo_invalido';
  end if;
  if not v_tipo.activo then
    raise exception 'tipo_inactivo';
  end if;

  if v_texto = '' then
    raise exception 'texto_requerido';
  end if;
  if length(v_texto) > 2000 then
    raise exception 'texto_demasiado_largo';
  end if;
  if v_declaradas < 0 or v_declaradas > 10 then
    raise exception 'adjuntos_invalidos';
  end if;
  if v_tipo.requiere_foto and v_declaradas < 1 then
    raise exception 'foto_requerida';
  end if;
  if (p_lat is null) <> (p_lng is null) then
    raise exception 'ubicacion_incompleta' using errcode = '22023';
  end if;

  if p_punto_control_id is not null and not exists (
    select 1 from public.punto_control p
     where p.id = p_punto_control_id and p.empresa_id = v_empresa and p.objetivo_id = p_objetivo_id
  ) then
    raise exception 'punto_invalido';
  end if;
  if p_ronda_ejecucion_id is not null and not exists (
    select 1 from public.ronda_ejecucion e
     where e.id = p_ronda_ejecucion_id and e.empresa_id = v_empresa and e.objetivo_id = p_objetivo_id
  ) then
    raise exception 'ronda_invalida';
  end if;

  if p_corrige_a is not null then
    if not exists (
      select 1 from public.novedad n
       where n.id = p_corrige_a and n.empresa_id = v_empresa and n.objetivo_id = p_objetivo_id
    ) then
      raise exception 'novedad no accesible' using errcode = '42501';
    end if;
    if exists (select 1 from public.novedad n where n.corrige_a = p_corrige_a) then
      raise exception 'ya_corregida';
    end if;
  end if;

  insert into public.novedad (
    id, empresa_id, objetivo_id, guardia_id, tipo_novedad_id, gravedad, texto,
    punto_control_id, ronda_ejecucion_id, corrige_a, adjuntos_declarados,
    dispositivo_en, lat, lng, precision_m, registrado_por
  ) values (
    p_id, v_empresa, p_objetivo_id, v_uid, v_tipo.id, v_tipo.gravedad, v_texto,
    p_punto_control_id, p_ronda_ejecucion_id, p_corrige_a, v_declaradas,
    p_dispositivo_en, p_lat, p_lng, p_precision_m, v_uid
  ) returning * into v_fila;
  return v_fila;
end;
$$;
revoke execute on function public.registrar_novedad(
  uuid, uuid, uuid, text, integer, timestamptz,
  double precision, double precision, double precision, uuid, uuid, uuid
) from public, anon;
grant execute on function public.registrar_novedad(
  uuid, uuid, uuid, text, integer, timestamptz,
  double precision, double precision, double precision, uuid, uuid, uuid
) to authenticated;

-- ---------------------------------------------------------------------------
-- corregir_novedad (supervisor/admin): NUEVA fila vinculada con corrige_a
-- ---------------------------------------------------------------------------

create function public.corregir_novedad(
  p_id uuid,
  p_corrige_a uuid,
  p_tipo_novedad_id uuid,
  p_texto text
) returns public.novedad
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_orig public.novedad;
  v_existente public.novedad;
  v_tipo public.tipo_novedad;
  v_texto text := btrim(coalesce(p_texto, ''));
  v_fila public.novedad;
begin
  if not public.es_gestion() then
    raise exception 'solo supervisor o admin puede corregir' using errcode = '42501';
  end if;
  select * into v_orig from public.novedad
   where id = p_corrige_a and empresa_id = public.auth_empresa_id();
  if not found then
    raise exception 'novedad no encontrada' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_orig.guardia_id::text, 0));

  select * into v_existente from public.novedad where id = p_id;
  if found then
    if v_existente.empresa_id = v_orig.empresa_id and v_existente.corrige_a = p_corrige_a then
      return v_existente;
    end if;
    raise exception 'novedad no accesible' using errcode = '42501';
  end if;

  if exists (select 1 from public.novedad n where n.corrige_a = p_corrige_a) then
    raise exception 'ya_corregida';
  end if;

  select * into v_tipo from public.tipo_novedad
   where id = p_tipo_novedad_id and empresa_id = v_orig.empresa_id;
  if not found then
    raise exception 'tipo_invalido';
  end if;
  -- Un tipo ya desactivado solo vale si es el de la original (corregir solo el texto).
  if not v_tipo.activo and v_tipo.id <> v_orig.tipo_novedad_id then
    raise exception 'tipo_inactivo';
  end if;
  if v_texto = '' then
    raise exception 'texto_requerido';
  end if;
  if length(v_texto) > 2000 then
    raise exception 'texto_demasiado_largo';
  end if;

  -- La correccion conserva autor, objetivo y referencias de la original; la carga el gestor.
  insert into public.novedad (
    id, empresa_id, objetivo_id, guardia_id, tipo_novedad_id, gravedad, texto,
    punto_control_id, ronda_ejecucion_id, corrige_a, adjuntos_declarados,
    dispositivo_en, registrado_por
  ) values (
    p_id, v_orig.empresa_id, v_orig.objetivo_id, v_orig.guardia_id, v_tipo.id, v_tipo.gravedad,
    v_texto, v_orig.punto_control_id, v_orig.ronda_ejecucion_id, p_corrige_a, 0,
    clock_timestamp(), auth.uid()
  ) returning * into v_fila;
  return v_fila;
end;
$$;
revoke execute on function public.corregir_novedad(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.corregir_novedad(uuid, uuid, uuid, text) to authenticated;
