# Changelog

## Unreleased

The app is now called **Homestead** (it was Life Budget), with a new logo and a redesign of every page.

**Before you update**
- If sign-in is on and only one of you has an account, the other now needs an invite link from **Settings → Data**. Before, anyone who could reach the app could take the second account.
- An install with no sign-in stays that way until someone makes an account. Once accounts exist, emptying `AUTH_SECRET` no longer turns sign-in off. Use `AUTH_DISABLED=true`.
- The backup container has changed. If you have your own copy of the compose file, copy the new `backup` service into it.
- **Savings** net worth no longer counts pensions, property or loans, unless you set **Count in net worth** to Yes on one.

**Money**
- Bills can pay off a loan, mortgage or credit card. Pick the debt under **Pays off**, and ticking the bill lowers what you owe, after interest.
- Balance check: once a month, the check-in and Today ask you to check every account and pot against the bank. You can skip a month.
- Net worth switches between **Savings** and **Everything**, which adds pensions, property, vehicles, loans and mortgages. "How it's worked out" explains the figure.
- Correct a balance: open an account, or press the pencil on a debt, and say whether the old figure was wrong or the balance changed. **Past balances** lets you fix or delete older ones.
- Debts page: what you owe over time and when each debt will be cleared.
- Monthly budget has Plan and Joint account tabs, to show how the joint account changes through the month.
- Insights is a new page: where the pay goes, what changed since last month in plain sentences, and your biggest costs. Year in review is now its Year tab.
- Link a savings line in the budget to a pot, and the pot takes its monthly top-up from it.
- Interest rates on pots and accounts count towards goal dates and the net worth projection. Loans and mortgages can have a monthly payment, which stops when they're cleared.
- Bills can repeat every 2 or 6 months too.
- Add up: click any price, or **Add up** at the top, and a bar totals the ones you pick. It works on budgets, bills, the check-in, activity, pots, net worth, debts, lists and Insights.
- On a computer, Income, Needs, Wants and Savings each have their own box, and budget lines read as plain figures until you point at or click one.
- The weekly check-in goes bills, spending, then the balance check. Bills you tick stay in the list, greyed out, until next week.
- Drag a budget line by its grip and the others slide out of the way. Lines can move between Needs and Wants too, by dragging or from the ⋯ menu, with Undo.

**Home**
- To-dos: a shared board (To do, Doing, Done), also shown on Today.
- Activity: your latest five spends, bills and top-ups on Today, with a page for all of it.
- Today puts To do straight after your routine on phones, and beside the month's plan on a computer, with Activity across the full width underneath.
- Finish shop: when you've paid, type in the total and it goes into your weekly groceries spending. **Past shops** keeps each one with its meals and what you bought, and gives your average weekly shop without the top-ups. If the same amount is already logged, or turns up in a bank CSV, it isn't counted twice.
- Food shop: **Next week** picks new meals and clears the list, with Undo.
- Routine on Today is now a row of circles, one per daily habit. Up to six fit on one line, and more split into even rows. Tap the name above them to see everything, weekly goals included. On a computer it starts opened.
- Routine: a year heatmap for each person. A streak now counts any day with something ticked, not only full days.

**Ask**
- Meet Stead, who answers questions about your money, food shop, routine, to-dos, goals and lists using an AI model you choose: one running at home (Ollama, LM Studio) or a paid service. It opens in a panel beside whatever page you're on, or as its own page on phones. Each answer lists what it looked up. Your last 20 chats are kept in that browser, so you can pick one up again. You can give it another name. It can't change anything, and it's off until you set it up in **Settings → Data**.

**Reminders**
- Each of you now chooses your own reminders in **Settings → Reminders**. What you'd already turned on or off stays that way for both of you until one of you changes it.
- New: one morning message with to-dos that are due and bills due tomorrow. Both start off, so turn on the ones you want.
- New: a reminder if backups stop working. This one starts on.
- ntfy only gets joint to-dos and bills, without amounts.
- If a phone can't be reached, the reminder is tried again every few minutes that day.

