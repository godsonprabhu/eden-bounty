-- Expose only investor-safe document metadata through an invoker-secured view.
-- Do not grant table-level SELECT on investor_documents: it contains private storage metadata.
GRANT SELECT (investor_id) ON TABLE public.investor_documents TO authenticated;

DROP POLICY IF EXISTS investor_documents_read_own_published ON public.investor_documents;
CREATE POLICY investor_documents_read_own_published
  ON public.investor_documents
  FOR SELECT
  TO authenticated
  USING (
    investor_id = (SELECT auth.uid())
    AND is_published IS TRUE
    AND (SELECT public.is_active_portal_user('INVESTOR'::text))
  );

CREATE OR REPLACE VIEW public.investor_portal_documents
WITH (security_invoker = true)
AS
SELECT
  id,
  title,
  category,
  published_at,
  created_at,
  is_published
FROM public.investor_documents
WHERE investor_id = (SELECT auth.uid())
  AND is_published IS TRUE;

GRANT SELECT ON TABLE public.investor_portal_documents TO authenticated;

COMMENT ON VIEW public.investor_portal_documents IS
  'Investor-safe published document metadata. Invoker permissions and investor_documents RLS remain enforced; private storage metadata is excluded.';
