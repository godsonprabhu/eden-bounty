-- Keep the legacy password_hash column NOT NULL for existing FastAPI consumers.
-- Explicitly identify the credential authority so legacy endpoints cannot mutate or
-- authenticate accounts whose credentials are managed by Supabase Auth.
ALTER TABLE public.portal_users
  ADD COLUMN IF NOT EXISTS auth_provider varchar(20) NOT NULL DEFAULT 'LEGACY';

ALTER TABLE public.portal_users
  ADD CONSTRAINT portal_users_auth_provider_check
  CHECK (auth_provider IN ('LEGACY', 'SUPABASE'));

COMMENT ON COLUMN public.portal_users.auth_provider IS
  'Credential authority: LEGACY uses the FastAPI password_hash flow; SUPABASE uses Supabase Auth exclusively.';
