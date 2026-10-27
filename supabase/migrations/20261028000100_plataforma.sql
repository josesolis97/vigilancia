-- Plataforma: alta y suspension de empresas cliente (multi-empresa, opcion "SaaS").
--
-- El esquema ya era multi-empresa (empresa_id + RLS en todo). Esto agrega:
-- 1. operador_plataforma: el dueno de la plataforma, por ENCIMA de los admins de cada
--    empresa. No se carga en migraciones (depende del entorno): ver docs/deploy.md.
-- 2. empresa.activa: una empresa suspendida pierde el acceso entero. Los helpers de claims
--    devuelven null (RLS no deja ver nada) y el hook no emite empresa/rol (login rechazado).
--    Los datos se conservan; reactivar devuelve el acceso.
-- 3. RPC para el panel de plataforma: listar_empresas y cambiar_estado_empresa.
-- El alta (empresa + primer admin) la hace el servidor con service_role, porque crea el
-- usuario en GoTrue (features/plataforma/application/servicio-plataforma.ts).

create table public.operador_plataforma (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  creado_en timestamptz not null default now()
);
-- Sin politicas: nadie la lee ni la escribe con sesion de usuario (solo funciones definer
-- y service_role).
alter table public.operador_plataforma enable row level security;
revoke all on public.operador_plataforma from anon, authenticated;

create function public.es_operador_plataforma() returns boolean
  language sql stable security definer set search_path = ''
  as $$
  select exists (select 1 from public.operador_plataforma o where o.usuario_id = auth.uid())
$$;
revoke execute on function public.es_operador_plataforma() from public, anon;
grant execute on function public.es_operador_plataforma() to authenticated;

alter table public.empresa
  add column activa boolean not null default true,
  add column creada_en timestamptz not null default now();

-- Solo el operador cambia `activa` (un admin no puede suspender ni reactivar su empresa).
-- Sesiones sin JWT de usuario (service_role/postgres) quedan exentas.
create function public.proteger_empresa() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if (new.activa is distinct from old.activa or new.creada_en is distinct from old.creada_en)
     and not public.es_operador_plataforma() then
    raise exception 'no autorizado a cambiar el estado de la empresa' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger empresa_proteger before update on public.empresa
  for each row execute function public.proteger_empresa();

-- Hook: con la empresa suspendida no se emiten empresa_id/rol (el login lo rechaza).
-- `plataforma` lo usa la UI/proxy para mostrar el panel; la autorizacion real relee la tabla.
create or replace function public.custom_access_token_hook(event jsonb) returns jsonb
  language plpgsql stable security definer set search_path = ''
  as $$
declare
  claims jsonb := event -> 'claims';
  v_uid uuid := (event ->> 'user_id')::uuid;
  p record;
begin
  select pf.empresa_id, pf.rol, pf.debe_cambiar_clave into p
    from public.perfil pf
    join public.empresa e on e.id = pf.empresa_id and e.activa
   where pf.id = v_uid and pf.activo;
  if found then
    claims := jsonb_set(claims, '{empresa_id}', to_jsonb(p.empresa_id));
    claims := jsonb_set(claims, '{rol}', to_jsonb(p.rol));
    claims := jsonb_set(claims, '{debe_cambiar_clave}', to_jsonb(p.debe_cambiar_clave));
  end if;
  if exists (select 1 from public.operador_plataforma o where o.usuario_id = v_uid) then
    claims := jsonb_set(claims, '{plataforma}', 'true'::jsonb);
  end if;
  return jsonb_set(event, '{claims}', claims);
end;
$$;

-- Helpers: ademas del perfil vigente, la empresa debe estar activa. Asi la suspension corta
-- el acceso al instante, aunque el usuario conserve un token emitido antes.
create or replace function public.auth_empresa_id() returns uuid
  language sql stable security definer set search_path = ''
  as $$
  select p.empresa_id from public.perfil p
    join public.empresa e on e.id = p.empresa_id and e.activa
   where p.id = auth.uid() and p.activo
$$;

create or replace function public.auth_rol() returns public.rol_usuario
  language sql stable security definer set search_path = ''
  as $$
  select p.rol from public.perfil p
    join public.empresa e on e.id = p.empresa_id and e.activa
   where p.id = auth.uid() and p.activo and not p.debe_cambiar_clave
$$;

create function public.listar_empresas() returns table (
  id uuid,
  nombre text,
  activa boolean,
  creada_en timestamptz,
  admins bigint,
  supervisores bigint,
  guardias bigint,
  objetivos bigint
)
  language plpgsql stable security definer set search_path = ''
  as $$
begin
  if not public.es_operador_plataforma() then
    raise exception 'solo el operador de la plataforma' using errcode = '42501';
  end if;
  return query
    select e.id, e.nombre, e.activa, e.creada_en,
           count(*) filter (where p.rol = 'admin' and p.activo),
           count(*) filter (where p.rol = 'supervisor' and p.activo),
           count(*) filter (where p.rol = 'guardia' and p.activo),
           (select count(*) from public.objetivo o where o.empresa_id = e.id and o.activo)
      from public.empresa e
      left join public.perfil p on p.empresa_id = e.id
     group by e.id
     order by e.nombre, e.id;
end;
$$;
revoke execute on function public.listar_empresas() from public, anon;
grant execute on function public.listar_empresas() to authenticated;

-- El operador no puede suspender la empresa donde el mismo tiene perfil (se quedaria afuera).
create function public.cambiar_estado_empresa(p_empresa_id uuid, p_activa boolean)
  returns void
  language plpgsql security definer set search_path = ''
  as $$
begin
  if not public.es_operador_plataforma() then
    raise exception 'solo el operador de la plataforma' using errcode = '42501';
  end if;
  if not p_activa and exists (
    select 1 from public.perfil p where p.id = auth.uid() and p.empresa_id = p_empresa_id
  ) then
    raise exception 'no podes suspender tu propia empresa'
      using errcode = '23514', hint = 'empresa_propia';
  end if;
  update public.empresa set activa = coalesce(p_activa, activa) where id = p_empresa_id;
  if not found then
    raise exception 'empresa inexistente' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.cambiar_estado_empresa(uuid, boolean) from public, anon;
grant execute on function public.cambiar_estado_empresa(uuid, boolean) to authenticated;
