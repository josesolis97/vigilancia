-- Slice 3: objetivos, asignaciones, puntos de control y token QR.
-- Baja logica (activo=false): no hay politicas DELETE.

-- Claves unicas compuestas para FKs que garantizan coherencia de empresa_id.
alter table public.perfil add constraint perfil_id_empresa_uk unique (id, empresa_id);

-- Token QR: 128 bits aleatorios, base64url sin padding (22 chars).
create function public.generar_token_qr() returns text
  language sql volatile set search_path = ''
  as $$ select translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/=', '-_') $$;

create table public.objetivo (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa (id),
  nombre text not null check (length(btrim(nombre)) > 0),
  direccion text,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  radio_m integer not null default 100 check (radio_m > 0),
  activo boolean not null default true,
  unique (id, empresa_id)
);
create index objetivo_empresa_idx on public.objetivo (empresa_id);

create table public.asignacion_objetivo (
  guardia_id uuid not null,
  objetivo_id uuid not null,
  empresa_id uuid not null references public.empresa (id),
  primary key (guardia_id, objetivo_id),
  foreign key (guardia_id, empresa_id) references public.perfil (id, empresa_id),
  foreign key (objetivo_id, empresa_id) references public.objetivo (id, empresa_id)
);
create index asignacion_objetivo_objetivo_idx on public.asignacion_objetivo (objetivo_id);

create table public.punto_control (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa (id),
  objetivo_id uuid not null,
  nombre text not null check (length(btrim(nombre)) > 0),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  radio_m integer not null default 30 check (radio_m > 0),
  orden_sugerido integer,
  qr_token text not null unique default public.generar_token_qr(),
  activo boolean not null default true,
  foreign key (objetivo_id, empresa_id) references public.objetivo (id, empresa_id)
);
create index punto_control_objetivo_idx on public.punto_control (objetivo_id);

-- El token es inmutable por UPDATE directo: solo cambia via regenerar_token().
revoke update on public.punto_control from authenticated, anon;
grant update (nombre, lat, lng, radio_m, orden_sugerido, activo)
  on public.punto_control to authenticated;

alter table public.objetivo enable row level security;
alter table public.asignacion_objetivo enable row level security;
alter table public.punto_control enable row level security;

-- objetivo
create policy objetivo_select on public.objetivo for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and (
      public.auth_rol() in ('supervisor', 'admin')
      or exists (
        select 1 from public.asignacion_objetivo a
         where a.objetivo_id = objetivo.id and a.guardia_id = auth.uid()
      )
    )
  );
create policy objetivo_insert_admin on public.objetivo for insert to authenticated
  with check (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin');
create policy objetivo_update_admin on public.objetivo for update to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin')
  with check (empresa_id = public.auth_empresa_id());

-- asignacion_objetivo (admin crea/quita asignaciones; no son hechos historicos)
create policy asignacion_select on public.asignacion_objetivo for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and (public.auth_rol() in ('supervisor', 'admin') or guardia_id = auth.uid())
  );
create policy asignacion_insert_admin on public.asignacion_objetivo for insert to authenticated
  with check (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin');
create policy asignacion_delete_admin on public.asignacion_objetivo for delete to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin');

-- punto_control
create policy punto_select on public.punto_control for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and (
      public.auth_rol() in ('supervisor', 'admin')
      or exists (
        select 1 from public.asignacion_objetivo a
         where a.objetivo_id = punto_control.objetivo_id and a.guardia_id = auth.uid()
      )
    )
  );
create policy punto_insert_admin on public.punto_control for insert to authenticated
  with check (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin');
create policy punto_update_admin on public.punto_control for update to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin')
  with check (empresa_id = public.auth_empresa_id());

-- Regenera el token de un punto (solo admin de la misma empresa); invalida el anterior.
create function public.regenerar_token(p_punto_id uuid) returns text
  language plpgsql security definer set search_path = ''
  as $$
declare
  nuevo text;
begin
  if public.auth_rol() is distinct from 'admin' then
    raise exception 'solo admin puede regenerar tokens' using errcode = '42501';
  end if;
  nuevo := public.generar_token_qr();
  update public.punto_control
     set qr_token = nuevo
   where id = p_punto_id and empresa_id = public.auth_empresa_id();
  if not found then
    raise exception 'punto no encontrado' using errcode = '42501';
  end if;
  return nuevo;
end;
$$;
revoke execute on function public.regenerar_token(uuid) from public, anon;
grant execute on function public.regenerar_token(uuid) to authenticated;

-- Resuelve un token solo si punto y objetivo estan activos (invoker: respeta RLS).
create function public.punto_activo_por_token(p_token text) returns setof public.punto_control
  language sql stable set search_path = ''
  as $$
  select p.*
    from public.punto_control p
    join public.objetivo o on o.id = p.objetivo_id
   where p.qr_token = p_token and p.activo and o.activo
$$;
revoke execute on function public.punto_activo_por_token(text) from public, anon;
grant execute on function public.punto_activo_por_token(text) to authenticated;
