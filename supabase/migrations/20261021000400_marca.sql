-- Slice 5d: marca configurable por empresa (nombre visible, logo, colores).
-- Sin fila = tema por defecto (fallback en la app). Solo el admin escribe.

create table public.empresa_marca (
  empresa_id uuid primary key references public.empresa (id) on delete cascade,
  nombre_visible text
    check (nombre_visible is null or length(btrim(nombre_visible)) between 1 and 80),
  -- Ruta dentro del bucket "marca": siempre bajo el prefijo de la propia empresa.
  logo_path text
    check (logo_path is null or logo_path ~ ('^' || empresa_id::text || '/[A-Za-z0-9._-]{1,120}$')),
  -- Solo #RRGGBB: se inyectan como CSS en runtime, no admiten texto libre.
  color_primario text
    check (color_primario is null or color_primario ~ '^#[0-9a-fA-F]{6}$'),
  color_acento text
    check (color_acento is null or color_acento ~ '^#[0-9a-fA-F]{6}$')
);

alter table public.empresa_marca enable row level security;

-- Todos los miembros de la empresa leen la marca (la usan panel y app del guardia).
create policy empresa_marca_select on public.empresa_marca for select to authenticated
  using (empresa_id = public.auth_empresa_id());
-- Solo admin escribe, solo la marca de su propia empresa. No hay politica DELETE:
-- "restablecer" = poner los campos en null.
create policy empresa_marca_insert_admin on public.empresa_marca for insert to authenticated
  with check (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin');
create policy empresa_marca_update_admin on public.empresa_marca for update to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin')
  with check (empresa_id = public.auth_empresa_id());

-- Bucket publico de logos. Lectura publica por URL: el logo no es sensible, se sirve
-- directo a <img> con cache de CDN y habilita login con marca mas adelante. El listado
-- y la escritura por API siguen protegidos por las politicas de abajo.
-- SVG excluido a proposito (puede contener scripts si se abre directo).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marca', 'marca', true, 524288, array['image/png', 'image/jpeg', 'image/webp']);

-- Objetos: carpeta de primer nivel = empresa_id. Escritura solo del admin de esa empresa.
create policy marca_select on storage.objects for select to authenticated
  using (
    bucket_id = 'marca'
    and (storage.foldername(name))[1] = public.auth_empresa_id()::text
  );
create policy marca_insert_admin on storage.objects for insert to authenticated
  with check (
    bucket_id = 'marca'
    and public.auth_rol() = 'admin'
    and (storage.foldername(name))[1] = public.auth_empresa_id()::text
  );
create policy marca_update_admin on storage.objects for update to authenticated
  using (
    bucket_id = 'marca'
    and public.auth_rol() = 'admin'
    and (storage.foldername(name))[1] = public.auth_empresa_id()::text
  )
  with check (
    bucket_id = 'marca'
    and (storage.foldername(name))[1] = public.auth_empresa_id()::text
  );
create policy marca_delete_admin on storage.objects for delete to authenticated
  using (
    bucket_id = 'marca'
    and public.auth_rol() = 'admin'
    and (storage.foldername(name))[1] = public.auth_empresa_id()::text
  );
