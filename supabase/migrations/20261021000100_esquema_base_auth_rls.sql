-- Slice 2: esquema base (empresa, perfil), roles, claims JWT y RLS.

create type public.rol_usuario as enum ('guardia', 'supervisor', 'admin');

create table public.empresa (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  precision_max_m integer not null default 50 check (precision_max_m > 0),
  umbral_reloj_min integer not null default 10 check (umbral_reloj_min > 0),
  tz text not null default 'America/Argentina/Buenos_Aires'
);

create table public.perfil (
  id uuid primary key references auth.users (id) on delete cascade,
  empresa_id uuid not null references public.empresa (id),
  rol public.rol_usuario not null,
  nombre text not null,
  activo boolean not null default true
);
create index perfil_empresa_idx on public.perfil (empresa_id);

-- Helpers de claims (el cliente no puede alterar el JWT firmado).
create function public.auth_empresa_id() returns uuid
  language sql stable
  as $$ select nullif(auth.jwt() ->> 'empresa_id', '')::uuid $$;

create function public.auth_rol() returns public.rol_usuario
  language sql stable
  as $$ select nullif(auth.jwt() ->> 'rol', '')::public.rol_usuario $$;

-- Custom Access Token Hook: inyecta empresa_id y rol (solo usuarios activos).
create function public.custom_access_token_hook(event jsonb) returns jsonb
  language plpgsql stable security definer set search_path = ''
  as $$
declare
  claims jsonb := event -> 'claims';
  p record;
begin
  select empresa_id, rol into p
    from public.perfil
   where id = (event ->> 'user_id')::uuid and activo;
  if found then
    claims := jsonb_set(claims, '{empresa_id}', to_jsonb(p.empresa_id));
    claims := jsonb_set(claims, '{rol}', to_jsonb(p.rol));
  end if;
  return jsonb_set(event, '{claims}', claims);
end;
$$;

revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

-- Proteccion de perfil: empresa_id inmutable; rol/activo solo los cambia un admin
-- sobre OTRO usuario. Sesiones sin JWT de usuario (service_role/postgres) quedan exentas.
create function public.proteger_perfil() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.empresa_id is distinct from old.empresa_id then
    raise exception 'empresa_id de perfil es inmutable' using errcode = '42501';
  end if;
  if (new.rol is distinct from old.rol or new.activo is distinct from old.activo)
     and not (public.auth_rol() = 'admin' and old.id <> auth.uid()) then
    raise exception 'no autorizado a cambiar rol/activo' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger perfil_proteger before update on public.perfil
  for each row execute function public.proteger_perfil();

alter table public.empresa enable row level security;
alter table public.perfil enable row level security;

-- empresa: cada usuario ve solo la suya; solo admin la edita.
create policy empresa_select on public.empresa for select to authenticated
  using (id = public.auth_empresa_id());
create policy empresa_update_admin on public.empresa for update to authenticated
  using (id = public.auth_empresa_id() and public.auth_rol() = 'admin')
  with check (id = public.auth_empresa_id());

-- perfil: guardia solo el propio; supervisor/admin toda la empresa.
create policy perfil_select on public.perfil for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and (id = auth.uid() or public.auth_rol() in ('supervisor', 'admin'))
  );
create policy perfil_insert_admin on public.perfil for insert to authenticated
  with check (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin');
create policy perfil_update_admin on public.perfil for update to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin')
  with check (empresa_id = public.auth_empresa_id());
-- Cada usuario puede editar su propio perfil (el trigger bloquea rol/empresa/activo).
create policy perfil_update_propio on public.perfil for update to authenticated
  using (id = auth.uid() and empresa_id = public.auth_empresa_id())
  with check (id = auth.uid() and empresa_id = public.auth_empresa_id());

-- PLANTILLA para tablas futuras (copiar y adaptar por tabla):
--   alter table public.<t> enable row level security;
--   create policy <t>_select on public.<t> for select to authenticated
--     using (empresa_id = public.auth_empresa_id()
--            and (public.auth_rol() in ('supervisor','admin') /* o guardia asignado */));
--   create policy <t>_insert_admin on public.<t> for insert to authenticated
--     with check (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin');
--   create policy <t>_update_admin on public.<t> for update to authenticated
--     using (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin')
--     with check (empresa_id = public.auth_empresa_id());
-- Hechos inmutables (fichaje/escaneo/novedad): sin politicas UPDATE/DELETE + trigger bloquear_mutacion().
