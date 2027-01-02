-- Track outbound security alert delivery without storing message bodies or secrets.
BEGIN;
ALTER TABLE public.security_monitor_incidents
  ADD COLUMN IF NOT EXISTS alert_delivery_status text NOT NULL DEFAULT 'NOT_REQUIRED'
    CHECK (alert_delivery_status IN ('NOT_REQUIRED','PENDING','SENT','FAILED')),
  ADD COLUMN IF NOT EXISTS alert_sent_at timestamptz;
UPDATE public.security_monitor_incidents
SET alert_delivery_status = 'PENDING'
WHERE severity IN ('CRITICAL','HIGH') AND status NOT IN ('RESOLVED','FALSE_POSITIVE')
  AND alert_delivery_status = 'NOT_REQUIRED';
COMMIT;
