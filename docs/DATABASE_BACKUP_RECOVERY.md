# Eden Bounty — Automated Database Backup & Recovery

## 1. Backup Schedule & Retention
- **Workflow:** `.github/workflows/db-backup.yml` (Daily `02:00 UTC` + manual `workflow_dispatch`).
- **Storage:** Cloudflare R2 private bucket (`eden-bounty-db-backups`), encrypted with GPG AES-256 + `.sha256` checksum.
- **Retention:** Configure R2 Lifecycle Rules on `daily/` (7 days), `weekly/` (28 days), and `monthly/` (90 days).

## 2. Restore Procedure
1. Download `eden_bounty_<TS>.dump.gpg` and `.sha256` from R2.
2. Verify checksum: `sha256sum -c eden_bounty_<TS>.dump.gpg.sha256`.
3. Decrypt and restore into an isolated database first:
   ```bash
   gpg --decrypt eden_bounty_<TS>.dump.gpg | pg_restore --schema=public --clean --if-exists --no-owner --exit-on-error --dbname="$TARGET_DB_URL"
   ```
