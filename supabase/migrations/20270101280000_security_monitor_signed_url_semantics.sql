-- A signed URL being issued is not proof that the recipient fetched the file.
-- Preserve the old event type for historical rows and record future operations accurately.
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
    'STORAGE_OBJECT_SIGNED_URL_ISSUED',
    'STORAGE_OBJECT_UPLOADED',
    'STORAGE_OBJECT_DELETED',
    'INVESTOR_DOCUMENT_LIST_ACCESSED',
    'INVESTOR_DOCUMENT_LIST_FAILED',
    'INVESTOR_FINANCIAL_DATA_ACCESSED',
    'INVESTOR_FINANCIAL_DATA_FAILED',
    'INVESTOR_CONTENT_ACCESSED',
    'INVESTOR_CONTENT_ACCESS_FAILED'
  ));

COMMIT;
