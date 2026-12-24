# Contributing

Bug reports and ideas are welcome, as issues. Pull requests can't be merged just yet: Homestead needs a short contributor agreement first, and there isn't one so far. Open an issue before writing any code.

If you're changing your own copy, this is how things are done here:

1. Set it up as in [Development](README.md#development).
2. Money and date rules live in `shared/`, with tests in `tests/`. Change a rule, change its test.
3. The look and wording follow [DESIGN.md](DESIGN.md).
4. A new column is a new `ALTER TABLE … ADD COLUMN IF NOT EXISTS` line in `server/schema.js`. It runs on every start, on every install, so it has to be safe to repeat and must never drop anything.
5. Run `npm test` and `npm run build`.
6. If people using Homestead would notice the change, add a line under **Unreleased** in `CHANGELOG.md`. It's shown inside the app.

Never put real budget data in an issue, a test or a screenshot. `scripts/seed-demo.mjs` makes some up.
