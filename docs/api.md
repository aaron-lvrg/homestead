[← Homestead](../README.md)

# API and AI assistants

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
