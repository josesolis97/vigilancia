-- Slice 13a: gestion de usuarios (admin). Desactivacion efectiva, cambio de clave forzado,
-- ultimo admin y listado.

-- 1) Marca de "debe cambiar la clave" (clave temporal entregada por el admin). Solo la
--    limpia el servidor (service_role) despues de verificar el cambio real de clave.
alter table public.perfil add column debe_cambiar_clave boolean not null default false;

-- 2) El token declara la marca (el proxy redirige a /cambiar-clave sin consultar la base).
create or replace function public.custom_access_token_hook(event jsonb) returns jsonb
  language plpgsql stable security definer set search_path = ''
  as $$
declare
  claims jsonb := event -> 'claims';
  p record;
begin
  select empresa_id, rol, debe_cambiar_clave into p
    from public.perfil
   where id = (event ->> 'user_id')::uuid and activo;
  if found then
    claims := jsonb_set(claims, '{empresa_id}', to_jsonb(p.empresa_id));
    claims := jsonb_set(claims, '{rol}', to_jsonb(p.rol));
    claims := jsonb_set(claims, '{debe_cambiar_clave}', to_jsonb(p.debe_cambiar_clave));
  end if;
  return jsonb_set(event, '{claims}', claims);
end;
$$;

-- 3) Helpers de claims: ahora leen el PERFIL vigente (no solo el JWT). Asi un usuario
--    desactivado, degradado o con clave por cambiar pierde acceso aunque conserve un token
--    emitido antes (el JWT dura hasta 1 h). SECURITY DEFINER para leer perfil sin pasar por
--    su propia politica RLS (que usa estos helpers).
create or replace function public.auth_empresa_id() returns uuid
  language sql stable security definer set search_path = ''
  as $$
  select p.empresa_id from public.perfil p where p.id = auth.uid() and p.activo
$$;

create or replace function public.auth_rol() returns public.rol_usuario
  language sql stable security definer set search_path = ''
  as $$
  select p.rol from public.perfil p
   where p.id = auth.uid() and p.activo and not p.debe_cambiar_clave
$$;

-- 4) proteger_perfil: ademas, nadie con sesion de usuario cambia debe_cambiar_clave.
create or replace function public.proteger_perfil() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.empresa_id is distinct from old.empresa_id then
    raise exception 'empresa_id de perfil es inmutable' using errcode = '42501';
  end if;
  if new.debe_cambiar_clave is distinct from old.debe_cambiar_clave then
    raise exception 'no autorizado a cambiar debe_cambiar_clave' using errcode = '42501';
  end if;
  if (new.rol is distinct from old.rol or new.activo is distinct from old.activo)
     and not (public.auth_rol() = 'admin' and old.id <> auth.uid()) then
    raise exception 'no autorizado a cambiar rol/activo' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- 5) La empresa conserva siempre al menos un admin activo (rige tambien para service_role).
create function public.proteger_ultimo_admin() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
begin
  if old.rol = 'admin' and old.activo
     and (tg_op = 'DELETE'
          or new.rol <> 'admin'
          or not new.activo
          or new.empresa_id <> old.empresa_id) then
    -- Serializa cambios concurrentes de admins de la misma empresa.
    perform pg_advisory_xact_lock(hashtextextended('ultimo_admin:' || old.empresa_id::text, 0));
    if not exists (
      select 1 from public.perfil o
       where o.empresa_id = old.empresa_id and o.rol = 'admin' and o.activo and o.id <> old.id
    ) then
      raise exception 'la empresa debe conservar al menos un administrador activo'
        using errcode = '23514', hint = 'ultimo_admin';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger perfil_ultimo_admin before update or delete on public.perfil
  for each row execute function public.proteger_ultimo_admin();

-- 6) Listado de usuarios de la empresa del admin (email vive en auth.users).
create function public.listar_usuarios() returns table (
  id uuid,
  email text,
  nombre text,
  rol public.rol_usuario,
  activo boolean,
  debe_cambiar_clave boolean,
  objetivos jsonb
)
  language plpgsql stable security definer set search_path = ''
  as $$
begin
  if public.auth_rol() is distinct from 'admin' then
    raise exception 'solo un administrador puede listar usuarios' using errcode = '42501';
  end if;
  return query
    select p.id,
           u.email::text,
           p.nombre,
           p.rol,
           p.activo,
           p.debe_cambiar_clave,
           coalesce((
             select jsonb_agg(jsonb_build_object('id', o.id, 'nombre', o.nombre) order by o.nombre, o.id)
               from public.asignacion_objetivo a
               join public.objetivo o on o.id = a.objetivo_id and o.empresa_id = a.empresa_id
              where a.guardia_id = p.id and a.empresa_id = p.empresa_id
           ), '[]'::jsonb)
      from public.perfil p
      join auth.users u on u.id = p.id
     where p.empresa_id = public.auth_empresa_id()
     order by p.nombre, u.email;
end;
$$;
revoke execute on function public.listar_usuarios() from public, anon;
grant execute on function public.listar_usuarios() to authenticated;
