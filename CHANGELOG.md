# Changelog

## Unreleased

## 1.3.2 - 2026-12-28

**Security**
- If you set `AUTH_ALLOWED_EMAILS` and use passwords, please update. Anyone who knew an email on the list could make that person's account before they did. A password account now needs an invite after the first one, even for an email on the list. Google, GitHub and OIDC sign-ins still don't. Check who has an account under **Settings → Data**.
- Changing the password on a private pot or list locks it on every device straight away. Before, a device that already had it open could keep seeing it for up to 12 hours.
- With `AUTH_PROXY_HEADER` set to anything but `Remote-User`, the allowed emails go by that header alone. A made-up `Remote-Email` header could get past them before.
- Browsers and proxies are told not to keep a copy of your figures, and Homestead's pages can't use the camera, microphone or location.
- The limit on wrong passwords is always on. Before, running it without Docker could leave it off.

**Features**
- Changes show up on your other devices by themselves, usually within a second or so. You don't need to refresh to see what the other person has done.
- Forgotten the password for a private pot or list? You can now delete it from the password box. You won't see what was in it.

**Fixes**
- When something didn't save, the message was gone in a blink and you could still be told it had worked. It now stays until you close it, forms stay open with what you typed, and trying again doesn't add things twice.
- With the food shop open on two phones, ticking something on one could untick what the other had just ticked. Ticks made with no signal are now kept, and saved when it's back, as long as the page stays open.
- Importing a bank CSV counts only the spends that saved, and keeps the rest so you can try them again. It also reads dates like Jan 31, 2026, and skips ones that don't exist.
- Starting a new month on two devices at once no longer adds every line twice.
- With a poor signal, one slow save no longer holds up everything after it.

## 1.3.1 - 2026-12-28