**Look and feel**
- One design in quiet greys with nine accent colours to pick from, light or dark, with high contrast and compact options. It replaces the old styles, fonts and accent colours.
- The menu is grouped into Home, Money and Grow, on phones too.
- Hide every amount with the **Hide** button (the eye on phones), and choose what shows on Today for each device.

**Sign-in and backups**
- New installs ask for sign-in. The first person to open Homestead makes an account and invites the other.
- Change your password in Settings, or reset a forgotten one on the server with `node reset-password.js <email>`.
- Backups can be encrypted and sent to Cloudflare R2 or any S3-compatible storage. **Settings → Data** shows the last one and can make one now, and Today warns you if they stop.
- API keys can expire. They're in a table with their scope and dates, and connecting an AI assistant has its own section in **Settings → Data**.
- Homestead tells you when a newer version is out, and this page shows what changed. Turn the check off with `UPDATE_CHECK=false`.

**For developers**
- Public API at `/api/v1` with an OpenAPI spec, and an MCP endpoint at `/api/mcp` for AI assistants. Make read-only or read and write keys in Settings.

**Self-hosting**
- Homestead no longer runs as root in its container, stops cleanly, and waits for the database when the server starts up.
- The download is almost half the size, and pages load faster the second time.
- Other websites can't change anything in Homestead or show it inside a frame. This matters most if you've turned sign-in off.

**Fixed**
- Restoring a large backup file no longer garbles the odd £ sign, accent or emoji.
- Homestead keeps running when the database restarts.
- Phones no longer get the same reminder every five minutes while ntfy can't be reached.
- Check-in and payday reminders reach ntfy. Their emoji used to stop them being sent, though the test message worked.
- Two people can't both make the first account by pressing the button together.
- Restoring a backup works when a budget line is linked to a pot.
- Ticking a bill again just after unticking it no longer fails.
- Shuffling the week's meals no longer unticks the shopping list or removes one-off items.
- Green, amber and red text is dark enough to read in light mode.

## 1.0.0

The first public release.

**Money**
- Monthly budget for one or two people plus joint lines, planned vs actual, with months that can run payday to payday.
- Joint account split, 50/50 or by income, with a "who pays what" breakdown.
- Bills and subscriptions, ticked off in a weekly check-in on the day of your choice (Friday by default).
- Import a bank CSV into the check-in instead of typing spends in. Handles semicolons, decimal commas and day/month order.
- Savings pots with goals (a pot can be password-private), net worth over time with a projection, budget lists, a life planner and a year in review.

**Life**
- Today: the month's money to-dos, bills coming up, key numbers and both of your daily routines on one page.
- Routine: a daily baseline and weekly goals each, with streaks. Food shop with merged shopping lists.
- Reminders as phone notifications (Web Push) or through ntfy.

**Making it yours**
- A short welcome on first run: names, currency, paydays and look, then start empty or explore with sample data (cleared with one button).
- Any currency and number/date format. UK extras (ISA allowances, April tax year, bank holidays) can be switched off.
- Appearance per device: light/dark/system, three styles, ten font pairings (including monospace and Atkinson Hyperlegible), corners, comfy or compact density, flat or soft depth, monotone menu and eight accent colours.
- Settings in tabs, and phone-first layouts throughout.

**Self-hosting**
- One Node server and Postgres. Docker image for amd64 and arm64 on GHCR.
- Optional sign-in, off by default: email and password, Google, GitHub, any OIDC provider, or a forward-auth header.
- Backups: nightly `pg_dump` in the compose file, plus download and restore from Settings.
- `GET /api/health` and a Docker HEALTHCHECK. Fonts are bundled; the app makes no outside requests and has no telemetry.
- The database updates itself on start, so upgrading is `docker compose pull && docker compose up -d`.
