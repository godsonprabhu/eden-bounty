-- Supporting index for repeated account-level authorization denial correlation.
BEGIN;

CREATE INDEX IF NOT EXISTS security_monitor_events_actor_type_time_idx
  ON public.security_monitor_events (actor_id, event_type, occurred_at DESC)
  WHERE actor_id IS NOT NULL;

COMMIT;