Coming from 1.2.1 or older? Back up first (**Settings → Data → Back up now**), because 1.3.0 adds to the database. Its Docker image never came out, so this is the first one with everything in 1.3.0: paying from a pot, one payday list, Transfer separately, the food shop changes and metrics. [Everything that changed](https://github.com/aaron-lvrg/homestead/blob/main/CHANGELOG.md).

**Fixes**
- Building the Docker image for ARM computers, like a Raspberry Pi, no longer gets stuck.

**Self-hosting**
- The README is shorter. Settings, backups, the API, Ask and development each have [their own page](https://github.com/aaron-lvrg/homestead/tree/main/docs).

## 1.3.0 - 2026-12-28

Back up before you update (**Settings → Data → Back up now**): this one adds to the database.

**Changes**
- Pay from a pot: a bill, or a line in Needs or Wants, can be paid from a pot, like subscriptions or the car. Set it under **Paid from** on the bill, or with **Pay from pot** in the ⋯ menu on Monthly budget. You're offered your own pots and joint ones. On payday you're asked to fill the pot, and ticking the bill or logging the spend takes the money back out. Yearly bills are saved up for month by month, so there's enough when they're due.
- Payday on Today opens one list of everywhere to move money to, and what it's for. It replaces the separate to-dos for the joint account and pots, and the payday reminder opens it. Once it's all moved, Today says so for a few days, and you can still open the list to undo something.
- Today only asks you to move your own money into the joint account and pots, not both people's. It knows you by the name on your sign-in, or whose device you say it is in **Settings → Reminders**. Pick someone under **Showing** to see theirs.
- With **Everyone** showing, each name on Monthly budget has that person's colour beside it.
- Lines in Needs and Wants can be set to **Transfer separately**, in the ⋯ menu on Monthly budget. For money you keep apart without needing a savings pot. One of your own, like nails, becomes its own transfer on payday. A joint one, like food, shows how much of your joint transfer is for it.
- The payday reminder comes on your own payday and says how much to move, and where. Before, you both got the same one when the budget month started.
- Putting money into a joint pot remembers who put it in.
- When you're all caught up, To do on Today says so in the middle of the card instead of in one small line.
- Take anything you don't need this week off the shopping list with the bin beside it. It's back next week, or sooner from **removed this week** under the list.
- Paste the shopping list back in: copy it to your notes, put a ✅ next to what you got, then use **Paste** to tick those off in Homestead.

**Self-hosting**
- `GET /metrics` for Prometheus: the last good backup, backups and notifications that failed, Ask's token use, the database and the version. Off until you set `METRICS_TOKEN`, and it never includes your money. `docs/metrics.md` lists them all, with alerts to copy.

**Fixes**
- Paid **On a set date** uses the 25th it shows straight away. Before, it counted as the 1st until you changed the day. **Earlier if it's a weekend** now covers bank holidays too.
- With payday on the 15th, 16th or 17th, or the 1st to 3rd, and set to be early at weekends, some budget months were skipped or repeated.

## 1.2.1 - 2026-12-25

**Fixes**
- Being paid on the last Friday moves back to the working day before when that Friday is Christmas Day or Good Friday, so money you move that day counts towards the right month. Last working day knows about Easter too.

## 1.2.0 - 2026-12-25

**Money**
- Savings pots can have a **Start adding from** date. Until then they stay off the to-do list, unless that month's budget has a line for them.
- Top-ups to confirm count what you've already put in, however you added it, and only ask for the rest.
- Moving money into the joint account has the same **I've moved it** button as pots.

## 1.1.2 - 2026-12-24

**Updates**
- **Check now** in **Settings → Data** looks for a newer version straight away, instead of waiting for the daily check.
- When a check fails, Settings says why: no public release yet, no internet, or too many requests to GitHub. When it works, it says when it last looked.

## 1.1.1 - 2026-12-24

**Look and feel**
- The desktop sidebar has the same arrow as the phone menu, beside Food shop, Monthly budget and Net worth. Press it to see the pages underneath without leaving the page you're on.

## 1.1.0 - 2026-12-24

**Money**
- Put your accounts in your own order by dragging them on **Net worth**, like budget lines. Click a column heading to sort instead, and **Back to your order** to go back. The Savings view only lists what counts there, with a link to the rest.
- Search your bills and your activity. Activity now goes back to the first thing you logged, 50 at a time, instead of three months.
- Insights: month by month shows what you spent, with what you saved on top in green and any overspend in red.

**On phones**
- Sort bills, accounts, activity and past shops by more than the two columns that fit.
- Sub-pages in the menu stay closed until you press the arrow beside them.

**Fixes**
- The top bar is no longer blurred in the installed iPhone app.
- A month planned to the penny no longer says "Over-planned £0.00".
- Long names no longer push amounts off the edge in tables on phones.

**License**
- Homestead is now under the AGPL-3.0 license instead of MIT. Nothing changes if you run it for your own household. If you let other people use a changed version, you have to offer them its source code.
- Settings → Data has a link to the source code.

**For developers**
- Three new API routes: `/api/v1/food-shop` (this week's meals, the shopping list and recent shops), `/api/v1/routine` and `/api/v1/todos`.

## 1.0.0 - 2026-12-23

The first public release.

**Money**
- Monthly budget for one or two people plus joint lines, planned vs actual, with months that can run payday to payday.
- Joint account split, 50/50 or by income, with a "who pays what" breakdown.
- Bills and subscriptions, ticked off in a weekly check-in on the day of your choice (Friday by default).
- Import a bank CSV into the check-in instead of typing spends in. Handles semicolons, decimal commas and day/month order.
- Savings pots with goals (a pot can be password-private), net worth over time with a projection, budget lists (Christmas, a holiday) and a life planner.
- Bills can pay off a loan, mortgage or credit card. Pick the debt under **Pays off**, and ticking the bill lowers what you owe, after interest.
- Balance check: once a month, the check-in and Today ask you to check every account and pot against the bank. You can skip a month.
- Net worth switches between **Savings** and **Everything**, which adds pensions, property, vehicles, loans and mortgages. "How it's worked out" explains the figure.
- Correct a balance: open an account, or press the pencil on a debt, and say whether the old figure was wrong or the balance changed. **Past balances** lets you fix or delete older ones.
- Debts page: what you owe over time and when each debt will be cleared.
- Monthly budget has Plan and Joint account tabs, to show how the joint account changes through the month.
- Insights: where the pay goes, what changed since last month in plain sentences, and your biggest costs. The Year tab looks back over the whole year.
- Link a savings line in the budget to a pot, and the pot takes its monthly top-up from it.
- Interest rates on pots and accounts count towards goal dates and the net worth projection. Loans and mortgages can have a monthly payment, which stops when they're cleared.
- Bills can repeat weekly, monthly, every 2, 3 or 6 months, or yearly.
- Add up: click any price, or **Add up** at the top, and a bar totals the ones you pick. It works on budgets, bills, the check-in, activity, pots, net worth, debts, lists and Insights.
- On a computer, Income, Needs, Wants and Savings each have their own box, and budget lines read as plain figures until you point at or click one.
- Drag a budget line by its grip and the others slide out of the way. Lines can move between Needs and Wants too, by dragging or from the ⋯ menu, with Undo.

**Home**
- Today: your routine, to-dos, the month's plan, key numbers and recent activity on one page. Choose what shows on each device.
- Routine: a daily baseline and weekly goals for each of you, with streaks and a year heatmap.
- To-dos: a shared board (To do, Doing, Done), also shown on Today.
- Activity: your latest five spends, bills and top-ups on Today, with a page for all of it.
- Food shop: shuffle the week's meals and get one merged shopping list, sorted by aisle. **Next week** picks new meals and clears the list, with Undo.
- Finish shop: when you've paid, type in the total and it goes into your weekly groceries spending. **Past shops** keeps each one with its meals and what you bought, and gives your average weekly shop without the top-ups. If the same amount is already logged, or turns up in a bank CSV, it isn't counted twice.

**Ask**
- Meet Stead, who answers questions about your money, food shop, routine, to-dos, goals and lists using an AI model you choose: one running at home (Ollama, LM Studio) or a paid service. It opens in a panel beside whatever page you're on, or as its own page on phones. Each answer lists what it looked up. Your last 20 chats are kept in that browser, so you can pick one up again. You can give it another name. It can't change anything, and it's off until you set it up in **Settings → Data**.

**Reminders**
- Phone notifications (Web Push), or [ntfy](https://ntfy.sh) if you prefer. Each of you chooses your own in **Settings → Reminders**.
- Check-in day, payday, an evening routine nudge, one morning message with to-dos and bills that are due, and a warning if backups stop working.
- ntfy only gets joint to-dos and bills, without amounts.

**Making it yours**
- A short welcome on first run: names, currency, paydays and look, then start empty or explore with sample data (cleared with one button).
- Any currency and number/date format. UK extras (ISA allowances, April tax year, bank holidays) can be switched off.
- Light, dark or match the device, nine accent colours, high contrast and compact options, chosen per device.
- Hide every amount with the **Hide** button (the eye on phones).
- Phone-first, and installs as an app.

**Sign-in and backups**
- The first person to open Homestead makes an account and invites the other. Email and password, Google, GitHub, any OpenID Connect provider, or a forward-auth header.
- Daily backups, which can be encrypted and sent to Cloudflare R2 or any S3-compatible storage. **Settings → Data** shows the last one and can make one now, and Today warns you if they stop.
- Download everything as a file, and restore from one.

**For developers**
- Public API at `/api/v1` with an OpenAPI spec, and an MCP endpoint at `/api/mcp` for AI assistants. Keys can be read-only or read and write, and can expire.

**Self-hosting**
- One Node server and Postgres. Docker image for amd64 and arm64 on GHCR, which doesn't run as root.
- No telemetry. The only outside request it makes on its own is a daily check for a newer version, which `UPDATE_CHECK=false` turns off.
- The database updates itself on start, so upgrading is `docker compose pull && docker compose up -d`.
