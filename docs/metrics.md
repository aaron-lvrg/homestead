# Metrics

`GET /metrics` tells Prometheus how your Homestead install is doing: whether backups work, whether reminders get through, and whether the database is up. It never includes amounts, names or anything else from your budget.

## Turn it on

It's off until you set one of these on the `app` container and restart it. While it's off, `/metrics` answers 404.

| Variable | What it does |
| --- | --- |
| `METRICS_TOKEN` | Turns it on for whoever sends this token. Make one with `openssl rand -hex 32` |
| `METRICS=open` | Turns it on with no token. Only for a private network. If a token is set too, the token is still needed |

The compose files in this repo already pass both through from `.env`. If your copy is older, add them under `environment`.

Check that it works:

```bash
curl -H "Authorization: Bearer <your token>" https://budget.example.com/metrics
```

## Scrape it

Put the token in a file that Prometheus can read, then add:

```yaml
scrape_configs:
  - job_name: homestead
    scrape_interval: 1m
    scheme: https
    authorization:
      credentials_file: /etc/prometheus/homestead-token
    static_configs:
      - targets: ["budget.example.com"]
```

If Prometheus shares a Docker network with Homestead, use `scheme: http` and the target `app:3000` instead.

For OpenTelemetry, the Collector's Prometheus receiver takes the same settings.

## What's there

| Metric | Type | What it is |
| --- | --- | --- |
| `homestead_backup_last_success_timestamp_seconds` | gauge | When the last good backup ran, or 0 if there hasn't been one. With cloud storage set up, the upload has to work too |
| `homestead_backup_failures_total` | counter | Backups that failed, including ones saved on the server but not uploaded. A failed backup is tried again every hour, and each try counts |
| `homestead_notification_failures_total` | counter | Notifications that couldn't be sent, by `channel`: `push` (phones) or `ntfy` |
| `homestead_ask_tokens_total` | counter | Tokens used by Ask, by `type`: `input` or `output`. Stays at 0 if your model's server doesn't report them. Answers you stop partway aren't counted |
| `homestead_database_up` | gauge | 1 if the app can reach its database, 0 if not |
| `homestead_database_size_bytes` | gauge | Size of the database |
| `homestead_database_start_time_seconds` | gauge | When Postgres started |
| `process_start_time_seconds` | gauge | When the app started |
| `homestead_info` | gauge | Always 1. The version is in the `version` label |

- Times are Unix times in seconds, so `time() - <metric>` gives an age.
- The notification and token counters start again from 0 when the app restarts, which `increase()` and `rate()` allow for. Backup failures are kept in the database, so they carry on.
- When the database can't be reached, its size and start time and both backup metrics are left out.

## Useful queries

| Question | Query |
| --- | --- |
| Hours since the last good backup | `(time() - homestead_backup_last_success_timestamp_seconds) / 3600` |
| How long the app has been up | `time() - process_start_time_seconds{job="homestead"}` |
| Notifications that failed today | `sum by (channel) (increase(homestead_notification_failures_total[1d]))` |
| Tokens used in the last 30 days | `sum by (type) (increase(homestead_ask_tokens_total[30d]))` |

## Alerts

```yaml
groups:
  - name: homestead
    rules:
      - alert: HomesteadDown
        expr: up{job="homestead"} == 0 or homestead_database_up == 0
        for: 5m
        annotations:
          summary: Homestead or its database can't be reached
      - alert: HomesteadBackupOld
        expr: time() - homestead_backup_last_success_timestamp_seconds > 36 * 3600
        for: 15m
        annotations:
          summary: No good Homestead backup in the last 36 hours
      - alert: HomesteadNotificationsFailing
        expr: sum by (channel) (increase(homestead_notification_failures_total[6h])) > 3
        annotations:
          summary: "Homestead reminders aren't getting through ({{ $labels.channel }})"
```

Leave out `HomesteadBackupOld` if you don't use the backup container: with no backups the time stays at 0, so it would always fire.
