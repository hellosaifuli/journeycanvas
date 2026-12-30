-- The parts of Supabase that the migration leans on, for trying it on a plain and empty Postgres:
--   createdb jctest && psql jctest -f supabase/tests/stub.sql && psql jctest -1 -f supabase/migrations/20261230000000_hosted_links.sql
--   JC_TEST_DB=postgres://.../jctest npx vitest run tests/server.test.ts
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create schema storage;
create table auth.users (id uuid primary key);
create table storage.buckets (id text primary key, name text not null, public boolean, file_size_limit bigint, allowed_mime_types text[]);
-- Supabase starts out this open. The migration has to close it.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
