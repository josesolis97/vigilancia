-- Rendimiento de RLS (avisos auth_rls_initplan y multiple_permissive_policies del Advisor).
-- Las funciones que leen el JWT (auth.uid, auth_empresa_id, auth_rol, es_gestion) se envuelven
-- en (select ...) para que Postgres las evalúe una vez por consulta y no una por fila.
-- La lógica de cada política no cambia.

begin;

alter policy asignacion_delete_admin on public.asignacion_objetivo
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)));

alter policy asignacion_insert_admin on public.asignacion_objetivo
  with check (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)));

alter policy asignacion_select on public.asignacion_objetivo
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND ((( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario])) OR (guardia_id = ( SELECT auth.uid() AS uid)))));

alter policy empresa_select on public.empresa
  using ((id = ( SELECT auth_empresa_id() AS auth_empresa_id)));

alter policy empresa_update_admin on public.empresa
  using (((id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)))
  with check ((id = ( SELECT auth_empresa_id() AS auth_empresa_id)));

alter policy empresa_marca_insert_admin on public.empresa_marca
  with check (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)));

alter policy empresa_marca_select on public.empresa_marca
  using ((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)));

alter policy empresa_marca_update_admin on public.empresa_marca
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)))
  with check ((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)));

alter policy escaneo_select on public.escaneo
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT es_gestion() AS es_gestion) OR (guardia_id = ( SELECT auth.uid() AS uid)))));

alter policy fichaje_select on public.fichaje
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND ((( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario])) OR (guardia_id = ( SELECT auth.uid() AS uid)))));

alter policy novedad_select on public.novedad
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND puede_ver_objetivo(objetivo_id)));

alter policy novedad_adjunto_select on public.novedad_adjunto
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (EXISTS ( SELECT 1
   FROM novedad n
  WHERE ((n.id = novedad_adjunto.novedad_id) AND puede_ver_objetivo(n.objetivo_id))))));

alter policy objetivo_insert_admin on public.objetivo
  with check (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)));

alter policy objetivo_select on public.objetivo
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND ((( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario])) OR (EXISTS ( SELECT 1
   FROM asignacion_objetivo a
  WHERE ((a.objetivo_id = objetivo.id) AND (a.guardia_id = ( SELECT auth.uid() AS uid))))))));

alter policy objetivo_update_admin on public.objetivo
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)))
  with check ((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)));

alter policy perfil_insert_admin on public.perfil
  with check (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)));

alter policy perfil_select on public.perfil
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND ((id = ( SELECT auth.uid() AS uid)) OR (( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario])))));

alter policy plan_ronda_insert on public.plan_ronda
  with check (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario]))));

alter policy plan_ronda_select on public.plan_ronda
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND ((( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario])) OR (EXISTS ( SELECT 1
   FROM asignacion_objetivo a
  WHERE ((a.objetivo_id = plan_ronda.objetivo_id) AND (a.guardia_id = ( SELECT auth.uid() AS uid))))))));

alter policy plan_ronda_update on public.plan_ronda
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario]))))
  with check (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario]))));

alter policy plan_ronda_punto_delete on public.plan_ronda_punto
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario]))));

alter policy plan_ronda_punto_insert on public.plan_ronda_punto
  with check (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario]))));

alter policy plan_ronda_punto_select on public.plan_ronda_punto
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (EXISTS ( SELECT 1
   FROM plan_ronda p
  WHERE (p.id = plan_ronda_punto.plan_ronda_id)))));

alter policy punto_insert_admin on public.punto_control
  with check (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)));

alter policy punto_select on public.punto_control
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND ((( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario])) OR (EXISTS ( SELECT 1
   FROM asignacion_objetivo a
  WHERE ((a.objetivo_id = punto_control.objetivo_id) AND (a.guardia_id = ( SELECT auth.uid() AS uid))))))));

alter policy punto_update_admin on public.punto_control
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)))
  with check ((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)));

alter policy ronda_ejecucion_select on public.ronda_ejecucion
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND ((( SELECT auth_rol() AS auth_rol) = ANY (ARRAY['supervisor'::rol_usuario, 'admin'::rol_usuario])) OR (EXISTS ( SELECT 1
   FROM asignacion_objetivo a
  WHERE ((a.objetivo_id = ronda_ejecucion.objetivo_id) AND (a.guardia_id = ( SELECT auth.uid() AS uid))))))));

alter policy tipo_novedad_delete_admin on public.tipo_novedad
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)));

alter policy tipo_novedad_insert_admin on public.tipo_novedad
  with check (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)));

alter policy tipo_novedad_select on public.tipo_novedad
  using ((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)));

alter policy tipo_novedad_update_admin on public.tipo_novedad
  using (((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario)))
  with check ((empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id)));

-- perfil: dos políticas UPDATE permisivas (admin y propia) se unen en una equivalente.
-- Antes: USING = admin de la empresa OR (propia AND empresa); WITH CHECK = empresa OR (propia AND empresa) = empresa.
drop policy perfil_update_admin on public.perfil;
drop policy perfil_update_propio on public.perfil;
create policy perfil_update on public.perfil
  as permissive for update to authenticated
  using (empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id) AND (( SELECT auth_rol() AS auth_rol) = 'admin'::rol_usuario OR id = ( SELECT auth.uid() AS uid)))
  with check (empresa_id = ( SELECT auth_empresa_id() AS auth_empresa_id));

-- Borrar un tipo de novedad (tipo_novedad_delete_admin) verifica la FK compuesta contra novedad.
create index if not exists novedad_tipo_novedad_idx on public.novedad (tipo_novedad_id, empresa_id);

commit;
