<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Homestead" height="72">
  </picture>
</h1>

<p align="center">
  <a href="https://github.com/aaron-lvrg/homestead/actions/workflows/tests.yml"><img src="https://github.com/aaron-lvrg/homestead/actions/workflows/tests.yml/badge.svg?branch=main" alt="Tests"></a>
</p>

A self-hosted money and life planner for a couple. You plan the month together, see who pays what into the joint account, and do a ten-minute check-in each week. It also keeps track of savings pots, net worth, the food shop, a daily routine and a shared to-do board, and sends reminders to your phones.

It's a single small Node server and Postgres. There's no bank sync, no telemetry and no cloud account. Your data stays on your server.

![Today: key numbers, both routines, to-dos and this month's plan](docs/today.png)

| Monthly budget | Weekly check-in |
| --- | --- |
| ![Monthly budget](docs/budget.png) | ![Weekly check-in](docs/checkin.png) |
| **Savings pots** | **Net worth** |
| ![Savings pots](docs/pots.png) | ![Net worth](docs/networth.png) |

<details>
<summary>More screenshots</summary>

| Insights | Add up prices from any page |
| --- | --- |
| ![Insights: the month in a few sentences, and where the pay goes](docs/insights.png) | ![Add up: three subscriptions picked, with their total in a bar](docs/add-up.png) |
| **Food shop** | **To-dos** |
| ![Food shop](docs/meals.png) | ![To-dos board](docs/todos.png) |
| **First-run welcome** | **Appearance** |
| ![Welcome](docs/welcome.png) | ![Appearance settings](docs/appearance.png) |

**Ask**, answering with a model running at home (Qwen 3 8B in Ollama).

![Ask: a chat panel beside the Food shop page](docs/ask.png)

</details>

*Screenshots use made-up demo data (`scripts/seed-demo.mjs`).*

## What it does

- **Monthly budget**: planned and actual for each of you plus joint, payday to payday if you like, with who pays what into the joint account.
- **Payday**: one list of what to move, and where.
- **Weekly check-in**: ten minutes to log spending and tick off bills. You can import a CSV from your bank.
- **Savings pots**: goals and monthly amounts. Pay bills from a pot, or lock one for surprises.
- **Net worth and debts**: savings, pensions, property and loans over time, and when each debt will be cleared.
- **Insights**: where the pay goes and what changed, in plain sentences.
- **Food shop**: shuffle the week's meals and get one shopping list, sorted by aisle.
- **Home**: a shared to-do board, daily routines with streaks, budget lists and a life planner.
- **Reminders** on your phones, through Web Push or [ntfy](https://ntfy.sh).
- **Ask** (optional): questions about your money and home, answered by [an AI model you choose](docs/ask.md).

It's phone-first, installs as an app and works for one person too. Your browser makes no requests to anyone else. The server asks GitHub once a day for a newer version, which you can turn off (`UPDATE_CHECK=false`).

## Quick start

```bash
curl -O https://raw.githubusercontent.com/aaron-lvrg/homestead/main/docker-compose.example.yml
mv docker-compose.example.yml docker-compose.yml
echo "POSTGRES_PASSWORD=$(openssl rand -hex 16)" > .env
docker compose up -d
```

Open `http://<your-server>:3000`. A short welcome asks for your names, currency, paydays and look, then lets you start empty or explore with sample data (cleared with one button). Everything can be changed later in **Settings**.

**Make your account straight after installing**: until then, whoever opens it first gets it. To build it yourself from this repo, run `docker compose up -d --build`.

## Updating

```bash
docker compose pull
docker compose up -d
```

The database updates itself when the new version starts; there's no migration step. Take a backup first if you like (Settings → Data → Back up now).

Today says when a newer version is out, and **Settings → Data** shows which one you have, with a button to check now.

## Documentation

- [Configuration](docs/configuration.md): every setting, signing in, reverse proxy, phone notifications and health check
- [Backups](docs/backups.md): daily backups, cloud storage, restoring and moving data in
- [API and AI assistants](docs/api.md): REST and MCP, for scripts, dashboards and AI assistants
- [Ask](docs/ask.md): connecting your own AI model
- [Metrics](docs/metrics.md): Prometheus, with example alerts
- [Development](docs/development.md): running it locally, the demo, how it's built and releasing

## Not done (yet)

- Bank sync (Open Banking / Plaid / GoCardless). CSV import is the stopgap.
- More than two people in a household.
- Running under a path (`example.com/budget`) instead of its own address.
- Translations. The text is English only, though currency and dates follow your region.

## Why I built this

I've been developing this idea for the last two years. I wanted one place for the two of us to plan the month, see who pays what, and keep the rest of home life next to it: the food shop, the routine, the to-dos. And I wanted it on our own server, not in someone else's cloud.

If something looks wrong or could be better, please open an issue.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) to report a security problem privately.

## License

Copyright (C) 2026 aaron-lvrg

Homestead is open source under the [GNU Affero General Public License, version 3](LICENSE) (AGPL-3.0). You can run it, change it and share it for free. If you share a changed version, or let other people use one over a network, you have to offer them its source code under the same license.

If you do that, point the **Source code** link in Settings → Data (`SOURCE` in `src/features/settings/system.jsx`) at your version.
