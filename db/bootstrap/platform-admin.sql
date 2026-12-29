-- Grant or revoke platform administrator access for an existing local user.
-- Run as the database owner/admin (NOT bizpilot_app). The application role has
-- no UPDATE privilege on public.users.is_platform_admin, so this is the safe
-- bootstrap path and it does not bypass or weaken tenant RLS.
--
-- Usage (grant):
--   psql "$ADMIN_DATABASE_URL" -v admin_email='owner@example.com' \
--     -f db/bootstrap/platform-admin.sql
--
-- Usage (revoke):
--   psql "$ADMIN_DATABASE_URL" -v admin_email='owner@example.com' \
--     -v admin_flag=false -f db/bootstrap/platform-admin.sql
--
-- The admin_email may also come from the PLATFORM_ADMIN_EMAIL env var:
--   PLATFORM_ADMIN_EMAIL='owner@example.com' psql "$ADMIN_DATABASE_URL" \
--     -f db/bootstrap/platform-admin.sql
\set ON_ERROR_STOP on

\if :{?admin_email}
\else
  \getenv admin_email PLATFORM_ADMIN_EMAIL
\endif

\if :{?admin_email}
\else
  \echo 'admin_email is required (pass -v admin_email=... or set PLATFORM_ADMIN_EMAIL).'
  \quit
\endif

\if :{?admin_flag}
\else
  \set admin_flag true
\endif

select format(
  'update public.users set is_platform_admin = %L::boolean, updated_at = now() where lower(email) = lower(%L)',
  :'admin_flag',
  :'admin_email'
) \gexec

select id, email, full_name, is_platform_admin
from public.users
where lower(email) = lower(:'admin_email');
