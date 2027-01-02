# Eden Bounty security monitoring provider telemetry

## Supabase provider telemetry

The security-monitoring dashboard, scheduled detector and CSV report ingest aggregate platform telemetry from the Supabase Management API.

### Required server-side environment variables

- `SUPABASE_PROJECT_REF`: the Supabase project reference for Eden Bounty.
- `SUPABASE_ACCESS_TOKEN`: a Supabase Management API personal/fine-grained access token with the `analytics_logs_read` permission for this project.

Configure both only as server-side environment variables. Never use a `NEXT_PUBLIC_` prefix, commit the token, expose it to browser code, or place it in a client request.

### What is collected

The integration requests a bounded rolling 24-hour window and returns aggregate counts only:

- Auth log requests with explicit HTTP 400/401/403/429 status codes. Generic message-text matching is deliberately excluded to avoid counting successful events containing words such as “error”.
- PostgreSQL ERROR/FATAL/PANIC events, using the parsed Postgres severity field with the top-level severity as fallback.
- API Gateway 5xx responses.
- Storage API requests identified from API Gateway paths beginning `/storage/v1/object`.
- Per-source event totals.

Raw provider log messages, SQL statements, source IP addresses, email addresses, and access tokens are not returned to the monitoring UI or CSV report. Storage counts are request totals, not confirmed successful downloads.

## Vercel production deployment telemetry

The monitor reads deployment metadata from the Vercel REST API `GET /v7/deployments`, filtered to the configured project and production target.

### Required server-side environment variables

- `VERCEL_TOKEN`: Vercel access token with read access to the Eden Bounty project deployments.
- `VERCEL_PROJECT_ID`: the Vercel project ID (the `prj_` identifier).
- `VERCEL_TEAM_ID`: optional team ID when the token is not already scoped to the project/team.

Keep all three server-side. Never use a `NEXT_PUBLIC_` prefix or commit token values.

### What is collected

Only deployment metadata is retained in the monitor response:

- Number of production deployments in the last 24 hours.
- Number of failed production deployments in the last 24 hours.
- Number of active deployments.
- Latest production deployment state and creation time.

Build logs, deployment source, private deployment URLs, environment variables and credentials are not collected or exported. Failed deployment detection is an operational signal, not proof of a security incident.

## Database statement auditing status

Supabase exposes PostgreSQL logs through its unified log stream, but ordinary PostgreSQL logs do not provide a complete record of successful SELECT/read activity by default. Supabase documents pgAudit as the mechanism for selective statement auditing, including READ/SELECT events. The extension is available in the platform, but it must be enabled and scoped through database configuration before those events exist in the log stream.

Read auditing is intentionally not enabled by this code change. It can generate high log volume and statement text can contain sensitive literal values. The staging project was inspected read-only: pgAudit is available but not installed, and the sampled PostgreSQL log records contained no pgAudit audit events. No extension was enabled and no role/database configuration was changed. Production configuration remains untouched. A production rollout requires a separately reviewed, narrow object/role scope, explicit retention/access controls, and approval before any SQL/configuration change.

## Storage event semantics

The admin private-storage route uses 60-second signed URLs from the `eden-bounty-private` Supabase Storage bucket and records `STORAGE_OBJECT_SIGNED_URL_ISSUED`. Investor document and Investor Kit files, however, are still stored by the legacy FastAPI private-filesystem service. Their existing authenticated download endpoints enforce investor ownership and publication status. The website now records those requests as `INVESTOR_DOCUMENT_DOWNLOAD_REQUESTED` and `INVESTOR_KIT_DOCUMENT_DOWNLOAD_REQUESTED` in the application audit log. The Investor Kit listing endpoint returns safe metadata and the existing authenticated download route; it does not expose the private storage key.

The investor download events mean that a legacy-session authenticated request passed the ownership check and the server began preparing the response. They do not prove that the recipient fetched all bytes or saved the file. The current FastAPI investor authentication dependency rejects accounts whose `auth_provider` is `SUPABASE`; therefore, Supabase-Auth investor accounts cannot use the legacy filesystem download endpoint. This is a known end-to-end migration blocker, not a verified working Supabase Auth download path. The new Next.js listing must not be treated as proof that its legacy download URL works for Supabase Auth sessions.

Historical `STORAGE_OBJECT_DOWNLOADED` rows are retained for compatibility but must not be interpreted as verified client downloads. Investor download requests are counted per account and an incident review signal is raised at 30 requests in the bounded sample (HIGH at 75). This is a request-volume heuristic, not proof of file delivery or exfiltration.

## Investor sensitive-data read-volume signal

The application incident detector groups the latest bounded security-event sample by investor account and raises a review signal when one account generates at least 60 recorded investor document-list, financial-data, or published-content read events in that sample (HIGH at 150). It separately raises a review signal for at least 30 private investor document signed-URL issuances per account (HIGH at 75). Both are heuristics for unusual activity, not proof of malicious activity or data exfiltration.

The admin overview query retrieves at most 100 security events and 50 application audit rows, while the scheduled detector retrieves at most 5,000 security events and 5,000 investor-download audit rows, each from a rolling 24-hour window. High activity can truncate either sample; incident metadata records the security-event sample size supplied to the detector. This is not a complete per-account 24-hour aggregation and does not detect bulk exports or confirm file-download completion. Direct SQL/read auditing remains outside application-event coverage.

## Free scheduled execution

Vercel Hobby Cron does not support a 15-minute schedule. To avoid a paid-plan dependency, the monitoring branch uses a GitHub Actions scheduled workflow at a 15-minute cadence. GitHub scheduled workflows run from the repository's default branch and can be delayed during periods of high GitHub load; this is best-effort scheduling, not a hard real-time SLA.

