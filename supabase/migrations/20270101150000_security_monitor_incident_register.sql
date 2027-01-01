-- Persistent incident register for the Super Admin security monitor.
-- All access is server-mediated through the service role after Super Admin authorization.
BEGIN;

CREATE TABLE IF NOT EXISTS public.security_monitor_incidents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fingerprint text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 4 AND 200),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 8000),
  severity text NOT NULL CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO')),
  status text NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'INVESTIGATING', 'RESOLVED', 'FALSE_POSITIVE')),
  source text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 80),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  occurrence_count integer NOT NULL DEFAULT 1 CHECK (occurrence_count > 0),
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  acknowledged_at timestamptz,
  resolved_at timestamptz,
  resolution text CHECK (resolution IS NULL OR char_length(resolution) <= 8000),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT security_monitor_incidents_fingerprint_unique UNIQUE (fingerprint)
);

CREATE TABLE IF NOT EXISTS public.security_monitor_incident_notes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  incident_id bigint NOT NULL REFERENCES public.security_monitor_incidents(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 8000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS security_monitor_incidents_status_severity_idx
  ON public.security_monitor_incidents (status, severity, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS security_monitor_incidents_last_seen_idx
  ON public.security_monitor_incidents (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS security_monitor_incident_notes_incident_time_idx
  ON public.security_monitor_incident_notes (incident_id, created_at DESC);

ALTER TABLE public.security_monitor_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_monitor_incident_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.security_monitor_incidents, public.security_monitor_incident_notes
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.security_monitor_incidents TO service_role;
GRANT SELECT, INSERT ON TABLE public.security_monitor_incident_notes TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.security_monitor_incidents_id_seq TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.security_monitor_incident_notes_id_seq TO service_role;

COMMENT ON TABLE public.security_monitor_incidents IS
  'Server-managed incident register. Never expose directly to browser roles.';
COMMENT ON TABLE public.security_monitor_incident_notes IS
  'Append-only investigation notes for security monitor incidents.';

COMMIT;
