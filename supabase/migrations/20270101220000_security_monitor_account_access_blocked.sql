-- Distinguish account-level Auth bans from confirmed individual session revocation.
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
    'SESSION_REFRESH_FAILED',
    'ACCOUNT_ACCESS_BLOCKED'
  ));

COMMIT;
