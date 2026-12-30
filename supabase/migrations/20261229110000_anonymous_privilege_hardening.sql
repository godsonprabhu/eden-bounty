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

-- Prevent future tables, sequences and functions created by the migration
-- owner from inheriting anonymous privileges. Supabase's postgres role cannot
-- alter supabase_admin's defaults because it is not a member of that role.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON SEQUENCES FROM anon;
-- PostgreSQL grants EXECUTE on newly created functions to PUBLIC by default.
-- Revoking only from anon is insufficient because anon inherits PUBLIC privileges.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon;

COMMIT;
