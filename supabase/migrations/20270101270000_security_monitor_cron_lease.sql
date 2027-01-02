-- Prevent overlapping scheduled security-monitor runs across serverless instances.
BEGIN;

CREATE TABLE IF NOT EXISTS public.security_monitor_runtime (
  lock_name text PRIMARY KEY,
  lease_token uuid,
  lease_expires_at timestamptz,
  last_started_at timestamptz,
  last_completed_at timestamptz,
  last_status text CHECK (last_status IS NULL OR last_status IN ('RUNNING','SUCCEEDED','DEGRADED','FAILED'))
);

INSERT INTO public.security_monitor_runtime (lock_name)
VALUES ('scheduled-detection')
ON CONFLICT (lock_name) DO NOTHING;

ALTER TABLE public.security_monitor_runtime ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.security_monitor_runtime FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.security_monitor_runtime TO service_role;

CREATE OR REPLACE FUNCTION public.claim_security_monitor_lease(p_token uuid, p_lease_seconds integer DEFAULT 240)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE claimed boolean;
BEGIN
  IF p_token IS NULL OR p_lease_seconds < 30 OR p_lease_seconds > 600 THEN
    RAISE EXCEPTION 'Invalid monitor lease parameters';
  END IF;
  UPDATE public.security_monitor_runtime
     SET lease_token = p_token,
         lease_expires_at = pg_catalog.now() + pg_catalog.make_interval(secs => p_lease_seconds),
         last_started_at = pg_catalog.now(),
         last_status = 'RUNNING'
   WHERE lock_name = 'scheduled-detection'
     AND (lease_expires_at IS NULL OR lease_expires_at < pg_catalog.now())
  RETURNING true INTO claimed;
  RETURN coalesce(claimed, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_security_monitor_lease(p_token uuid, p_status text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE released boolean;
BEGIN
  IF p_token IS NULL OR p_status NOT IN ('SUCCEEDED','DEGRADED','FAILED') THEN
    RAISE EXCEPTION 'Invalid monitor lease release parameters';
  END IF;
  UPDATE public.security_monitor_runtime
     SET lease_token = NULL,
         lease_expires_at = NULL,
         last_completed_at = pg_catalog.now(),
         last_status = p_status
   WHERE lock_name = 'scheduled-detection'
     AND lease_token = p_token
  RETURNING true INTO released;
  RETURN coalesce(released, false);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_security_monitor_lease(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_security_monitor_lease(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_security_monitor_lease(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_security_monitor_lease(uuid, text) TO service_role;

COMMIT;
