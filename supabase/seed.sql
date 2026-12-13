-- Synthetic seed for the LOCAL Supabase stack only (`supabase db reset`).
--
-- * Never run this against an online project: it creates users with a known
--   password. For staging, create users through the app/admin API instead.
-- * Everything here is fake. Do not paste real customer data.
-- * Wrapped so a schema change can never make `db reset` fail: on error it
--   raises a WARNING ("seed skipped") and continues.

do $seed$
declare
  seed_roles text[] := array[
    'admin', 'semi_admin', 'seller', 'designer', 'quote',
    'digital_producer', 'dtf_producer', 'ploteo_producer', 'delivery'
  ];
  seed_role text;
  seed_email text;
  seed_user_id uuid;
begin
  foreach seed_role in array seed_roles loop
    seed_email := seed_role || '@neonprint.test';

    select id into seed_user_id from auth.users where email = seed_email;

    if seed_user_id is null then
      seed_user_id := gen_random_uuid();

      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      ) values (
        '00000000-0000-0000-0000-000000000000', seed_user_id, 'authenticated', 'authenticated',
        seed_email, extensions.crypt('local-dev-only', extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
        '', '', '', ''
      );

      insert into auth.identities (
        id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
      ) values (
        gen_random_uuid(), seed_user_id, seed_user_id::text,
        jsonb_build_object('sub', seed_user_id::text, 'email', seed_email),
        'email', now(), now(), now()
      );
    end if;

    insert into public.profiles (id, name, role, email, employment_status)
    values (seed_user_id, 'Demo ' || seed_role, seed_role, seed_email, true)
    on conflict (id) do update
      set name = excluded.name,
          role = excluded.role,
          email = excluded.email,
          employment_status = true;
  end loop;

  insert into public.clients (name, phone, phone_digits, email)
  select v.name, v.phone, regexp_replace(v.phone, '\D', '', 'g'), v.email
  from (values
    ('Cliente Demo Uno',  '555-0100', 'cliente1@example.test'),
    ('Cliente Demo Dos',  '555-0101', 'cliente2@example.test'),
    ('Cliente Demo Tres', '555-0102', null)
  ) as v(name, phone, email)
  where not exists (select 1 from public.clients c where c.name = v.name);
exception when others then
  raise warning 'seed skipped: %', sqlerrm;
end
$seed$;
