-- Extend the security event ledger to support session lifecycle telemetry.
-- Keep fingerprints keyed and opaque; never persist raw session tokens.
BEGIN;

ALTER TABLE public.security_monitor_events
  ADD COLUMN IF NOT EXISTS session_fingerprint text;

ALTER TABLE public.security_monitor_events
  DROP CONSTRAINT IF EXISTS security_monitor_events_event_type_check;

ALTER TABLE public.security_monitor_events
  ADD CONSTRAINT security_monitor_events_event_type_check
  CHECK (event_type IN (
    'SIGN_IN_SUCCEEDED',
    'SIGN_IN_FAILED',
    'SIGN_IN_DENIED',
    'SESSION_CREATED',
    'SESSION_LOGOUT',
    'SESSION_EXPIRED',
    'SESSION_REVOKED',
    'SESSION_REFRESH_FAILED'
  ));

CREATE INDEX IF NOT EXISTS security_monitor_events_session_fingerprint_idx
  ON public.security_monitor_events (session_fingerprint, occurred_at DESC)
  WHERE session_fingerprint IS NOT NULL;

COMMIT;
