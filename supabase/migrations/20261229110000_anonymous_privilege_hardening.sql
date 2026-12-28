-- Least-privilege hardening for anonymous access.
-- Public website reads remain available only on explicitly approved content tables.
-- Public intake writes continue through server-side service-role handlers.

BEGIN;

-- Remove anonymous table privileges from existing application tables.
REVOKE ALL PRIVILEGES ON TABLE
  public.admin_users,
  public.investments,
  public.investor_dividends,
  public.investor_comments,
  public.investor_content,
  public.investor_expectations,
  public.investor_updates,
  public.orders,
  public.enquiries,
  public.directors,
  public.divisions,
  public.services,
  public.portal_users,
  public.investor_alert_preferences,
  public.investor_kit_documents
FROM anon;

-- Re-enable only public reads that have explicit, restrictive anon RLS policies.
GRANT SELECT ON TABLE
  public.directors,
  public.divisions,
  public.services,
  public.investor_content
TO anon;

-- Investor document metadata is never an anonymous resource.
REVOKE ALL PRIVILEGES ON TABLE public.investor_portal_documents FROM anon;

-- Prevent future tables created by the migration owner from inheriting anon access.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon;

-- Supabase-managed objects may be created by supabase_admin; harden that
-- creator's defaults as well so future objects do not silently reopen access.
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE ALL PRIVILEGES ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon;

COMMIT;
