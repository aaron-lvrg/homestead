# Security

## Reporting a problem

Please don't open a public issue. Use **Security → Report a vulnerability** on this repository, which only the maintainer can see. Say which version you're on (Settings → Data), how it's installed, and how to make it happen. Leave out real figures from your own budget.

Fixes go into the newest version only.

## What Homestead does and doesn't protect

- Everything except the sign-in page, the static files and `/api/health` needs a signed-in session or an API key.
- Both people in a household can see and change everything, apart from lists and pots with their own password.
- Those passwords keep surprises from the other person. They don't encrypt anything: whoever runs the server can read the database.
- With `AUTH_DISABLED=true`, anyone who can reach the address can do everything. Keep it to a private network or VPN.
- With `AUTH_PROXY_HEADER`, Homestead believes that header. Only the proxy should be able to reach the app.
- Wrong passwords are limited to three every ten seconds for each address. On a private network that address can be faked, so choose a long password.
- The files in the `backups` volume aren't encrypted. Uploaded ones are, if you set `BACKUP_PASSPHRASE`.
