-- Restore the public company settings projection without granting access
-- to the underlying company_settings table.
--
-- The view is owned by postgres and exposes only the 13 public CMS columns.
-- With security_invoker=false, underlying privileges are checked as the view
-- owner, while callers still require SELECT on this view.
BEGIN;

ALTER VIEW public.public_company_settings
  SET (security_invoker = false);

GRANT SELECT ON TABLE public.public_company_settings TO anon;

COMMIT;
