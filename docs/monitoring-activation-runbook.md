# Eden Bounty website security monitoring runbook

## Implemented scope

The monitoring implementation includes:

- Super Admin monitoring dashboard at `/monitor`.
- Application authentication/session event instrumentation and a service-role-only event ledger.
- Persistent incident register with fingerprint deduplication, recurrence counters, triage status, assignment and investigation notes.
- Threshold-based detection for authentication/session failures, Supabase provider telemetry, Vercel deployment state, investor sensitive-data access volume and investor document download-request volume.
- Authenticated scheduled endpoint at `GET /api/cron/security-monitor`.
- Database lease locking to prevent overlapping scheduled executions.
- High/critical incident email delivery with persisted delivery status and retry on later runs.
- Admin incident APIs, dashboard overview and CSV reporting.
- GitHub Actions scheduler every 15 minutes and a separate production health workflow.

## Production database state

As verified on 2027-01-02:

- The monitoring event, incident, incident-note and runtime lease tables exist in the production Supabase project.
- RLS is enabled on the monitoring tables.
- `claim_security_monitor_lease` and `release_security_monitor_lease` are executable by `service_role`, not by `anon` or `authenticated`.
- The production event ledger contained one event; the incident register contained no incidents.
- The scheduled monitor had not completed a run. A successful scheduler execution is therefore **not yet verified**.

The migration `20270102100000_investor_private_storage_bucket.sql` is intentionally excluded from this release integration. Investor file migration, bucket authorization and legacy file transfer remain a separate task. Do not treat signed-URL issuance as proof that a file was downloaded.

## Required runtime configuration

Set these as Vercel project environment variables for Production:

| Variable | Purpose | Last verified status |
|---|---|---|
| `SUPABASE_PROJECT_REF` | Supabase project identifier for provider log queries | Configured |
| `SUPABASE_ACCESS_TOKEN` | Read-only Supabase Management API access for aggregate provider telemetry | Missing |
| `VERCEL_PROJECT_ID` | Vercel project identifier for deployment telemetry | Configured |
| `VERCEL_TEAM_ID` | Vercel team identifier for deployment telemetry | Configured |
| `VERCEL_TOKEN` | Read-only Vercel deployment API access | Missing |
| `CRON_SECRET` | Bearer authentication for the scheduled monitor endpoint | Missing |
| `RESEND_API_KEY` | Resend email API key | Configured |
| `RESEND_FROM_EMAIL` | Verified sender address | Configured |
| `SECURITY_MONITOR_ALERT_EMAIL` | Recipient for security incident alerts | Missing |

The Supabase and Vercel tokens must have only the read access required by their respective telemetry APIs. Never commit tokens or place them in source code.

## GitHub Actions scheduler configuration

Configure these repository-level GitHub Actions settings:

- Secret `CRON_SECRET`: the exact same value as the Vercel Production `CRON_SECRET`.
- Repository variable `SECURITY_MONITOR_URL`: exactly `https://www.edenbounty.org`.

The scheduler runs every 15 minutes and calls:

```text
GET https://www.edenbounty.org/api/cron/security-monitor
Authorization: Bearer <CRON_SECRET>
```

The repository default branch is `release/v2.2.0-rc1`; GitHub scheduled workflows execute from the default branch. HTTP 202 means another run holds the lease and the current run was safely skipped. HTTP 200 with JSON status `ok` is required for a successful run. A `degraded` response is a failed monitoring cycle, not a healthy result.

## Separate production availability monitor

`.github/workflows/production-health-monitor.yml` checks `https://edenbounty.org/api/health`, optionally checks the latest Vercel production deployment, creates or updates a GitHub incident issue, and optionally sends failure/recovery email.

Its GitHub Actions secrets are separate from the Vercel runtime variables:

- `VERCEL_TOKEN`
- `RESEND_API_KEY`
- `MONITOR_ALERT_EMAIL`
- `RESEND_FROM_EMAIL`

Use a read-only Vercel token. The health workflow's `MONITOR_ALERT_EMAIL` is not the same variable as the runtime incident recipient `SECURITY_MONITOR_ALERT_EMAIL`.

## Activation and verification sequence

1. Add the missing Vercel Production variables and the matching GitHub Actions secret/variable listed above.
2. Confirm the monitoring release PR is merged after CI is green.
3. Deploy only after the separate production deployment approval.
4. Run the security monitor manually from the default branch.
5. Verify the endpoint returns HTTP 200 and JSON status `ok`; verify provider telemetry and Vercel deployment telemetry both report `available`.
6. Verify the runtime lease row records a completed run and status `SUCCEEDED`.
7. Send a controlled test incident through a non-production test path to verify Resend delivery and persisted alert status. Do not simulate a production outage.
8. Observe at least three consecutive 15-minute scheduler cycles and confirm no stale lease, alert delivery failures or degraded telemetry.

Do not mark monitoring as operational until these checks pass.

## Coverage limitations

- Direct SQL/SELECT auditing is not implemented; application audit logs do not reveal arbitrary database reads.
- Provider telemetry is aggregate-only and depends on the Supabase and Vercel read tokens.
- Investor file download requests and signed-URL issuance are tracked; successful browser download confirmation is not available.
- No antivirus/malware scanning of uploaded PDFs is implemented.
- This is not a complete data-exfiltration or data-breach detection system.
- GitHub scheduled workflows are best-effort and do not provide a strict SLA.
