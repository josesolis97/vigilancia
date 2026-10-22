-- Slice 5: plan de rondas, puntos ordenados y ejecuciones generadas.
-- El plan es configuracion (editable, baja logica, sin DELETE); la ejecucion es un hecho
-- que guarda un snapshot del plan, asi editar el plan no altera lo ya generado.

create type public.frecuencia_ronda as enum ('cada_n_horas', 'horarios_fijos');
create type public.estado_ronda as enum (
  'pendiente', 'en_curso', 'completa', 'incompleta', 'vencida'
);

-- Para que un plan solo pueda incluir puntos de su mismo objetivo y empresa.
alter table public.punto_control
  add constraint punto_control_id_objetivo_empresa_uk unique (id, objetivo_id, empresa_id);

create table public.plan_ronda (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa (id),
  objetivo_id uuid not null,
  nombre text not null check (length(btrim(nombre)) > 0),
  orden_obligatorio boolean not null default false,
  frecuencia public.frecuencia_ronda not null,
  cada_n_horas integer,
  hora_inicio time,
  hora_fin time, -- fin de la ventana activa diaria (solo cada_n_horas); null = 24 h
  horarios time[],
  ventana_min integer not null check (ventana_min > 0),
  tolerancia_min integer not null default 0 check (tolerancia_min >= 0),
  activo boolean not null default true,
  foreign key (objetivo_id, empresa_id) references public.objetivo (id, empresa_id),
  unique (id, objetivo_id, empresa_id),
  -- coalesce: un NULL en una rama haria pasar el CHECK (NULL no es falso).
  constraint plan_ronda_frecuencia_coherente check (
    coalesce(
      frecuencia = 'cada_n_horas'
      and cada_n_horas between 1 and 24
      and hora_inicio is not null
      and horarios is null
      and (hora_fin is null or hora_fin <> hora_inicio),
      false
    )
    or coalesce(
      frecuencia = 'horarios_fijos'
      and horarios is not null
      and cardinality(horarios) >= 1
      and cada_n_horas is null
      and hora_inicio is null
      and hora_fin is null,
      false
    )
  )
);
create index plan_ronda_objetivo_idx on public.plan_ronda (objetivo_id);

create table public.plan_ronda_punto (
  plan_ronda_id uuid not null,
  punto_control_id uuid not null,
  objetivo_id uuid not null,
  empresa_id uuid not null,
  orden integer not null check (orden >= 1),
  primary key (plan_ronda_id, punto_control_id),
  unique (plan_ronda_id, orden),
  foreign key (plan_ronda_id, objetivo_id, empresa_id)
    references public.plan_ronda (id, objetivo_id, empresa_id),
  foreign key (punto_control_id, objetivo_id, empresa_id)
    references public.punto_control (id, objetivo_id, empresa_id)
);

create table public.ronda_ejecucion (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa (id),
  plan_ronda_id uuid not null,
  objetivo_id uuid not null,
  programada_inicio timestamptz not null,
  ventana_fin timestamptz not null, -- inicio + ventana + tolerancia
  snapshot jsonb not null, -- plan vigente al generar (puntos ordenados, orden_obligatorio, ...)
  estado public.estado_ronda not null default 'pendiente',
  sincronizada_tarde boolean not null default false, -- decision R4.3: auditable
  creada_en timestamptz not null default now(),
  foreign key (plan_ronda_id, objetivo_id, empresa_id)
    references public.plan_ronda (id, objetivo_id, empresa_id),
  unique (plan_ronda_id, programada_inicio),
  check (ventana_fin > programada_inicio)
);
create index ronda_ejecucion_objetivo_idx
  on public.ronda_ejecucion (objetivo_id, programada_inicio);
create index ronda_ejecucion_estado_idx on public.ronda_ejecucion (estado, ventana_fin);

-- El plan no cambia de objetivo/empresa por UPDATE directo.
revoke update on public.plan_ronda from authenticated, anon;
grant update (
  nombre, orden_obligatorio, frecuencia, cada_n_horas, hora_inicio, hora_fin,
  horarios, ventana_min, tolerancia_min, activo
) on public.plan_ronda to authenticated;

alter table public.plan_ronda enable row level security;
alter table public.plan_ronda_punto enable row level security;
alter table public.ronda_ejecucion enable row level security;

-- plan_ronda: lee supervisor/admin de la empresa y guardias asignados; escribe supervisor/admin.
create policy plan_ronda_select on public.plan_ronda for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and (
      public.auth_rol() in ('supervisor', 'admin')
      or exists (
        select 1 from public.asignacion_objetivo a
         where a.objetivo_id = plan_ronda.objetivo_id and a.guardia_id = auth.uid()
      )
    )
  );
create policy plan_ronda_insert on public.plan_ronda for insert to authenticated
  with check (
    empresa_id = public.auth_empresa_id() and public.auth_rol() in ('supervisor', 'admin')
  );
create policy plan_ronda_update on public.plan_ronda for update to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_rol() in ('supervisor', 'admin'))
  with check (
    empresa_id = public.auth_empresa_id() and public.auth_rol() in ('supervisor', 'admin')
  );

