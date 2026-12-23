-- 1. Ensure the private schema exists
CREATE SCHEMA IF NOT EXISTS private;

-- 2. Function to mark a user as verified
CREATE OR REPLACE FUNCTION private.local_mark_user_verified(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
BEGIN
  UPDATE private.users
  SET email_verified_at = now()
  WHERE id = p_user_id AND email_verified_at IS NULL;
END;
$$;

-- 3. Function to register a user directly
-- NOTE: Adjust the column names and table name (private.users) to match your exact migration 0001 schema if needed.
CREATE OR REPLACE FUNCTION private.local_register_user(
  p_email text,
  p_password_hash text,
  p_full_name text,
  p_business_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
DECLARE
  v_user_id uuid;
BEGIN
  INSERT INTO private.users (email, password_hash, full_name, email_verified_at)
  VALUES (p_email, p_password_hash, p_full_name, now())
  RETURNING id INTO v_user_id;

  RETURN v_user_id;
END;
$$;

-- 4. Grant execute permissions to the app role
GRANT USAGE ON SCHEMA private TO bizpilot_app;
GRANT EXECUTE ON FUNCTION private.local_mark_user_verified(uuid) TO bizpilot_app;
GRANT EXECUTE ON FUNCTION private.local_register_user(text, text, text, uuid) TO bizpilot_app;
