-- Keep recurrence counts accurate when an existing incident fingerprint is seen again.
-- The incident upsert path updates last_seen_at; this trigger increments the count
-- only when that timestamp advances, avoiding increments for ordinary triage edits.
BEGIN;

CREATE OR REPLACE FUNCTION public.security_monitor_track_incident_recurrence()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.last_seen_at > OLD.last_seen_at THEN
    NEW.occurrence_count := OLD.occurrence_count + 1;
  ELSE
    NEW.occurrence_count := OLD.occurrence_count;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS security_monitor_incident_recurrence
  ON public.security_monitor_incidents;

CREATE TRIGGER security_monitor_incident_recurrence
BEFORE UPDATE ON public.security_monitor_incidents
FOR EACH ROW
EXECUTE FUNCTION public.security_monitor_track_incident_recurrence();

REVOKE ALL ON FUNCTION public.security_monitor_track_incident_recurrence()
  FROM PUBLIC, anon, authenticated;

COMMIT;
