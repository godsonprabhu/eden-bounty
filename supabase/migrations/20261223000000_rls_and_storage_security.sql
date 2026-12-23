-- Phase 1B: RLS & Storage Security Migration (Corrected)
-- 1. SECURITY DEFINER helpers owned by postgres, fixed search_path, schema-qualified

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users au
    WHERE au.id = auth.uid()
      AND au.is_active = true
      AND au.deleted_at IS NULL
      AND (auth.jwt() -> 'app_metadata' ->> 'role') IN ('ADMIN', 'SUPER_ADMIN')
  );
$$;

ALTER FUNCTION public.is_admin() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_active_portal_user(expected_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.portal_users pu
    WHERE pu.id = auth.uid()
      AND pu.is_active = true
      AND pu.archived_at IS NULL
      AND pu.role = expected_role
      AND (auth.jwt() -> 'app_metadata' ->> 'role') = expected_role
  );
$$;

ALTER FUNCTION public.is_active_portal_user(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.is_active_portal_user(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_portal_user(text) TO authenticated, service_role;

-- Conditional hardening for legacy public.is_active_investor() if present
DO $$
BEGIN
  IF to_regprocedure('public.is_active_investor()') IS NOT NULL THEN
    EXECUTE 'ALTER FUNCTION public.is_active_investor() OWNER TO postgres';
    EXECUTE 'ALTER FUNCTION public.is_active_investor() SET search_path = pg_catalog, public, auth';
    EXECUTE 'REVOKE ALL ON FUNCTION public.is_active_investor() FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.is_active_investor() TO authenticated, service_role';
  END IF;
END $$;

-- 2. Enable RLS on all 33 public tables
ALTER TABLE public.divisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.directors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_password_reset_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oauth_state_nonces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_email_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiry_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiry_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiry_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_kit_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_dividends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_alert_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_expectations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_updates ENABLE ROW LEVEL SECURITY;

-- 3. Column-level & table-level privileges
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT DISTINCT table_name, column_name, grantee, privilege_type
    FROM information_schema.column_privileges
    WHERE table_schema = 'public'
      AND table_name IN ('portal_users', 'company_settings')
      AND grantee IN ('PUBLIC', 'anon', 'authenticated')
      AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
  LOOP
    EXECUTE format(
      'REVOKE %s (%I) ON public.%I FROM %s',
      r.privilege_type,
      r.column_name,
      r.table_name,
      CASE WHEN r.grantee = 'PUBLIC' THEN 'PUBLIC' ELSE quote_ident(r.grantee) END
    );
  END LOOP;
END $$;

REVOKE UPDATE ON public.portal_users FROM PUBLIC, anon, authenticated;
GRANT UPDATE (full_name, company_name, contact_number) ON public.portal_users TO authenticated;

-- Revoke PUBLIC, anon, authenticated access on all 18 service_role-only tables
REVOKE ALL ON TABLE
  public.admin_roles,
  public.admin_user_roles,
  public.admin_sessions,
  public.audit_logs,
  public.notification_logs,
  public.portal_sessions,
  public.portal_auth_tokens,
  public.portal_password_reset_otps,
  public.oauth_state_nonces,
  public.account_email_registry,
  public.enquiry_notes,
  public.enquiry_assignments,
  public.enquiry_status_history,
  public.order_status_history,
  public.shipments,
  public.shipment_events,
  public.investor_documents
FROM PUBLIC, anon, authenticated;

-- 4. Policies (idempotent DROP IF EXISTS + CREATE)
DROP POLICY IF EXISTS divisions_public_read ON public.divisions;
DROP POLICY IF EXISTS divisions_anon_select ON public.divisions;
CREATE POLICY divisions_anon_select ON public.divisions FOR SELECT TO anon USING (is_active = true);
DROP POLICY IF EXISTS divisions_select ON public.divisions;
CREATE POLICY divisions_select ON public.divisions FOR SELECT TO authenticated USING (is_active = true OR public.is_admin());
DROP POLICY IF EXISTS divisions_admin_all ON public.divisions;
CREATE POLICY divisions_admin_all ON public.divisions FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

REVOKE SELECT ON public.company_settings FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS company_settings_select ON public.company_settings;
DROP POLICY IF EXISTS company_settings_admin_all ON public.company_settings;
CREATE POLICY company_settings_admin_all ON public.company_settings FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS services_public_read ON public.services;
DROP POLICY IF EXISTS services_anon_select ON public.services;
CREATE POLICY services_anon_select ON public.services FOR SELECT TO anon USING (is_active = true);
DROP POLICY IF EXISTS services_select ON public.services;
CREATE POLICY services_select ON public.services FOR SELECT TO authenticated USING (is_active = true OR public.is_admin());
DROP POLICY IF EXISTS services_admin_all ON public.services;
CREATE POLICY services_admin_all ON public.services FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS directors_public_read ON public.directors;
DROP POLICY IF EXISTS directors_anon_select ON public.directors;
CREATE POLICY directors_anon_select ON public.directors FOR SELECT TO anon USING (is_active = true);
DROP POLICY IF EXISTS directors_select ON public.directors;
CREATE POLICY directors_select ON public.directors FOR SELECT TO authenticated USING (is_active = true OR public.is_admin());
DROP POLICY IF EXISTS directors_admin_all ON public.directors;
CREATE POLICY directors_admin_all ON public.directors FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS investor_content_read ON public.investor_content;
DROP POLICY IF EXISTS investor_content_anon_select ON public.investor_content;
CREATE POLICY investor_content_anon_select ON public.investor_content FOR SELECT TO anon USING (is_published AND NOT is_private);
DROP POLICY IF EXISTS investor_content_select ON public.investor_content;
CREATE POLICY investor_content_select ON public.investor_content FOR SELECT TO authenticated
  USING ((is_published AND NOT is_private) OR (is_published AND public.is_active_portal_user('INVESTOR')) OR public.is_admin());
DROP POLICY IF EXISTS investor_content_admin_all ON public.investor_content;
CREATE POLICY investor_content_admin_all ON public.investor_content FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS portal_users_admin_all ON public.portal_users;
DROP POLICY IF EXISTS portal_users_self_read ON public.portal_users;
DROP POLICY IF EXISTS portal_users_select ON public.portal_users;
CREATE POLICY portal_users_select ON public.portal_users FOR SELECT TO authenticated
  USING ((auth.uid() = id AND is_active = true AND archived_at IS NULL) OR public.is_admin());
DROP POLICY IF EXISTS portal_users_self_update ON public.portal_users;
DROP POLICY IF EXISTS portal_users_update ON public.portal_users;
CREATE POLICY portal_users_update ON public.portal_users FOR UPDATE TO authenticated
  USING ((auth.uid() = id AND is_active = true AND archived_at IS NULL) OR public.is_admin())
  WITH CHECK ((auth.uid() = id AND is_active = true AND archived_at IS NULL) OR public.is_admin());
DROP POLICY IF EXISTS portal_users_admin_insert ON public.portal_users;
CREATE POLICY portal_users_admin_insert ON public.portal_users FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS portal_users_admin_delete ON public.portal_users;
CREATE POLICY portal_users_admin_delete ON public.portal_users FOR DELETE TO authenticated USING (public.is_admin());

-- Drop legacy admin/audit/notification/shipment/document policies so these tables are strictly service_role-only
DROP POLICY IF EXISTS admin_roles_admin_all ON public.admin_roles;
DROP POLICY IF EXISTS admin_users_admin_all ON public.admin_users;
DROP POLICY IF EXISTS admin_users_self_read ON public.admin_users;
CREATE POLICY admin_users_self_read ON public.admin_users FOR SELECT TO authenticated USING (id = auth.uid() AND public.is_admin());
DROP POLICY IF EXISTS admin_user_roles_admin_all ON public.admin_user_roles;
DROP POLICY IF EXISTS audit_logs_admin_read ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_admin_insert ON public.audit_logs;
DROP POLICY IF EXISTS notification_logs_admin_read ON public.notification_logs;
DROP POLICY IF EXISTS investor_documents_admin_all ON public.investor_documents;
DROP POLICY IF EXISTS investor_documents_read ON public.investor_documents;
DROP POLICY IF EXISTS enquiry_assignments_admin_all ON public.enquiry_assignments;
DROP POLICY IF EXISTS enquiry_notes_admin_all ON public.enquiry_notes;
DROP POLICY IF EXISTS enquiry_status_history_admin_all ON public.enquiry_status_history;
DROP POLICY IF EXISTS order_history_admin_all ON public.order_status_history;
DROP POLICY IF EXISTS shipments_admin_all ON public.shipments;
DROP POLICY IF EXISTS shipment_events_admin_all ON public.shipment_events;

DROP POLICY IF EXISTS enquiries_customer_read ON public.enquiries;
DROP POLICY IF EXISTS enquiries_select ON public.enquiries;
CREATE POLICY enquiries_select ON public.enquiries FOR SELECT TO authenticated
  USING ((customer_id = auth.uid() AND public.is_active_portal_user('CUSTOMER')) OR public.is_admin());
DROP POLICY IF EXISTS enquiries_admin_all ON public.enquiries;
CREATE POLICY enquiries_admin_all ON public.enquiries FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS orders_customer_read ON public.orders;
DROP POLICY IF EXISTS order_history_customer_read ON public.order_status_history;
DROP POLICY IF EXISTS shipments_customer_read ON public.shipments;
DROP POLICY IF EXISTS shipment_events_customer_read ON public.shipment_events;
DROP POLICY IF EXISTS orders_select ON public.orders;
CREATE POLICY orders_select ON public.orders FOR SELECT TO authenticated
  USING ((customer_id = auth.uid() AND public.is_active_portal_user('CUSTOMER')) OR public.is_admin());
DROP POLICY IF EXISTS orders_admin_all ON public.orders;
CREATE POLICY orders_admin_all ON public.orders FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS investments_investor_read ON public.investments;
DROP POLICY IF EXISTS investments_select ON public.investments;
CREATE POLICY investments_select ON public.investments FOR SELECT TO authenticated
  USING ((investor_id = auth.uid() AND public.is_active_portal_user('INVESTOR')) OR public.is_admin());
DROP POLICY IF EXISTS investments_admin_all ON public.investments;
CREATE POLICY investments_admin_all ON public.investments FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS investor_kit_docs_read ON public.investor_kit_documents;
DROP POLICY IF EXISTS investor_kit_documents_select ON public.investor_kit_documents;
CREATE POLICY investor_kit_documents_select ON public.investor_kit_documents FOR SELECT TO authenticated
  USING (((investor_id = auth.uid() OR investor_id IS NULL) AND is_published = true AND public.is_active_portal_user('INVESTOR')) OR public.is_admin());
DROP POLICY IF EXISTS investor_kit_docs_admin_all ON public.investor_kit_documents;
DROP POLICY IF EXISTS investor_kit_documents_admin_all ON public.investor_kit_documents;
CREATE POLICY investor_kit_documents_admin_all ON public.investor_kit_documents FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS investor_dividends_read ON public.investor_dividends;
DROP POLICY IF EXISTS investor_dividends_select ON public.investor_dividends;
CREATE POLICY investor_dividends_select ON public.investor_dividends FOR SELECT TO authenticated
  USING ((investor_id = auth.uid() AND is_published = true AND public.is_active_portal_user('INVESTOR')) OR public.is_admin());
DROP POLICY IF EXISTS investor_dividends_admin_all ON public.investor_dividends;
CREATE POLICY investor_dividends_admin_all ON public.investor_dividends FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS investor_alerts_own ON public.investor_alert_preferences;
DROP POLICY IF EXISTS investor_alerts_admin_all ON public.investor_alert_preferences;
DROP POLICY IF EXISTS investor_alert_preferences_admin_all ON public.investor_alert_preferences;
CREATE POLICY investor_alert_preferences_admin_all ON public.investor_alert_preferences FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS investor_alert_preferences_select ON public.investor_alert_preferences;
CREATE POLICY investor_alert_preferences_select ON public.investor_alert_preferences FOR SELECT TO authenticated
  USING ((investor_id = auth.uid() AND public.is_active_portal_user('INVESTOR')) OR public.is_admin());
DROP POLICY IF EXISTS investor_alert_preferences_insert ON public.investor_alert_preferences;
CREATE POLICY investor_alert_preferences_insert ON public.investor_alert_preferences FOR INSERT TO authenticated
  WITH CHECK (investor_id = auth.uid() AND public.is_active_portal_user('INVESTOR'));
DROP POLICY IF EXISTS investor_alert_preferences_update ON public.investor_alert_preferences;
CREATE POLICY investor_alert_preferences_update ON public.investor_alert_preferences FOR UPDATE TO authenticated
  USING (investor_id = auth.uid() AND public.is_active_portal_user('INVESTOR'))
  WITH CHECK (investor_id = auth.uid() AND public.is_active_portal_user('INVESTOR'));

DROP POLICY IF EXISTS investor_comments_read ON public.investor_comments;
DROP POLICY IF EXISTS investor_comments_admin_all ON public.investor_comments;
CREATE POLICY investor_comments_admin_all ON public.investor_comments FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS investor_comments_select ON public.investor_comments;
CREATE POLICY investor_comments_select ON public.investor_comments FOR SELECT TO authenticated
  USING ((investor_id = auth.uid() AND public.is_active_portal_user('INVESTOR')) OR public.is_admin());
DROP POLICY IF EXISTS investor_comments_insert ON public.investor_comments;
CREATE POLICY investor_comments_insert ON public.investor_comments FOR INSERT TO authenticated
  WITH CHECK (investor_id = auth.uid() AND public.is_active_portal_user('INVESTOR'));

DROP POLICY IF EXISTS investor_expectations_read ON public.investor_expectations;
DROP POLICY IF EXISTS investor_expectations_admin_all ON public.investor_expectations;
CREATE POLICY investor_expectations_admin_all ON public.investor_expectations FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS investor_expectations_select ON public.investor_expectations;
CREATE POLICY investor_expectations_select ON public.investor_expectations FOR SELECT TO authenticated
  USING ((investor_id = auth.uid() AND public.is_active_portal_user('INVESTOR')) OR public.is_admin());
DROP POLICY IF EXISTS investor_expectations_insert ON public.investor_expectations;
CREATE POLICY investor_expectations_insert ON public.investor_expectations FOR INSERT TO authenticated
  WITH CHECK (investor_id = auth.uid() AND public.is_active_portal_user('INVESTOR'));

DROP POLICY IF EXISTS investor_updates_read ON public.investor_updates;
DROP POLICY IF EXISTS investor_updates_admin_all ON public.investor_updates;
CREATE POLICY investor_updates_admin_all ON public.investor_updates FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS investor_updates_select ON public.investor_updates;
CREATE POLICY investor_updates_select ON public.investor_updates FOR SELECT TO authenticated
  USING (((investor_id IS NULL OR investor_id = auth.uid()) AND public.is_active_portal_user('INVESTOR')) OR public.is_admin());

DROP POLICY IF EXISTS storage_eden_bounty_private_admin ON storage.objects;
CREATE POLICY storage_eden_bounty_private_admin ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'eden-bounty-private' AND public.is_admin())
  WITH CHECK (bucket_id = 'eden-bounty-private' AND public.is_admin());
