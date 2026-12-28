-- Permit investors to read only their own published document metadata.
-- Storage keys, hashes, uploader IDs, and other private fields remain inaccessible.
GRANT SELECT (
  id,
  title,
  category,
  published_at,
  created_at,
  is_published
) ON TABLE public.investor_documents TO authenticated;

DROP POLICY IF EXISTS investor_documents_read_own_published
  ON public.investor_documents;

CREATE POLICY investor_documents_read_own_published
  ON public.investor_documents
  FOR SELECT
  TO authenticated
  USING (
    investor_id = (SELECT auth.uid())
    AND is_published IS TRUE
  );
