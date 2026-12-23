-- Run once as a database admin/owner BEFORE migrations.
-- The password is supplied as a psql variable and is never committed.
--
-- Usage:
--   psql "$ADMIN_DATABASE_URL" -v app_password='<strong-random-password>' -f db/bootstrap/roles.sql
--
-- The app role is deliberately NOT a table owner, NOT superuser, and has NO BYPASSRLS.
\set ON_ERROR_STOP on

select format(
  'create role bizpilot_app login password %L nosuperuser nobypassrls nocreatedb nocreaterole noinherit',
  :'app_password'
)
where not exists (select 1 from pg_roles where rolname = 'bizpilot_app')
\gexec

select format(
  'alter role bizpilot_app with login password %L nosuperuser nobypassrls nocreatedb nocreaterole noinherit',
  :'app_password'
)
\gexec

select format('grant connect on database %I to bizpilot_app', current_database())
\gexec
