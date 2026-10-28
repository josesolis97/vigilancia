-- Datos de desarrollo/test (solo local). Password de todos: password123
insert into public.empresa (id, nombre) values
  ('11111111-1111-1111-1111-111111111111', 'Empresa X'),
  ('22222222-2222-2222-2222-222222222222', 'Empresa Y');

do $$
declare
  u record;
begin
  for u in
    select * from (values
      ('aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'guardia.x@test.local', 'guardia'::public.rol_usuario, '11111111-1111-1111-1111-111111111111'::uuid),
      ('aaaaaaaa-0000-0000-0000-000000000002', 'supervisor.x@test.local', 'supervisor', '11111111-1111-1111-1111-111111111111'),
      ('aaaaaaaa-0000-0000-0000-000000000003', 'admin.x@test.local', 'admin', '11111111-1111-1111-1111-111111111111'),
      ('aaaaaaaa-0000-0000-0000-000000000004', 'guardia.y@test.local', 'guardia', '22222222-2222-2222-2222-222222222222'),
      ('aaaaaaaa-0000-0000-0000-000000000005', 'supervisor.y@test.local', 'supervisor', '22222222-2222-2222-2222-222222222222'),
      ('aaaaaaaa-0000-0000-0000-000000000006', 'admin.y@test.local', 'admin', '22222222-2222-2222-2222-222222222222')
    ) as t(id, email, rol, empresa_id)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('password123', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), u.id, u.id::text, 'email',
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      now(), now(), now()
    );
    insert into public.perfil (id, empresa_id, rol, nombre)
    values (u.id, u.empresa_id, u.rol, initcap(u.rol::text) || ' ' || right(u.email, 12));
  end loop;
end $$;
