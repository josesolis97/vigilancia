-- Slice 7 (7a): tipos de novedad configurables por el admin (R5.1, R5.2).
-- Baja logica (activo=false): el selector oculta los inactivos pero el historial los muestra.

create type public.gravedad_novedad as enum ('info', 'media', 'alta', 'critica');

create table public.tipo_novedad (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa (id),
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  gravedad public.gravedad_novedad not null,
  requiere_foto boolean not null default false,
  activo boolean not null default true,
  unique (id, empresa_id)
);
-- Unico por empresa sin distinguir mayusculas ni espacios en los bordes; los inactivos
-- siguen reservando el nombre (el historial los referencia).
create unique index tipo_novedad_nombre_uk
  on public.tipo_novedad (empresa_id, lower(btrim(nombre)));

alter table public.tipo_novedad enable row level security;

-- El guardia necesita el catalogo para el selector; el historial muestra tambien los inactivos.
create policy tipo_novedad_select on public.tipo_novedad for select to authenticated
  using (empresa_id = public.auth_empresa_id());
create policy tipo_novedad_insert_admin on public.tipo_novedad for insert to authenticated
  with check (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin');
create policy tipo_novedad_update_admin on public.tipo_novedad for update to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin')
  with check (empresa_id = public.auth_empresa_id());
-- DELETE fisico solo del admin y solo mientras ningun hecho lo referencie: la FK
-- novedad.tipo_novedad_id (ON DELETE RESTRICT, migracion de novedades) lo impide si hay novedades.
create policy tipo_novedad_delete_admin on public.tipo_novedad for delete to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin');
