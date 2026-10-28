-- Slice 8 (offline): reloj_sospechoso medido contra la hora de ENVIO del dispositivo.
--
-- Problema (R4.7): con la cola offline un escaneo se captura en un momento y se sincroniza
-- horas despues. Comparar servidor_en con dispositivo_en marcaba como sospechoso TODO escaneo
-- sincronizado tarde. El desfasaje de reloj es (hora de recepcion del servidor - hora del reloj
-- del dispositivo al enviar). Se agrega p_enviado_en OPCIONAL (default null): sin el, el calculo
-- es el anterior (clientes viejos). El resto del contrato no cambia.

drop function public.registrar_escaneo(
  uuid, text, uuid, double precision, double precision, double precision, timestamptz
);

create function public.registrar_escaneo(
  p_id uuid,
  p_qr_token text,
  p_ronda_ejecucion_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_precision_m double precision,
  p_dispositivo_en timestamptz,
  p_enviado_en timestamptz default null
) returns public.escaneo
  language plpgsql security definer set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid();
  v_empresa uuid := public.auth_empresa_id();
  v_existente public.escaneo;
  v_punto public.punto_control;
  v_turno_obj uuid;
  v_ej public.ronda_ejecucion;
  v_emp public.empresa;
  v_servidor timestamptz := clock_timestamp();
  v_motivos text[] := '{}';
  v_dist double precision;
  v_reloj boolean;
  v_contados uuid[];
  v_orden integer;
  v_siguiente integer;
  v_fila public.escaneo;
begin
  if v_uid is null or public.auth_rol() is distinct from 'guardia' then
    raise exception 'solo un guardia puede escanear' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_precision_m is null then
    raise exception 'ubicacion_requerida' using errcode = '22023';
  end if;
  if p_qr_token is null or p_dispositivo_en is null then
    raise exception 'datos_requeridos' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  select * into v_existente from public.escaneo where id = p_id;
  if found then
    if v_existente.guardia_id = v_uid then
      return v_existente;
    end if;
    raise exception 'escaneo no accesible' using errcode = '42501';
  end if;

  select * into v_emp from public.empresa where id = v_empresa;
  -- Desfasaje del reloj del dispositivo: contra la hora de envio si la informa; si no
  -- (clientes sin cola offline), contra la hora de captura.
  v_reloj := abs(extract(epoch from (v_servidor - coalesce(p_enviado_en, p_dispositivo_en))))
             > v_emp.umbral_reloj_min * 60;

  -- Punto por token (activo, objetivo activo) y visible para este guardia.
  select p.* into v_punto
    from public.punto_activo_por_token(p_qr_token) p
   where public.puede_ver_objetivo(p.objetivo_id);

  -- Ronda: la indicada por el cliente (si es visible) o la de la ventana que contiene el punto.
  if p_ronda_ejecucion_id is not null then
    select e.* into v_ej from public.ronda_ejecucion e
     where e.id = p_ronda_ejecucion_id and public.puede_ver_objetivo(e.objetivo_id);
  elsif v_punto.id is not null then
    select e.* into v_ej from public.ronda_ejecucion e
     where e.objetivo_id = v_punto.objetivo_id
       and p_dispositivo_en between e.programada_inicio and e.ventana_fin
       and exists (
         select 1 from jsonb_array_elements(e.snapshot -> 'puntos') x
          where (x ->> 'punto_control_id')::uuid = v_punto.id
       )
     order by exists (
                select 1 from public.escaneo s
                 where s.ronda_ejecucion_id = e.id and s.valido
                   and s.punto_control_id = v_punto.id
              ),
              e.programada_inicio
     limit 1;
  end if;

  if v_ej.id is not null then
    -- Serializa el conteo por ejecucion (dos guardias, mismo punto).
    perform pg_advisory_xact_lock(hashtextextended(v_ej.id::text, 1));
    select coalesce(array_agg(s.punto_control_id), '{}') into v_contados
      from public.escaneo s where s.ronda_ejecucion_id = v_ej.id and s.valido;
  else
    v_contados := '{}';
  end if;

  if v_punto.id is null then
    v_motivos := array['token_desconocido'];
  else
    select t.objetivo_id into v_turno_obj from public.turno_abierto t where t.guardia_id = v_uid;
    if v_turno_obj is null then
      v_motivos := array_append(v_motivos, 'sin_turno');
    elsif v_turno_obj <> v_punto.objetivo_id then
      v_motivos := array_append(v_motivos, 'objetivo_incorrecto');
    end if;

    v_dist := public.distancia_haversine_m(p_lat, p_lng, v_punto.lat, v_punto.lng);
    if v_dist > v_punto.radio_m then
      v_motivos := array_append(v_motivos, 'fuera_de_radio');
    end if;
    if p_precision_m > v_emp.precision_max_m then
      v_motivos := array_append(v_motivos, 'precision_baja');
    end if;

    if v_ej.id is null then
      v_motivos := array_append(v_motivos, 'fuera_de_ventana');
    elsif v_ej.objetivo_id <> v_punto.objetivo_id then
      if not 'objetivo_incorrecto' = any (v_motivos) then
        v_motivos := array_append(v_motivos, 'punto_ajeno');
      end if;
    else
      -- Valida contra el SNAPSHOT de la ejecucion, no contra el plan vivo.
      select (x ->> 'orden')::integer into v_orden
        from jsonb_array_elements(v_ej.snapshot -> 'puntos') x
       where (x ->> 'punto_control_id')::uuid = v_punto.id;
      if v_orden is null then
        v_motivos := array_append(v_motivos, 'punto_ajeno');
      end if;
      if p_dispositivo_en < v_ej.programada_inicio or p_dispositivo_en > v_ej.ventana_fin then
        v_motivos := array_append(v_motivos, 'fuera_de_ventana');
      end if;
      if v_orden is not null then
        if v_punto.id = any (v_contados) then
          v_motivos := array_append(v_motivos, 'duplicado_punto');
        elsif coalesce((v_ej.snapshot ->> 'orden_obligatorio')::boolean, false) then
          select min((x ->> 'orden')::integer) into v_siguiente
            from jsonb_array_elements(v_ej.snapshot -> 'puntos') x
           where not (x ->> 'punto_control_id')::uuid = any (v_contados);
          if v_orden <> v_siguiente then
            v_motivos := array_append(v_motivos, 'orden_incorrecto');
          end if;
        end if;
      end if;
    end if;
  end if;

  insert into public.escaneo (
    id, empresa_id, ronda_ejecucion_id, punto_control_id, qr_token_leido, guardia_id,
    dispositivo_en, servidor_en, lat, lng, precision_m, distancia_m, valido, motivos,
    reloj_sospechoso
  ) values (
    p_id, v_empresa, v_ej.id, v_punto.id, left(p_qr_token, 200), v_uid,
    p_dispositivo_en, v_servidor, p_lat, p_lng, p_precision_m, v_dist,
    cardinality(v_motivos) = 0, v_motivos, v_reloj
  ) returning * into v_fila;

  if v_fila.valido then
    perform public.recalcular_estado(v_ej.id);
  end if;
  return v_fila;
end;
$$;
revoke execute on function public.registrar_escaneo(
  uuid, text, uuid, double precision, double precision, double precision, timestamptz,
  timestamptz
) from public, anon;
grant execute on function public.registrar_escaneo(
  uuid, text, uuid, double precision, double precision, double precision, timestamptz,
  timestamptz
) to authenticated;
