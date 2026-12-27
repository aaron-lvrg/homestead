<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Homestead" height="72">
  </picture>
</h1>

A self-hosted money and life planner for a couple. You plan the month together, see who pays what into the joint account, and do a ten-minute check-in each week. It also keeps track of savings pots, net worth, the food shop, a daily routine and a shared to-do board, and sends reminders to your phones.

It's a single small Node server and Postgres. There's no bank sync, no telemetry and no cloud account. Your data stays on your server.

![Today: key numbers, both routines, to-dos and this month's plan](docs/today.png)

| Monthly budget | Weekly check-in |
| --- | --- |
| ![Monthly budget](docs/budget.png) | ![Weekly check-in](docs/checkin.png) |
| **Savings pots** | **Net worth** |
| ![Savings pots](docs/pots.png) | ![Net worth](docs/networth.png) |
| **Insights** | **Add up prices from any page** |
| ![Insights: the month in a few sentences, and where the pay goes](docs/insights.png) | ![Add up: three subscriptions picked, with their total in a bar](docs/add-up.png) |
| **Food shop** | **To-dos** |
| ![Food shop](docs/meals.png) | ![To-dos board](docs/todos.png) |
| **First-run welcome** | **Appearance** |
| ![Welcome](docs/welcome.png) | ![Appearance settings](docs/appearance.png) |

**Ask about your money and home**, using an AI model you choose. This one is running at home (Qwen 3 8B in Ollama).

![Ask: a chat panel beside the Food shop page](docs/ask.png)

*Screenshots use made-up demo data (`scripts/seed-demo.mjs`).*

## Why I built this

I've been developing this idea for the last two years. I wanted one place for the two of us to plan the month, see who pays what, and keep the rest of home life next to it: the food shop, the routine, the to-dos. And I wanted it on our own server, not in someone else's cloud.

If something looks wrong or could be better, please open an issue.

## Contents

- [Why I built this](#why-i-built-this)
- [What it does](#what-it-does)
- [Quick start](#quick-start)
- [Configuration](#configuration): [signing in](#signing-in), [currency and region](#currency-and-region)
- [Updating](#updating), [health check](#health-check) and [metrics](#metrics)
- [API and AI assistants](#api-and-ai-assistants)
- [Ask: your own AI model](#ask-your-own-ai-model)
- [Reverse proxy](#reverse-proxy) and [phone notifications](#phone-notifications-need-https)
- [Backups, restore and moving data in](#backups-restore-and-moving-data-in): [cloud storage](#sending-backups-to-cloud-storage), [restoring](#restoring-an-automatic-backup)
- [Development](#development) and [contributing](#contributing)
- [Not done (yet)](#not-done-yet)
- [License](#license)

## What it does

- **Monthly budget**: income, needs, wants and savings for each of you plus joint lines, planned vs actual. Months can run payday to payday.
- **Joint account split**: 50/50 or in proportion to income, with a "who pays what" breakdown.
- **Bills & subscriptions**: what's due this month, and you tick each one off in the check-in. A bill can pay off a loan, mortgage or credit card: ticking it lowers what you owe.
- **Weekly check-in** (Friday by default, any day you like): log the week's spending against weekly pots. You can import a CSV from your bank instead of typing it all in. Once a month it also asks you to check every account and pot against the bank.
- **Savings pots** with goals and monthly amounts. A pot can be password-private, for surprises.
- **Net worth** over time, as savings only or with everything (pensions, property, vehicles, loans and mortgages), with a projection, debt payoff and (UK) ISA/pension allowances.
- **Budget lists** (Christmas, a holiday) and a **life planner** for bigger goals.
- **Insights**: where the pay goes, what changed since last month in plain sentences, your biggest costs, and how the year went.
- **Add up**: click any prices to total them, like "what do our subscriptions come to?"
- **Food shop**: shuffle the week's meals and get one merged shopping list, sorted by aisle. **Finish shop** logs what it cost to your weekly groceries and keeps it under **Past shops**, with the meals and what you bought. **Next week** starts a fresh one.
- **To-dos**: a shared drag-and-drop board (To do, Doing, Done).
- **Your look**: light, dark or match the device, nine accent colours, a high contrast option, and comfy or compact density, chosen per device. An eye button hides every amount when someone's looking over your shoulder.
- **Today**: an at-a-glance row (bills due this week, left to spend, net worth, routine streak), then both of your daily routines, your to-dos and the month's money jobs, and recent activity. Choose which sections show.
- **Ask**: chat about your money, meals, routine and to-dos with an AI model you choose, including one running at home. Off until you set it up. See [Ask](#ask-your-own-ai-model).
- **Routine**: a daily baseline and weekly goals for each of you, with streaks.
- **Reminders** as phone notifications (Web Push), with [ntfy](https://ntfy.sh) as an option: check-in day, your own payday with what to move where, to-dos and bills that are due, an evening routine nudge, and backups that stop working. Each of you chooses which you get.
- Built phone-first and installs as an app (PWA). Fonts are bundled, so your browser makes no requests to Google or anyone else. The server asks GitHub once a day for a newer version, which you can turn off (`UPDATE_CHECK=false`).

Two people ("person 1" and "person 2", named in Settings) plus "joint" is built in. It works fine for one person too: just ignore the second.

## Quick start

```bash
curl -O https://raw.githubusercontent.com/aaron-lvrg/homestead/main/docker-compose.example.yml
mv docker-compose.example.yml docker-compose.yml
echo "POSTGRES_PASSWORD=$(openssl rand -hex 16)" > .env
docker compose up -d
```

Open `http://<your-server>:3000`. A short welcome asks for your names, currency, paydays and look, then lets you start empty or explore with sample data (cleared with one button). Everything can be changed later in **Settings**.

Or build it yourself from this repo with `docker compose up -d --build`. Both setups back up the database every day and keep 30 days. See [Backups](#backups-restore-and-moving-data-in) to send them to cloud storage too.

## Configuration

Everything is set with environment variables (put them in `.env` next to the compose file).

| Variable | Default | What it's for |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | (required) | Database password |
| `DATABASE_URL` | set by compose | Postgres connection string, if you bring your own database. Use Postgres 17 or older: the backup container can't copy a newer one |
| `PORT` | `3000` | The port you open Homestead on, if 3000 is taken. In the compose files this is the one on your server; without them it's the one the app listens on |
| `TZ` | `UTC` | Time zone that reminders go out in, e.g. `Europe/Berlin` |
| `AUTH_DISABLED` | `false` | `true` = no sign-in at all |
| `AUTH_SECRET` | made for you | Signs the sessions. Set your own (`openssl rand -hex 32`) to keep it out of the database. Changing it signs everyone out |
| `AUTH_URL` | | The address you open the app on, e.g. `https://budget.example.com`. Needed for Google/GitHub/OIDC, and best set for any https address |
| `AUTH_ALLOWED_EMAILS` | | Comma-separated emails allowed to sign in. They don't need an invite, and nobody else gets in. Email addresses aren't checked, so make each account before giving out the address |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | | "Continue with Google". Redirect URI: `<AUTH_URL>/api/auth/callback/google` |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | | "Continue with GitHub". Callback: `<AUTH_URL>/api/auth/callback/github` |
| `AUTH_OIDC_ISSUER` / `AUTH_OIDC_ID` / `AUTH_OIDC_SECRET` | | Any OpenID Connect provider: Authentik, Authelia, Keycloak, Pocket ID, Zitadel… Redirect URI: `<AUTH_URL>/api/auth/callback/oidc` |
| `AUTH_OIDC_NAME` | `Single sign-on` | Button label for the OIDC provider |
| `AUTH_DISABLE_PASSWORD` | `false` | `true` = only Google/GitHub/OIDC, no email + password |
| `AUTH_PROXY_HEADER` | | Trust a forward-auth header instead, e.g. `Remote-User`. **Only** if the app can't be reached except through that proxy |
| `UPDATE_CHECK` | `true` | `false` = never look for a newer version |
| `UPDATE_URL` | GitHub releases | Look somewhere else: an address that returns `{"version": "1.2.0", "url": "https://..."}` |
| `METRICS_TOKEN` | | Turns on [`/metrics`](#metrics) for Prometheus, for whoever sends this token. Make one with `openssl rand -hex 32` |
| `METRICS` | | `open` = `/metrics` without a token. Only for a private network |
| `AI_URL` / `AI_MODEL` / `AI_KEY` | | The model for the [Ask](#ask-your-own-ai-model) page, instead of setting it in Settings |

The backup container has its own, listed under [Backups](#backups-restore-and-moving-data-in).

### Signing in

A new install asks you to make an account the first time you open it. **Do that straight after installing**: until then, whoever opens it first gets the account. After that, nobody else can sign up without an invite link, which you make in **Settings → Data → Invite someone**. A link works once, for 7 days.

- **Google, GitHub or your own identity provider**: add the matching variables above and set `AUTH_URL`. Sign-in is handled by [Better Auth](https://www.better-auth.com).
- **Authelia / Authentik forward auth**: set `AUTH_PROXY_HEADER=Remote-User` and don't publish the app's port. Only the proxy should be able to reach it.
- **No sign-in**: `AUTH_DISABLED=true`. Only for a network where you trust everyone, such as a VPN (Tailscale, WireGuard).
- **On the internet**: use HTTPS and set `AUTH_URL` to the https address, so the sign-in cookie only ever travels encrypted.

Forgot your password? Homestead doesn't send email, so make a new one on the server:

```bash
docker compose exec app node reset-password.js you@example.com
```

The phone notification helper (`/sw.js`) and the app's static files load without signing in. All data goes through the API, which needs a signed-in session.

### Currency and region

**Settings → General → Currency and region** sets the currency and the number and date format. **UK extras** (ISA/LISA/pension allowances, the April tax year in Insights, England & Wales bank holidays for paydays) are on by default, and you can switch them off.

## Updating

```bash
docker compose pull
docker compose up -d
```

The database updates itself when the new version starts; there's no migration step. Take a backup first if you like (Settings → Data → Back up now).

Today says when a newer version is out, and **Settings → Data** shows which one you have, with a button to check now.

## Health check

`GET /api/health` returns `{"ok":true}` when the app can reach its database (503 if not). It doesn't need sign-in and shows no data, so it's safe for Uptime Kuma, Coolify or Docker. The image has a Docker `HEALTHCHECK` built in.

## Metrics

`GET /metrics` tells Prometheus when the last good backup ran, how many backups and notifications failed, how many tokens Ask has used, and how the database is doing. It's off until you set `METRICS_TOKEN`, and it never includes amounts, names or anything else from your budget.

**[Setup, every metric and example alerts](docs/metrics.md)**

## API and AI assistants

Homestead has a public API for your own scripts, dashboards (Home Assistant, Grafana, n8n) and AI assistants. Make a key in **Settings → API**:

- **Read only**: can see everything, change nothing. Use this for dashboards and AI chats.
- **Read and write**: can also add, change and delete, e.g. logging a spend from an iPhone Shortcut.

The key is shown once. Send it as `Authorization: Bearer lb_...` (or `X-API-Key: lb_...`). Keys work whether sign-in is on or off, and never unlock private lists or pots.

**REST** at `/api/v1`, described by an OpenAPI spec at `/api/v1/openapi.json` (no key needed, holds no data):

| Endpoint | What you get |
| --- | --- |
| `GET /api/v1/summary` | Net worth (savings) and its last change, full net worth, left to spend this pay period, bills due in 7 days, this month's income vs plan, pots and debts |
| `GET /api/v1/months` | Every budgeted month with income, planned and actual spending |
| `GET /api/v1/months/2026-12` | One month: each line planned vs actual, bills and whether they came out, totals by group |
| `GET /api/v1/net-worth` | Net worth now and its history, savings only (`now`, `history`) and with pensions, property, vehicles, loans and mortgages (`full_net_worth`, `full_history`), and each account's latest balance |
| `GET /api/v1/bills/upcoming?days=30` | Bills due soon and the monthly cost of all bills |
| `GET /api/v1/pots` | Savings pots with balance, target and progress |
| `GET /api/v1/food-shop` | This week's meals (picked for the week, not a set day), the shopping list with aisles and what's ticked off, and the last five shops |
| `GET /api/v1/routine` | For each person: habits done and not done today, their streak, and weekly goals |
| `GET /api/v1/todos` | Everything not done yet, who it's for, when it's due and whether it's overdue |
| `/api/v1/tables/{table}` | Every table: `GET` (filter by any column, `from`/`to` dates, `limit`), `POST`, and `GET`/`PATCH`/`DELETE` on `/{id}` |

The figures (all but the food shop) take `?owner=a`, `b` or `joint` to see one person's money, counting their share of joint costs the way the app does. Months are `YYYY-MM` and run payday to payday.

A bill's `frequency` is `weekly`, `monthly`, `every-2-months`, `quarterly` (every 3 months), `every-6-months` or `yearly`, counted from its `start_date`. Anything else is refused.

An account's `type` is `current`, `savings`, `isa`, `lisa`, `investment`, `pension`, `property`, `vehicle`, `credit`, `debt` (a loan) or `mortgage`. Balances of debts are what's owed, as a positive number.

A bill's `debt_id` can be the id of a `debt`, `mortgage` or `credit` account. Each `bill_payments` row with status `paid` then takes its amount off what's owed, and deleting it or marking it `missed` puts it back. How it's worked out:

- It starts from the last balance someone entered. A payment on or before that date is already in it, so nothing more comes off.
- Interest at the account's `apr` builds up daily from the last balance or payment, and a payment covers that first. Without a rate the whole payment comes off, except on a mortgage, which needs one before a bill can be linked.
- Payments ticked before the bill was linked don't count.

```bash
curl -H "Authorization: Bearer lb_..." https://budget.example.com/api/v1/summary
```

**MCP** at `/api/mcp`, so Claude and other AI assistants can answer questions with your live numbers. It has tools for the summary, months, net worth, debts, bills, pots, food shop, routine, to-dos, goals, lists and any table, plus create/update/delete for write keys. With Claude Code:

```bash
claude mcp add --transport http homestead https://budget.example.com/api/mcp --header "Authorization: Bearer lb_..."
```

Claude on claude.ai or the phone app can only reach it if the app is on the internet over HTTPS.

## Ask: your own AI model

Ask is optional, and everything else works without it. It's a chat panel (a page on phones) that answers questions like "what bills are due this week?" or "when is the loan cleared if we pay £50 more?" from your live numbers, and "what's for dinner this week?", "what do we still need from the shop?" or "what needs doing today?" from the rest of Homestead. Set it up in **Settings → Data**, or with `AI_URL`, `AI_MODEL` and `AI_KEY`.

It works with anything that speaks the OpenAI chat format: [Ollama](https://ollama.com) (`http://<computer>:11434`), LM Studio (`http://<computer>:1234`), llama.cpp, vLLM and most paid services (use the address they give, such as `https://api.example.com/v1`).

- The assistant is called Stead. You can rename it in **Settings → Data**.
- **The model must support tools** (function calling), which is how it looks things up. Answers are only as good as the model and what you've put in Homestead. Bigger models make fewer mistakes, but all of them make some, so check anything important on the page it links to.
- **Ollama**: set `OLLAMA_HOST=0.0.0.0` so Homestead can reach it from another computer or container, and `OLLAMA_CONTEXT_LENGTH=16384` or more, or it forgets the start of the question and may make things up (its usual 4,096 is too small, and Homestead warns you). Only do this on a network you trust, because Ollama has no password.
- **Homestead in Docker, model on the same computer**: use `http://host.docker.internal:11434`. The compose files here already allow it.
- **Privacy**: a model on your own network keeps everything at home. A paid service sees your questions and the figures it looks up. Private lists and pots are never included, and chats are kept only in the browser you used (the last 20), not on the server or in backups.
- It can only read. With sign-in off, anyone who can open Homestead can use it.

## Reverse proxy

Any proxy works, with nothing special to set beyond `AUTH_URL`. For example, a whole Caddyfile:

```
budget.example.com {
  reverse_proxy localhost:3000
}
```

- Give Homestead its own address, like `budget.example.com`. It can't run under a path such as `example.com/budget`.
- Other sites can't show Homestead inside a frame, or change anything in it from their own pages.

## Phone notifications need HTTPS

Phones only allow notifications from a site on `https://` (or `localhost`). Put the app behind a reverse proxy with a certificate, such as Caddy, Traefik, Nginx Proxy Manager, Coolify or a Cloudflare tunnel. Then:

1. Open the app on its https address. On iPhone, **Share → Add to Home Screen** and open it from there (iOS 16.4+).
2. **Settings → Reminders → Notifications on this phone**: choose whose phone it is and turn it on.
3. Set **This app's address** under Reminders. Some push services (Apple's) need it.

A private CA cert works only if every phone trusts it. If notifications can't work on your setup, use ntfy instead (Settings → Reminders).

## Backups, restore and moving data in

- **Automatic**: the `backup` container copies the whole database every day into the `backups` volume. **Settings → Data** shows the last one and has a **Back up now** button, and Today warns you after two days without one. Set the variables below to upload each one as well.
- **Download / restore in the app**: Settings → Data gives you a JSON file of everything. **Restore from a backup** replaces everything with a file like that, e.g. to move to a new server. Private lists and pots are only in the file as locked placeholders, so a restore keeps whatever is already there for those. Automatic backups have everything.
- **Bank CSV**: on the weekly check-in, **Import spends from a bank CSV**. Most bank exports work: it looks for Date, Description and Amount columns (or Paid out / Debit), and handles semicolons, decimal commas and day/month order for your region. You choose a pot for each transaction, and ones you've already logged are skipped.

### Sending backups to cloud storage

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

### Restoring an automatic backup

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

## Development

```bash
npm install
docker run -d --name lb-dev-db -e POSTGRES_USER=budget -e POSTGRES_PASSWORD=budget -e POSTGRES_DB=budget -p 5432:5432 postgres:17-alpine
npm run build && DATABASE_URL=postgres://budget:budget@localhost:5432/budget AUTH_DISABLED=true npm start
npm test                                          # money/date maths, reminders, sign-in checks and more
node scripts/seed-demo.mjs http://localhost:3000  # demo data, only on a test install
```

`npm run dev` runs Vite on its own port and proxies `/api` (see `vite.config.js`).

### The demo

`npm run build:demo` puts a version that needs no server in `dist-demo`: plain files for any static host. Each visitor gets their own sample data, kept in their browser (`localStorage`), and **Reset demo** in the menu starts it again. So does two weeks away, because the sample data is made around today's date. Set the host to answer addresses it doesn't know, like `/budget`, with `index.html`.

To show it to a few people first, set `VITE_DEMO_EMAIL` and `VITE_DEMO_PASSWORD` when you build it. The demo then opens on the sign-in page, and asks search engines to leave it out. This is checked in the browser, and the password can be found in the built files, so use one you don't use anywhere else.

Reminders, backups, real sign-in, private lists and pots, Ask and the API need a server, so they're left out. `src/demo/` answers what the app would ask the server, using the tables in `server/schema.js`.

### How it's built

React 19 + Vite + [HeroUI v3](https://heroui.com) on the front end. `server/` is a plain `node:http` server with one generic REST endpoint per table (`/api/:table`, the app's own, unversioned; scripts should use `/api/v1` in `server/public-api.js`), and the schema is a list of idempotent `CREATE`/`ALTER` statements that run at startup, so upgrades need no migration step. All money and date logic is in `shared/`, used by both the pages and the API. In `src/`, each part of the app has its own folder in `features/`, built from the pieces in `components/` and `hooks/`.

## Not done (yet)

- Bank sync (Open Banking / Plaid / GoCardless). CSV import is the stopgap.
- More than two people in a household.
- Running under a path (`example.com/budget`) instead of its own address.
- Translations. The text is English only, though currency and dates follow your region.

### Releasing

The version is the one in `package.json`. `npm version minor` (or `patch`, `major`) raises it, puts the version and date on the changelog's **Unreleased** section, commits and makes the matching tag; `git push --follow-tags` sends both. It stops if **Unreleased** is empty; run `git checkout package.json package-lock.json` before trying again. GitHub Actions then builds `:1.2.0`, `:1.2` and `:latest` and makes the release that installs look for, with that part of the changelog as its notes. The same changelog is the app's **What's new** page, so write it for the people using Homestead.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) to report a security problem privately.

## License

Copyright (C) 2026 aaron-lvrg

Homestead is open source under the [GNU Affero General Public License, version 3](LICENSE) (AGPL-3.0). You can run it, change it and share it for free. If you share a changed version, or let other people use one over a network, you have to offer them its source code under the same license.

If you do that, point the **Source code** link in Settings → Data (`SOURCE` in `src/features/settings/system.jsx`) at your version.
