-- The parts of Supabase that the migrations lean on. `npx vitest run tests/server.test.ts` uses it by itself, in a Postgres that runs inside Node (tests/real.mjs).
-- To try the migrations on a plain and empty Postgres, for example to see calls that come at the same moment:
--   createdb jctest && psql jctest -f supabase/tests/stub.sql && for f in supabase/migrations/*.sql; do psql jctest -1 -v ON_ERROR_STOP=1 -f $f; done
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
