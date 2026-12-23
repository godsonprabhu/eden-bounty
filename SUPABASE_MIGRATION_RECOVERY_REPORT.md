# Supabase Migration Recovery Report — Eden Bounty

## 1. Root Cause
- `supabase/migrations/` contained only `20261223000000_rls_and_storage_security.sql` with no preceding baseline schema migration, causing `supabase db reset` to fail with `ERROR: relation "public.admin_users" does not exist`.

## 2. Original Schema Recovery & Baseline Migration
- Created `supabase/migrations/20261222000000_baseline_schema.sql` (835 lines) from `backups/eden_bounty_db_before_0023.sql` (stripping `COPY` data, replacing `OWNER TO eb_db_user` with `OWNER TO postgres`, ensuring `PRIMARY KEY (id)` on `admin_users` and `portal_users`) plus Alembic `0024` (`portal_users.archived_at`, `archived_by_admin_id`), `0025` (`oauth_state_nonces`), and `0026` (`investor_expectations`).

## 3. Exact Migration Sequence & Local Validation
1. `20261222000000_baseline_schema.sql`
2. `20261223000000_rls_and_storage_security.sql`

- **Command:** `npx supabase start && npx supabase db reset` (local stack `127.0.0.1:54322` only).
- **Result:** **PASS** (`Command exited with code 0`, `Finished supabase db reset on branch release/v2.2.0-rc1`).

## 4. Production Safety
- Zero production changes made (`--linked` / `--remote` never used).
