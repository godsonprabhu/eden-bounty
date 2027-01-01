-- Extend the security event ledger with explicit session lifecycle telemetry.
-- Session expiration is recorded only when observed by an application lifecycle
-- event; this migration does not fabricate expiry events from expected JWT times.
BEGIN;

ALTER TABLE public.security_monitor_events
  DROP CONSTRAINT IF EXISTS security_monitor_events_event_type_check;

ALTER TABLE public.security_monitor_events
  ADD CONSTRAINT security_monitor_events_event_type_check
  CHECK (event_type IN (
    'SIGN_IN_SUCCEEDED',
    'SIGN_IN_FAILED',
    'SIGN_IN_DENIED',
    'SESSION_STARTED',
    'SESSION_SIGNED_OUT'
  ));

ALTER TABLE public.security_monitor_events
  ADD COLUMN IF NOT EXISTS session_expires_at timestamptz;

CREATE INDEX IF NOT EXISTS security_monitor_events_session_expiry_idx
  ON public.security_monitor_events (session_expires_at)
  WHERE session_expires_at IS NOT NULL;

COMMENT ON COLUMN public.security_monitor_events.session_expires_at IS
  'Expiry timestamp returned by Supabase Auth when the session was created; not proof that the session later expired.';

COMMIT;
