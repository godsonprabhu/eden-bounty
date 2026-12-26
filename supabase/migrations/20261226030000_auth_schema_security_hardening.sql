-- Align legacy index metadata with SQLAlchemy and harden public settings/trigger execution.
-- The public settings view uses invoker privileges and exposes only approved columns.

ALTER TABLE public.investor_alert_preferences
  DROP CONSTRAINT IF EXISTS investor_alert_preferences_investor_id_key;
DROP INDEX IF EXISTS public.ix_investor_alert_preferences_investor_id;
CREATE UNIQUE INDEX IF NOT EXISTS ix_investor_alert_preferences_investor_id
  ON public.investor_alert_preferences (investor_id);

DROP INDEX IF EXISTS public.ix_investor_comments_created_at;
ALTER TABLE public.services
  DROP CONSTRAINT IF EXISTS services_code_key;

CREATE OR REPLACE FUNCTION public.eb_clear_account_email_registry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  DELETE FROM public.account_email_registry
  WHERE account_table = TG_TABLE_NAME;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.eb_sync_account_email_registry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.account_email_registry
    WHERE account_table = TG_TABLE_NAME AND account_id = OLD.id;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF lower(btrim(NEW.email)) = lower(btrim(OLD.email)) AND NEW.id = OLD.id THEN
      RETURN NEW;
    END IF;
    DELETE FROM public.account_email_registry
    WHERE account_table = TG_TABLE_NAME AND account_id = OLD.id;
  END IF;
  INSERT INTO public.account_email_registry (email_normalized, account_table, account_id)
  VALUES (lower(btrim(NEW.email)), TG_TABLE_NAME, NEW.id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.test_fn_validate_legacy_provenance_v22()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.is_legacy_exception = TRUE THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.test_legacy_notification_provenance_v22
      WHERE notification_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'Security Policy Violation: is_legacy_exception cannot be TRUE without registered legacy provenance';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.eb_clear_account_email_registry() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.eb_sync_account_email_registry() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.test_fn_validate_legacy_provenance_v22() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE VIEW public.public_company_settings
WITH (security_invoker = true)
AS
SELECT legal_name, registration_number, description, about, mission, vision,
       core_values, office_address, corporate_email, telephone, website,
       incorporation_details, media
FROM public.company_settings;

REVOKE ALL ON public.public_company_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_company_settings TO anon, authenticated;
REVOKE ALL ON public.company_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  legal_name, registration_number, description, about, mission, vision,
  core_values, office_address, corporate_email, telephone, website,
  incorporation_details, media
) ON public.company_settings TO anon, authenticated;

DROP POLICY IF EXISTS company_settings_public_read ON public.company_settings;
CREATE POLICY company_settings_public_read ON public.company_settings
  FOR SELECT TO anon, authenticated USING (true);
