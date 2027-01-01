-- Local-test shim: mock Supabase's auth helpers so migrations run on plain Postgres.
-- On a real Supabase project these already exist; migrations must not recreate them.
create schema if not exists auth;
-- Real Supabase's auth.users also carries these jsonb columns; 0004's
-- handle_new_user()/backfill read them.
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  raw_app_meta_data jsonb not null default '{}'::jsonb
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::json->>'sub', '')::uuid
$$;
create role authenticated nologin;
create role anon nologin;
create role service_role nologin bypassrls;
grant usage on schema auth to authenticated;
grant usage on schema public to authenticated;
grant usage on schema public to anon;
grant usage on schema public to service_role;