-- plan_ronda_punto: visible si el plan es visible (la RLS de plan_ronda aplica en la subconsulta).
create policy plan_ronda_punto_select on public.plan_ronda_punto for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and exists (select 1 from public.plan_ronda p where p.id = plan_ronda_punto.plan_ronda_id)
  );
create policy plan_ronda_punto_insert on public.plan_ronda_punto for insert to authenticated
  with check (
    empresa_id = public.auth_empresa_id() and public.auth_rol() in ('supervisor', 'admin')
  );
create policy plan_ronda_punto_delete on public.plan_ronda_punto for delete to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_rol() in ('supervisor', 'admin'));

-- ronda_ejecucion: solo SELECT. Las escrituras las hacen funciones SECURITY DEFINER / service_role.
create policy ronda_ejecucion_select on public.ronda_ejecucion for select to authenticated
  using (
    empresa_id = public.auth_empresa_id()
    and (
      public.auth_rol() in ('supervisor', 'admin')
      or exists (
        select 1 from public.asignacion_objetivo a
         where a.objetivo_id = ronda_ejecucion.objetivo_id and a.guardia_id = auth.uid()
      )
    )
  );

-- Reemplaza la lista ordenada de puntos del plan (la posicion en el arreglo es el orden).
-- SECURITY INVOKER: la RLS de plan_ronda / plan_ronda_punto sigue vigente.
create function public.guardar_puntos_plan(p_plan_id uuid, p_puntos uuid[])
  returns void
  language plpgsql set search_path = ''
  as $$
declare
  v_plan public.plan_ronda;
  v_puntos uuid[] := coalesce(p_puntos, '{}');
begin
  if public.auth_rol() not in ('supervisor', 'admin') then
    raise exception 'solo supervisor o admin puede editar planes' using errcode = '42501';
  end if;
  select * into v_plan from public.plan_ronda where id = p_plan_id;
  if not found then
    raise exception 'plan no encontrado' using errcode = '42501';
  end if;
  if cardinality(v_puntos) <> (select count(distinct x) from unnest(v_puntos) x) then
    raise exception 'puntos_duplicados' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(v_puntos) x
      left join public.punto_control p
        on p.id = x and p.objetivo_id = v_plan.objetivo_id and p.activo
     where p.id is null
  ) then
    raise exception 'punto_invalido' using errcode = '22023';
  end if;

  delete from public.plan_ronda_punto where plan_ronda_id = p_plan_id;
  insert into public.plan_ronda_punto (plan_ronda_id, punto_control_id, objetivo_id, empresa_id, orden)
    select p_plan_id, t.x, v_plan.objetivo_id, v_plan.empresa_id, t.ord
      from unnest(v_puntos) with ordinality as t (x, ord);
end;
$$;
revoke execute on function public.guardar_puntos_plan(uuid, uuid[]) from public, anon;
grant execute on function public.guardar_puntos_plan(uuid, uuid[]) to authenticated;

-- Generacion idempotente: arma el snapshot desde el plan vigente y descarta repetidos.
-- Devuelve cuantas ejecuciones nuevas creo. Solo service_role (cron / alta de guardia).
create function public.insertar_ejecuciones(p_plan_id uuid, p_inicios timestamptz[])
  returns integer
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_plan public.plan_ronda;
  v_puntos jsonb;
  v_nuevas integer;
begin
  select p.* into v_plan
    from public.plan_ronda p
    join public.objetivo o on o.id = p.objetivo_id
   where p.id = p_plan_id and p.activo and o.activo;
  if not found then
    return 0;
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object('punto_control_id', r.punto_control_id, 'nombre', c.nombre, 'orden', r.orden)
           order by r.orden
         ), '[]'::jsonb)
    into v_puntos
    from public.plan_ronda_punto r
    join public.punto_control c on c.id = r.punto_control_id
   where r.plan_ronda_id = v_plan.id;
  if jsonb_array_length(v_puntos) = 0 then
    return 0;
  end if;

  insert into public.ronda_ejecucion (
    empresa_id, plan_ronda_id, objetivo_id, programada_inicio, ventana_fin, snapshot
  )
  select v_plan.empresa_id, v_plan.id, v_plan.objetivo_id, i,
         i + make_interval(mins => v_plan.ventana_min + v_plan.tolerancia_min),
         jsonb_build_object(
           'nombre', v_plan.nombre,
           'orden_obligatorio', v_plan.orden_obligatorio,
           'ventana_min', v_plan.ventana_min,
           'tolerancia_min', v_plan.tolerancia_min,
           'puntos', v_puntos
         )
    from unnest(p_inicios) i
  on conflict (plan_ronda_id, programada_inicio) do nothing;
  get diagnostics v_nuevas = row_count;
  return v_nuevas;
end;
$$;
revoke execute on function public.insertar_ejecuciones(uuid, timestamptz[])
  from public, anon, authenticated;
grant execute on function public.insertar_ejecuciones(uuid, timestamptz[]) to service_role;
