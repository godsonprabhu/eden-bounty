-- Remove an unnecessary sequence privilege from ordinary authenticated users.
-- The monitoring table is written only by the server-side service-role client.
BEGIN;
REVOKE ALL PRIVILEGES ON SEQUENCE public.security_monitor_events_id_seq FROM authenticated;
COMMIT;
