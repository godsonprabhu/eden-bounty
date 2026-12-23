# Supabase RLS & Security Verification Report — Eden Bounty

## 1. Local Migration & RLS Status
- `npx supabase db reset` (local `127.0.0.1:54322` only): **PASS** (`20261222000000_baseline_schema.sql` + `20261223000000_rls_and_storage_security.sql` applied cleanly).
- All 33 `public` tables have RLS enabled, `public.is_admin()` and `public.is_active_portal_user(text)` are installed, and `storage_eden_bounty_private_admin` is installed on `storage.objects`.

## 2. Local SQL RLS Test Execution (`staging_rls_verification_tests_final.sql`)
- **Command:** `psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f staging_rls_verification_tests_final.sql`
- **Actual Result:** **PASS (0 failures, rolled back cleanly):**
  - `NOTICE: PASS: Anonymous CMS & restriction verified`
  - `NOTICE: PASS: Role escalation blocked`
  - `NOTICE: PASS: Customer isolation & profile update verified`
  - `NOTICE: PASS: Stale JWT & deactivated user denied`
  - `NOTICE: PASS: Admin self-read, cross-admin isolation & non-admin denial verified`
  - `DO` / `ROLLBACK`

## 3. Application Static & Unit Tests
- `npm run typecheck`: **PASS** (`0` errors).
- `npm run lint`: **PASS** (`0` errors, 15 pre-existing unused-var warnings).
## 4. Local Storage Runtime Security Test (`127.0.0.1:54321`)
- `UPLOAD_ADMIN_SRV` (`eden-bounty-private`, `public: false`): **OK**
- `ANON_SIGNED_URL` (`anon` key): **DENIED** (`Object not found` — blocked by `storage_eden_bounty_private_admin` RLS).
- `SRV_SIGNED_URL` (`service_role`, 60s expiry): **OK** (`expires_60s=true`).
- Test object `test/phase1-check.txt` removed after verification.

## 5. Authenticated Storage HTTP Route Test (`/api/admin/storage/[...slug]`)
- Unauthenticated `GET`: **401**
- Authenticated `CUSTOMER` `GET`: **403**
- Authenticated Inactive `ADMIN` (`is_active = false`) `GET`: **403**
- Authenticated Active `ADMIN` `GET`: **307** (signed URL redirect, `token=` present)
- Authenticated Active `ADMIN` path traversal (`..%2Fsecret`): **400**
