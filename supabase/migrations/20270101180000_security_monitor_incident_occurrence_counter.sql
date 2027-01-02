-- Increment incident recurrence atomically whenever an existing fingerprint is observed again.
BEGIN;

CREATE OR REPLACE FUNCTION public.bump_security_monitor_incident_occurrence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.last_seen_at IS DISTINCT FROM OLD.last_seen_at THEN
    NEW.occurrence_count := OLD.occurrence_count + 1;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bump_security_monitor_incident_occurrence() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS security_monitor_incident_occurrence_trigger
  ON public.security_monitor_incidents;
CREATE TRIGGER security_monitor_incident_occurrence_trigger
BEFORE UPDATE ON public.security_monitor_incidents
FOR EACH ROW
EXECUTE FUNCTION public.bump_security_monitor_incident_occurrence();

COMMIT;
