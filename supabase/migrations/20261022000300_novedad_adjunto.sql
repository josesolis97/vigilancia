-- Slice 7 (7b): fotos de las novedades. Bucket privado `novedades`, politicas por prefijo de
-- empresa, tabla novedad_adjunto inmutable y RPC registrar_adjunto (idempotente).
--
-- Ruta del objeto: {empresa_id}/{novedad_id}/{adjunto_id}.{jpg|png|webp}
-- Flujo (apto offline): registrar_novedad -> subir el objeto -> registrar_adjunto.

-- Cast tolerante: las politicas reciben texto de la ruta y no deben fallar con basura.
create function public.uuid_o_null(p text) returns uuid
  language plpgsql immutable set search_path = ''
  as $$
begin
  return p::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;
revoke execute on function public.uuid_o_null(text) from public, anon;
grant execute on function public.uuid_o_null(text) to authenticated;

create table public.novedad_adjunto (
  seq bigint generated always as identity,
  id uuid primary key, -- generado por el cliente (idempotencia)
  empresa_id uuid not null references public.empresa (id),
  novedad_id uuid not null,
  storage_path text not null unique,
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  bytes integer not null check (bytes between 1 and 10485760),
  servidor_en timestamptz not null default clock_timestamp(),
  -- La ruta SIEMPRE cuelga de la empresa y la novedad del propio registro.
  check (
    storage_path ~ (
      '^' || empresa_id::text || '/' || novedad_id::text || '/' || id::text || '\.(jpg|png|webp)$'
    )
  ),
  foreign key (novedad_id, empresa_id) references public.novedad (id, empresa_id)
);
create index novedad_adjunto_novedad_idx on public.novedad_adjunto (novedad_id);

create trigger novedad_adjunto_inmutable before update or delete on public.novedad_adjunto
  for each row execute function public.bloquear_mutacion();

alter table public.novedad_adjunto enable row level security;

-- Solo SELECT: el alta es por registrar_adjunto. Ve las fotos de las novedades que ve.
create policy novedad_adjunto_select on public.novedad_adjunto for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and exists (
      select 1 from public.novedad n
       where n.id = novedad_adjunto.novedad_id and public.puede_ver_objetivo(n.objetivo_id)
    )
  );

-- ---------------------------------------------------------------------------
-- Storage: bucket privado, solo imagenes, 10 MB por archivo.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'novedades', 'novedades', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp']
);

-- Puede subir el objeto `p_name` quien es el AUTOR de la novedad de la ruta, sigue asignado
-- al objetivo y todavia no agoto las fotos declaradas. Definer: cuenta objetos sin pasar por
-- las politicas de storage.objects (evita recursion).
create function public.puede_subir_adjunto(p_name text) returns boolean
  language plpgsql stable security definer set search_path = ''
  as $$
declare
  v_partes text[] := storage.foldername(p_name);
  v_nov public.novedad;
  v_subidos integer;
begin
  if public.auth_rol() is distinct from 'guardia' then
    return false;
  end if;
  if cardinality(v_partes) <> 2 or v_partes[1] is distinct from public.auth_empresa_id()::text then
    return false;
  end if;
  if storage.filename(p_name) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$' then
    return false;
  end if;
  select * into v_nov from public.novedad n
   where n.id = public.uuid_o_null(v_partes[2])
     and n.empresa_id = public.auth_empresa_id()
     and n.guardia_id = auth.uid();
  if not found or not public.puede_ver_objetivo(v_nov.objetivo_id) then
    return false;
  end if;
  select count(*) into v_subidos from storage.objects o
   where o.bucket_id = 'novedades' and o.name like v_partes[1] || '/' || v_partes[2] || '/%';
  return v_subidos < v_nov.adjuntos_declarados;
end;
$$;
revoke execute on function public.puede_subir_adjunto(text) from public, anon;
grant execute on function public.puede_subir_adjunto(text) to authenticated;

-- Lectura (URLs firmadas): misma visibilidad que la novedad. No hay politicas UPDATE ni
-- DELETE: las fotos son evidencia inmutable (tampoco sirve upsert para pisarlas).
create policy novedades_select on storage.objects for select to authenticated
  using (
    bucket_id = 'novedades'
    and (storage.foldername(name))[1] = public.auth_empresa_id()::text
    and exists (
      select 1 from public.novedad n
       where n.id = public.uuid_o_null((storage.foldername(name))[2])
         and n.empresa_id = public.auth_empresa_id()
         and public.puede_ver_objetivo(n.objetivo_id)
    )
  );
create policy novedades_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'novedades' and public.puede_subir_adjunto(name));

-- ---------------------------------------------------------------------------
-- registrar_adjunto: asocia el objeto ya subido a su novedad
-- ---------------------------------------------------------------------------

create function public.registrar_adjunto(
  p_id uuid,
  p_novedad_id uuid,
  p_storage_path text
) returns public.novedad_adjunto
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid();
  v_empresa uuid := public.auth_empresa_id();
  v_existente public.novedad_adjunto;
  v_nov public.novedad;
  v_obj storage.objects;
  v_mime text;
  v_ext text;
  v_fila public.novedad_adjunto;
begin
  if v_uid is null or public.auth_rol() is distinct from 'guardia' then
    raise exception 'solo un guardia puede adjuntar' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  select * into v_nov from public.novedad
   where id = p_novedad_id and empresa_id = v_empresa and guardia_id = v_uid;
  if not found or not public.puede_ver_objetivo(v_nov.objetivo_id) then
    raise exception 'novedad no accesible' using errcode = '42501';
  end if;

  select * into v_existente from public.novedad_adjunto where id = p_id;
  if found then
    if v_existente.novedad_id = p_novedad_id then
      return v_existente;
    end if;
    raise exception 'adjunto no accesible' using errcode = '42501';
  end if;

  if p_storage_path is distinct from
     v_empresa::text || '/' || p_novedad_id::text || '/' || p_id::text
       || '.' || coalesce(substring(p_storage_path from '\.([a-z]+)$'), '') then
    raise exception 'ruta_invalida' using errcode = '22023';
  end if;
  v_ext := substring(p_storage_path from '\.([a-z]+)$');

  if (select count(*) from public.novedad_adjunto a where a.novedad_id = p_novedad_id)
       >= v_nov.adjuntos_declarados then
    raise exception 'adjuntos_excedidos';
  end if;

  -- El objeto tiene que existir en el bucket: el tipo y el tamano salen de Storage
  -- (autoridad), no de lo que declare el cliente.
  select * into v_obj from storage.objects o
   where o.bucket_id = 'novedades' and o.name = p_storage_path;
  if not found then
    raise exception 'adjunto_no_subido';
  end if;
  v_mime := v_obj.metadata ->> 'mimetype';
  if v_mime is distinct from (case v_ext
       when 'jpg' then 'image/jpeg' when 'png' then 'image/png' when 'webp' then 'image/webp'
     end) then
    raise exception 'mime_invalido';
  end if;

  insert into public.novedad_adjunto (id, empresa_id, novedad_id, storage_path, mime, bytes)
  values (
    p_id, v_empresa, p_novedad_id, p_storage_path, v_mime, (v_obj.metadata ->> 'size')::integer
  ) returning * into v_fila;
  return v_fila;
end;
$$;
revoke execute on function public.registrar_adjunto(uuid, uuid, text) from public, anon;
grant execute on function public.registrar_adjunto(uuid, uuid, text) to authenticated;