Required GitHub configuration before activation:

- Repository secret `CRON_SECRET`: the same high-entropy value configured in the deployed server environment.
- Repository variable `SECURITY_MONITOR_URL`: exactly `https://www.edenbounty.org`. The scheduler rejects alternate hosts so the bearer secret cannot be forwarded through an HTTP redirect.

The workflow sends only an authenticated request to the monitor endpoint. It does not receive or store provider tokens. It also refuses to run outside the repository default branch, preventing a feature-branch manual dispatch from invoking production. It becomes active on the default branch only after the reviewed changes are merged there. No paid Vercel upgrade is required.

## Status interpretation

For both provider integrations:

- `available`: provider telemetry was queried successfully.
- `not_configured`: required environment variables are absent.
- `unavailable`: the API rejected the request, timed out, or returned an invalid response.

An unavailable or unconfigured source is not a zero-event result and must never be displayed as a clean security result.

Provider telemetry is separate from application audit events; do not add the counts together. The dashboard and report endpoints remain restricted to authenticated SUPER_ADMIN users and responses are marked `no-store`.

### Supabase-native investor document download path

The Supabase-native `investor_documents` table now has a same-origin Next.js download handler at `/api/portal/investor/documents/[id]/download`. It requires an active Supabase-authenticated INVESTOR session, selects the document by both document ID and the authenticated investor ID, and requires the record to be published. It then issues a 60-second signed URL from the private `eden-bounty-private` bucket and records `STORAGE_OBJECT_SIGNED_URL_ISSUED` with `resource: investor_document`. The event records URL issuance only; it does not confirm that the file was fetched or saved.

The investor documents page now links to this same-origin handler instead of the legacy FastAPI download URL. This covers only records already represented in Supabase's `investor_documents` table with valid objects in the private bucket. It does not migrate legacy FastAPI filesystem files or replace the legacy Investor Kit, dividend, and investor-content upload workflows. Those workflows remain migration blockers until their upload, replacement, detach, visibility, and download operations are moved together and existing file bytes are made available.

### Supabase-native investor document upload and download workflows

New investor document uploads and replacements now use the authenticated Next.js admin storage API and the private `eden-bounty-private` Supabase Storage bucket for:
- Investor Kit documents.
- Investor dividend documents.
- Investor content attachments.

The admin storage mutation endpoint enforces CSRF validation, accepts PDF files only for these investor document paths, limits uploads to 10 MB, sanitizes filenames, and constrains object paths to the three investor document namespaces. Admin CMS metadata stores the resulting `storage_key`; raw object keys are removed from investor-facing API responses. Replacements update the database reference before attempting to remove the old object, and failed metadata writes trigger best-effort cleanup of the newly uploaded object. Deleting or detaching a record also attempts to remove its associated Supabase object.

Investor-facing download routes require an active Supabase INVESTOR session and enforce publication state plus investor ownership for investor-specific kit/dividend documents. Investor content downloads require published content. Admin download routes require an active admin session and preserve the SUPER_ADMIN restriction for dividend records. All signed URLs expire after 60 seconds and signed-URL issuance is recorded as a request event, not proof of successful delivery.

This migration covers **new uploads and replacements**. Existing files whose records have no Supabase `storage_key` remain marked as legacy/unavailable to Supabase-authenticated portal users. Their bytes still need to be copied from the legacy FastAPI filesystem environment before those records can become downloadable. No legacy files have been fabricated, migrated, or deleted by this change. The legacy FastAPI workflows remain available to legacy-authenticated users until the data migration and cutover are separately verified.

The Next.js investor upload path also validates the PDF signature and trailing EOF marker and rejects PDF name entries for JavaScript, launch actions, embedded files, rich media, and form submission (including hex-escaped PDF names). This is a structural filter, not antivirus scanning: it cannot inspect active content hidden inside compressed PDF object streams and the Vercel route does not currently call ClamAV. If antivirus scanning is required before production cutover, an external scanner integration is still a release prerequisite; do not interpret the structural filter as malware clearance.

### Private bucket provisioning and staging verification

The active `eden-bounty-staging` Supabase project was inspected read-only. The `storage_eden_bounty_private_admin` policy exists on `storage.objects` and restricts browser-role operations to administrators, but `storage.buckets` contains no `eden-bounty-private` bucket row. Added migration `20270102100000_investor_private_storage_bucket.sql` to create or reconcile the bucket as private, with a 10 MB file-size limit and the existing approved PDF/image MIME set. CI now bootstraps a Supabase-compatible `storage.buckets` table, applies this migration, and verifies the bucket settings. The migration has not been applied to staging or production from this workflow.
Admin replacement, detach, and delete helpers now refuse to mutate legacy-only attachments whose original file still resides in FastAPI filesystem storage. This prevents replacing a database pointer or deleting its record while silently orphaning the only existing file. Those records must be migrated first; new Supabase-backed files can be replaced, detached, and deleted through the Supabase storage path.

Non-private investor-content attachments retain their legacy public-link semantics in a separate `eden-bounty-public` bucket. The bucket migration provisions this bucket as public with the same 10 MB limit and MIME allowlist; private Kit, dividend, and private content files remain in `eden-bounty-private`. The admin upload route only permits public-bucket writes under the investor-content namespace. Changing an investor-content attachment between private and public copies the object server-side to the target bucket, updates the record visibility, then removes the old object. Investor portal responses return public URLs only for records explicitly marked non-private; private files continue through authenticated, short-lived signed URLs. The bucket migration has not been applied to staging or production.
