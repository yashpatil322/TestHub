-- Local-test shim: mock Supabase's auth helpers so migrations run on plain Postgres.
-- On a real Supabase project these already exist; migrations must not recreate them.
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key default gen_random_uuid());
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
