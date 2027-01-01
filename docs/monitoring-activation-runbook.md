# Eden Bounty monitoring activation runbook

## Current scope

The website monitoring branch contains:
- A Super Admin dashboard at `/monitor`.
- Application-level portal sign-in event recording (success, failure, and role/account denial).
- A service-role-only `security_monitor_events` table migration.
- A GitHub Actions production health check for `https://edenbounty.org/api/health`.
- GitHub incident issue creation/update and recovery handling.
- Optional Vercel production-deployment status check.
- Optional Resend failure and recovery email notifications.

## Required activation steps

1. Review and approve the migration `20270101090000_security_monitor_events.sql` before applying it to production. Until applied, the dashboard endpoint deliberately returns 503 for missing security-event storage rather than presenting incomplete metrics.
2. In GitHub repository Actions secrets, configure:
   - `VERCEL_TOKEN` (optional; enables deployment-state check)
   - `RESEND_API_KEY` (optional; enables email delivery)
   - `MONITOR_ALERT_EMAIL` (recipient for monitoring alerts)
   - `RESEND_FROM_EMAIL` (verified sender address)
3. If Vercel monitoring is enabled, use a least-privilege token with read-only deployment access.
4. Run the workflow manually and verify health success, deployment state, GitHub issue creation/recovery, and Resend delivery using a controlled test. Do not simulate a production outage.
5. Merge and deploy only after CI passes and the production migration is separately approved.

## Security and coverage limits

- The application event ledger records only sign-in attempts that pass through the website's Supabase login route. It does not ingest all Supabase Auth provider events or third-party OAuth events.
- Source IP is HMACed with the service-role key before storage; passwords, access tokens, refresh tokens, cookies, and raw IP addresses are not stored.
- Monitoring write failures do not block authentication. Monitoring is therefore best-effort for application login telemetry.
- The GitHub schedule is best-effort and is not a guaranteed five-minute SLA.
- The Vercel check is enabled only when `VERCEL_TOKEN` is configured. It checks the latest production deployment state, not detailed runtime logs.
- Email alerts are enabled only when all three Resend-related secrets are configured.
- This is not a complete data-breach or exfiltration detection system. Provider log ingestion, comprehensive anomaly detection, and independent external alerting remain outside this implementation.
