[← Homestead](../README.md)

# Development

```bash
npm install
docker run -d --name lb-dev-db -e POSTGRES_USER=budget -e POSTGRES_PASSWORD=budget -e POSTGRES_DB=budget -p 5432:5432 postgres:17-alpine
npm run build && DATABASE_URL=postgres://budget:budget@localhost:5432/budget AUTH_DISABLED=true npm start
npm test                                          # money/date maths, reminders, sign-in checks and more
node scripts/seed-demo.mjs http://localhost:3000  # demo data, only on a test install
```

`npm run dev` runs Vite on its own port and proxies `/api` (see `vite.config.js`).

## The demo

`npm run build:demo` puts a version that needs no server in `dist-demo`: plain files for any static host. Each visitor gets their own sample data, kept in their browser (`localStorage`), and **Reset demo** in the menu starts it again. So does two weeks away, because the sample data is made around today's date. Set the host to answer addresses it doesn't know, like `/budget`, with `index.html`.

To show it to a few people first, set `VITE_DEMO_EMAIL` and `VITE_DEMO_PASSWORD` when you build it. The demo then opens on the sign-in page, and asks search engines to leave it out. This is checked in the browser, and the password can be found in the built files, so use one you don't use anywhere else.

Reminders, backups, real sign-in, private lists and pots, Ask and the API need a server, so they're left out. `src/demo/` answers what the app would ask the server, using the tables in `server/schema.js`.

## How it's built

React 19 + Vite + [HeroUI v3](https://heroui.com) on the front end. `server/` is a plain `node:http` server with one generic REST endpoint per table (`/api/:table`, the app's own, unversioned; scripts should use `/api/v1` in `server/public-api.js`), and the schema is a list of idempotent `CREATE`/`ALTER` statements that run at startup, so upgrades need no migration step. All money and date logic is in `shared/`, used by both the pages and the API. In `src/`, each part of the app has its own folder in `features/`, built from the pieces in `components/` and `hooks/`.

## Releasing

The version is the one in `package.json`. `npm version minor` (or `patch`, `major`) raises it, puts the version and date on the changelog's **Unreleased** section, commits and makes the matching tag; `git push --follow-tags` sends both. It stops if **Unreleased** is empty; run `git checkout package.json package-lock.json` before trying again. GitHub Actions then builds `:1.2.0`, `:1.2` and `:latest` and makes the release that installs look for, with that part of the changelog as its notes. The same changelog is the app's **What's new** page, so write it for the people using Homestead.
