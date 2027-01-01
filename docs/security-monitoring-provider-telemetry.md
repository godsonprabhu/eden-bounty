# Supabase provider telemetry configuration

The security-monitoring dashboard and CSV report can ingest aggregate platform telemetry from the Supabase Management API.

## Required server-side environment variables

- `SUPABASE_PROJECT_REF`: the Supabase project reference for Eden Bounty.
- `SUPABASE_ACCESS_TOKEN`: a Supabase Management API personal/fine-grained access token with the `analytics_logs_read` permission for this project.

Configure both only in the Vercel server-side environment for the intended deployment. Never use a `NEXT_PUBLIC_` prefix, commit the token, expose it to browser code, or place it in a client request.

## What is collected

The integration requests a bounded rolling 24-hour window and returns aggregate counts only:

- Auth log requests classified as failures (HTTP 400/401/403 or matching failure messages).
- PostgreSQL ERROR/FATAL/PANIC log events.
- API Gateway 5xx responses.
- Storage API event totals.
- Per-source event totals.

Raw provider log messages, SQL statements, source IP addresses, email addresses, and access tokens are not returned to the monitoring UI or CSV report.

## Status interpretation

- `available`: provider telemetry was queried successfully.
- `not_configured`: one or both environment variables are absent.
- `unavailable`: the API rejected the request, timed out, or returned an invalid response.

An unavailable or unconfigured source is not a zero-event result. It must be displayed as unavailable, not as a clean security result.

## Operational notes

- The token must be scoped to the correct project and have `analytics_logs_read`.
- The integration uses the current unified logs endpoint `/analytics/endpoints/logs` and ClickHouse SQL.
- Each query covers at most 24 hours, as required by the Management API.
- Provider telemetry is separate from application audit events; do not add the two counts together.
- The dashboard/report endpoint remains restricted to authenticated SUPER_ADMIN users and responses are marked `no-store`.
