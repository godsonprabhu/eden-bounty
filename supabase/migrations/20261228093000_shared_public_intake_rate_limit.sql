-- Shared, atomic rolling-window rate limiting for public contact and RFQ intake.
-- This table is intentionally service-role-only; no browser role can inspect or mutate it.

CREATE TABLE IF NOT EXISTS public.public_intake_rate_limits (
  scope text NOT NULL,
  client_key text NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT public_intake_rate_limits_pkey PRIMARY KEY (scope, client_key)
);

-- Upgrade an earlier staging version that used minute-aligned bucket keys.
ALTER TABLE public.public_intake_rate_limits
  DROP CONSTRAINT IF EXISTS public_intake_rate_limits_pkey;

DELETE FROM public.public_intake_rate_limits older
USING public.public_intake_rate_limits newer
WHERE older.scope = newer.scope
  AND older.client_key = newer.client_key
  AND (older.window_start < newer.window_start
       OR (older.window_start = newer.window_start AND older.updated_at < newer.updated_at));

ALTER TABLE public.public_intake_rate_limits
  ADD CONSTRAINT public_intake_rate_limits_pkey PRIMARY KEY (scope, client_key);

CREATE INDEX IF NOT EXISTS ix_public_intake_rate_limits_window_start
  ON public.public_intake_rate_limits (window_start);

ALTER TABLE public.public_intake_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_intake_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.public_intake_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_public_intake_rate_limit(
  p_scope text,
  p_client_key text,
  p_limit integer DEFAULT 10,
  p_window_seconds integer DEFAULT 60
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_count integer;
BEGIN
  IF auth.role() <> 'service_role'
     OR p_scope IS NULL OR length(p_scope) < 1 OR length(p_scope) > 40
     OR p_client_key IS NULL OR length(p_client_key) <> 64
     OR p_limit IS NULL OR p_limit < 1 OR p_limit > 100
     OR p_window_seconds IS NULL OR p_window_seconds < 1 OR p_window_seconds > 3600 THEN
    RAISE EXCEPTION 'Invalid public intake rate-limit request';
  END IF;

  INSERT INTO public.public_intake_rate_limits (scope, client_key, window_start, request_count, updated_at)
  VALUES (p_scope, p_client_key, v_now, 1, v_now)
  ON CONFLICT (scope, client_key)
  DO UPDATE SET
    request_count = CASE
      WHEN public.public_intake_rate_limits.window_start <= v_now - make_interval(secs => p_window_seconds)
        THEN 1
      ELSE public.public_intake_rate_limits.request_count + 1
    END,
    window_start = CASE
      WHEN public.public_intake_rate_limits.window_start <= v_now - make_interval(secs => p_window_seconds)
        THEN v_now
      ELSE public.public_intake_rate_limits.window_start
    END,
    updated_at = v_now
  RETURNING request_count INTO v_count;

  -- Bound storage without introducing a scheduled job.
  DELETE FROM public.public_intake_rate_limits
  WHERE window_start < v_now - interval '1 day';

  RETURN v_count <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_public_intake_rate_limit(text, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_public_intake_rate_limit(text, text, integer, integer)
  TO service_role;
