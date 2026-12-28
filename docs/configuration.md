[← Homestead](../README.md)

# Configuration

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
| `AUTH_ALLOWED_EMAILS` | | Comma-separated emails allowed to sign in. Nobody else gets in. Signing in with Google, GitHub or OIDC needs no invite. A password account does, after the first one, because nobody checks the email typed in |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | | "Continue with Google". Redirect URI: `<AUTH_URL>/api/auth/callback/google` |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | | "Continue with GitHub". Callback: `<AUTH_URL>/api/auth/callback/github` |
| `AUTH_OIDC_ISSUER` / `AUTH_OIDC_ID` / `AUTH_OIDC_SECRET` | | Any OpenID Connect provider: Authentik, Authelia, Keycloak, Pocket ID, Zitadel… Redirect URI: `<AUTH_URL>/api/auth/callback/oidc` |
| `AUTH_OIDC_NAME` | `Single sign-on` | Button label for the OIDC provider |
| `AUTH_DISABLE_PASSWORD` | `false` | `true` = only Google/GitHub/OIDC, no email + password |
| `AUTH_PROXY_HEADER` | | Trust a forward-auth header instead, e.g. `Remote-User`. **Only** if the app can't be reached except through that proxy |
| `UPDATE_CHECK` | `true` | `false` = never look for a newer version |
| `UPDATE_URL` | GitHub releases | Look somewhere else: an address that returns `{"version": "1.2.0", "url": "https://..."}` |
| `METRICS_TOKEN` | | Turns on [`/metrics`](metrics.md) for Prometheus, for whoever sends this token. Make one with `openssl rand -hex 32` |
| `METRICS` | | `open` = `/metrics` without a token. Only for a private network |
| `AI_URL` / `AI_MODEL` / `AI_KEY` | | The model for the [Ask](ask.md) page, instead of setting it in Settings |

The backup container has its own, listed under [Backups](backups.md).

## Signing in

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

## Currency and region

**Settings → General → Currency and region** sets the currency and the number and date format. **UK extras** (ISA/LISA/pension allowances, the April tax year in Insights, England & Wales bank holidays for paydays) are on by default, and you can switch them off.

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

## Health check

`GET /api/health` returns `{"ok":true}` when the app can reach its database (503 if not). It doesn't need sign-in and shows no data, so it's safe for Uptime Kuma, Coolify or Docker. The image has a Docker `HEALTHCHECK` built in.

## Metrics

`GET /metrics` tells Prometheus when the last good backup ran, how many backups and notifications failed, how many tokens Ask has used, and how the database is doing. It's off until you set `METRICS_TOKEN`, and it never includes amounts, names or anything else from your budget.

**[Setup, every metric and example alerts](metrics.md)**
