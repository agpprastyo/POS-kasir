# PNTC: Scheduled D1 Backups (API)

Covers scheduled and manual D1 backups to R2 (#132): dump content, encryption with `BACKUP_PASSPHRASE`, cron isolation and failure reporting, download, RBAC. Automated in `api/test/backup.test.ts` and `api/test/assets.test.ts`. Operator guide: [backup-restore.md](../backup-restore.md).

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| BKP-P01 | Positive | Dump content and schema version | `createBackup` with `BACKUP_PASSPHRASE` set, decrypt + gunzip the R2 object | Every table has its `CREATE TABLE` and `INSERT`s (quotes escaped, `settings` ciphertext untouched); first line is a one-line block comment `schema-version: <last migration>` before `PRAGMA defer_foreign_keys=true;`; no `BEGIN`/`COMMIT`; `d1_migrations` rows included |
| BKP-P02 | Positive | Live credentials excluded | Rows in `session` (bearer token) and `verification`, then back up | Both tables keep `CREATE TABLE`, no `INSERT` for them, token values absent from the file |
| BKP-P03 | Positive | Keyset paging | Dump with batch size 2 over 5+ rows incl. multi-line text and an empty table | Each row exactly once, ascending by `rowid`; no `OFFSET`; newlines emitted as `char(10)` so every statement is one line; empty table yields no `INSERT` |
| BKP-P04 | Positive | Restore as documented | Drop every table, run the whole dump unmodified via `D1Database.exec` | Row counts equal the original (except `session`/`verification` = 0); special characters intact; `d1_migrations` restored |
| BKP-P05 | Positive | Admin lists, runs and downloads | As `admin`: `GET /backups`, `POST /backups/run`, `GET /backups/daily/<date>/download` | `200`/`201`; download is `application/octet-stream`, `cache-control: no-store`, `nosniff`, body starts with `LKB1` (encrypted, not gzip) |
| BKP-P06 | Positive | Retention settings | `GET`/`PUT /settings/backup` as `admin` | Defaults `7/4/12`, `PUT` persists; manager `403`; invalid or fractional values `400` |
| BKP-P07 | Positive | Encrypt/decrypt roundtrip | `encryptBackup` then `decryptBackup` with the same passphrase | Plaintext recovered; header `LKB1`, >= 600000 total PBKDF2 iterations; fresh salt and IV on every file; plaintext not visible in the output |
| BKP-N01 | Negative | Statement stays on one line | `sqlLiteral("a\nb\r'c")` | `'a' \|\| char(10) \|\| 'b' \|\| char(13) \|\| '''c'` |
| BKP-N02 | Negative | Missing or short `BACKUP_PASSPHRASE` | `createBackup` with the secret unset, or shorter than 16 chars | Rejects with `BACKUP_PASSPHRASE ...`; nothing written to R2 (no plaintext fallback); the passphrase is never echoed |
| BKP-N03 | Negative | One kind fails | Sunday the 1st, R2 `put` throws for `daily` | `weekly` and `monthly` still written; `activity_logs` row `CREATE`/`BACKUP`, `userId` null, `details.status = "failed"`, message without secrets |
| BKP-N04 | Negative | Cron step throws before backup would have run | `handleScheduled` with the idempotency cleanup failing | Today's `daily` backup is still written, then the handler throws so the cron run shows failed |
| BKP-N05 | Negative | Wrong passphrase / tampering | Decrypt with another passphrase; flip a header byte; flip a body byte; feed non-backup bytes | `Decryption failed: wrong passphrase or corrupted file` (header/body/passphrase) or `bad header` (not a backup) |
| BKP-P08 | Positive | Settings card lists backups and saves retention | Open Settings > Backups with backups present; change `daily`, Save | Rows show readable date, kind badge, size and a download action; retention fields are labelled with units and a `0` = disabled hint; Save is disabled until a value changes; `PUT /settings/backup` sent with the new values |
| BKP-N06 | Negative | No backups yet | Open Settings > Backups with `GET /backups` returning `[]` | Empty-state row `No backups yet.`, no download action, no crash |
| BKP-N07 | Negative | Invalid retention | Enter `366` or blank in a retention field | Inline error under the field, Save disabled, no request sent |
| BKP-P09 | Positive | Download is audited | As `admin`: `GET /backups/daily/<date>/download` | `activity_logs` row `DOWNLOAD`/`BACKUP`, `entityId` = R2 key, `userId` = admin, `details` = `{key, actor}` only; no passphrase or file content |
| BKP-P10 | Positive | Dump writes triggers after the data (#540) | Dump a database that has triggers and look at the statement order | Every `CREATE TRIGGER` comes after the last `INSERT`, so replay does not fire them |
| BKP-P11 | Positive | Backup stays instance-wide (#540) | Another workspace saves its own backup retention, then a backup failure is logged | Retention still comes from `default`; the failure row is written to workspace `default` |
| BKP-N08 | Negative | Manual run restricted to `daily` | `POST /backups/run` with `kind` `weekly` or `monthly` (also `hourly`) | `400`, nothing written to R2; no `kind` or `daily` still `201` |
| BKP-N09 | Negative | Dump exceeds size ceiling | `createBackup` with a tiny `maxBytes`, then `logBackupFailure` with the error | Rejects with `BackupTooLargeError` before any R2 write; activity row `details.status = "failed"`, `details.reason = "too_large"` |
