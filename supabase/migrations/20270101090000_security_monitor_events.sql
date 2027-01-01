-- Security monitoring event ledger. Service-role only; no client access.
BEGIN;
CREATE TABLE IF NOT EXISTS public.security_monitor_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type text NOT NULL CHECK (event_type IN (
    'SIGN_IN_SUCCEEDED', 'SIGN_IN_FAILED', 'SIGN_IN_DENIED'
  )),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  actor_email text,
  role text,
  source_ip_hash text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT security_monitor_events_metadata_object CHECK (jsonb_typeof(metadata) = 'object')
);
CREATE INDEX IF NOT EXISTS security_monitor_events_occurred_at_idx
  ON public.security_monitor_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS security_monitor_events_type_time_idx
  ON public.security_monitor_events (event_type, occurred_at DESC);
ALTER TABLE public.security_monitor_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.security_monitor_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.security_monitor_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.security_monitor_events_id_seq TO service_role;
COMMIT;
