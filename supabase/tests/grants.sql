-- Local-test grants applied AFTER migrations (mirrors Supabase's default grants to service_role).
-- service_role bypasses RLS; it still needs table privileges, exactly like on Supabase.
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
create role test_user login;
grant authenticated to test_user;
grant anon to test_user;
grant service_role to test_user;
