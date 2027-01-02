-- Extend the security event ledger for session lifecycle visibility.
-- Session identifiers are stored only as keyed HMAC fingerprints, never as tokens.
BEGIN;

ALTER TABLE public.security_monitor_events
  DROP CONSTRAINT IF EXISTS security_monitor_events_event_type_check;

ALTER TABLE public.security_monitor_events
  ADD CONSTRAINT security_monitor_events_event_type_check CHECK (event_type IN (
    'SIGN_IN_SUCCEEDED',
    'SIGN_IN_FAILED',
    'SIGN_IN_DENIED',
    'SESSION_CREATED',
    'SESSION_LOGOUT',
    'SESSION_REVOKED',
    'SESSION_EXPIRED',
    'SESSION_REFRESH_FAILED'
  ));

ALTER TABLE public.security_monitor_events
  ADD COLUMN IF NOT EXISTS session_fingerprint text;

CREATE INDEX IF NOT EXISTS security_monitor_events_session_time_idx
  ON public.security_monitor_events (session_fingerprint, occurred_at DESC)
  WHERE session_fingerprint IS NOT NULL;

COMMENT ON COLUMN public.security_monitor_events.session_fingerprint IS
  'HMAC fingerprint of a session token for correlation only; never store raw tokens.';

COMMIT;
