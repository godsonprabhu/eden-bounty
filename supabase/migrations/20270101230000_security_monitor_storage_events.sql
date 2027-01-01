-- Extend the security ledger to record privileged private-storage operations.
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
    'ACCOUNT_ACCESS_BLOCKED',
    'STORAGE_OBJECT_DOWNLOADED',
    'STORAGE_OBJECT_UPLOADED',
    'STORAGE_OBJECT_DELETED'
  ));

COMMIT;
