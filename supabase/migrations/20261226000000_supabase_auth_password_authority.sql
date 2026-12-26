-- Supabase Auth owns portal credentials. The legacy password_hash column is retained
-- for compatibility with historical records, but new Supabase-authenticated accounts
-- must not store a second password verifier in public.portal_users.
ALTER TABLE public.portal_users
  ALTER COLUMN password_hash DROP NOT NULL;
