[← Homestead](../README.md)

# Backups, restore and moving data in

- **Automatic**: the `backup` container copies the whole database every day into the `backups` volume. **Settings → Data** shows the last one and has a **Back up now** button, and Today warns you after two days without one. Set the variables below to upload each one as well.
- **Download / restore in the app**: Settings → Data gives you a JSON file of everything. **Restore from a backup** replaces everything with a file like that, e.g. to move to a new server. Private lists and pots are only in the file as locked placeholders, so a restore keeps whatever is already there for those. Automatic backups have everything.
- **Bank CSV**: on the weekly check-in, **Import spends from a bank CSV**. Most bank exports work: it looks for Date, Description and Amount columns (or Paid out / Debit), and handles semicolons, decimal commas and day/month order for your region. You choose a pot for each transaction, and ones you've already logged are skipped.

## Sending backups to cloud storage

Works with Cloudflare R2 and anything S3-compatible (Backblaze B2, MinIO, AWS). For R2, make a bucket, then an API token with **Object Read & Write** on that bucket only. Put these in `.env` and run `docker compose up -d`:

| Variable | Default | What it's for |
| --- | --- | --- |
| `BACKUP_S3_ENDPOINT` | | `https://<account>.r2.cloudflarestorage.com` |
| `BACKUP_S3_BUCKET` | | The bucket's name. Keep it private |
| `BACKUP_S3_KEY` / `BACKUP_S3_SECRET` | | The token's access key ID and secret access key |
| `BACKUP_PASSPHRASE` | | Encrypts what's uploaded. **Keep a copy somewhere other than this server**: nobody can open the backups without it |
| `BACKUP_UNENCRYPTED` | `false` | `true` = upload without a passphrase. The files hold everything, private pots and sign-in accounts included |
| `BACKUP_S3_REGION` | `auto` | `auto` suits R2. AWS and B2 need the bucket's real region |
| `BACKUP_S3_PREFIX` | | A folder inside the bucket, e.g. `homestead/` |
| `BACKUP_TIME` | `03:00` | When it runs, in your `TZ` |
| `BACKUP_KEEP_DAYS` | `30` | How long copies stay on this server |

Homestead never deletes anything from the bucket. To clear old ones, add a lifecycle rule to the bucket (R2: bucket → Settings → Object lifecycle rules).

These are set here rather than in the app so that the storage keys aren't inside the backups, and you still have them if the database is lost.

## Restoring an automatic backup

This replaces everything in the database. Try it once on a spare install, so you know it works before you need it.

```bash
# a copy on this server (list them with: docker compose exec backup ls /backups)
docker compose cp backup:/backups/homestead-2026-12-22-030000.sql.gz .

# or one from the bucket: download it, then decrypt it (it asks for BACKUP_PASSPHRASE)
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -in homestead-2026-12-22-030000.sql.gz.enc -out homestead-2026-12-22-030000.sql.gz

docker compose stop app backup
gunzip -c homestead-2026-12-22-030000.sql.gz | docker compose exec -T db psql -U budget budget
docker compose start app backup
```
