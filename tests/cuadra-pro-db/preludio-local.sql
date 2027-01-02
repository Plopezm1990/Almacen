-- Preludio mínimo tipo Supabase para una base desechable (solo pruebas locales).
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub','')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as
$$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
create or replace function auth.role() returns text language sql stable as
$$ select coalesce(auth.jwt()->>'role','anon') $$;
grant execute on all functions in schema auth to anon, authenticated, service_role;
-- Supabase revoca EXECUTE de PUBLIC por defecto en public para funciones nuevas.
alter default privileges in schema public revoke execute on functions from public;
