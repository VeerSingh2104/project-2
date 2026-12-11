# Submission

## Links

- **GitHub repository:** https://github.com/VeerSingh2104/project-2
- **Live application:** https://inventory-stock-control-five.vercel.app

## Notes for the reviewer

- **First load.** The API runs on Render's free tier, which sleeps after 15 minutes idle. An uptime monitor pings it every 5 minutes, so it should already be awake. If it isn't, the first request can take up to a minute, and after that it's normal.
- **Speed.** The database (Supabase, Sydney) and the API (Render, Singapore) are in different regions, so each action takes a fraction of a second longer than it would in one region. It's a known trade-off, explained in `docs/architecture.md`.
- **The demo history is all from one day.** The seed records every movement through the same code the app uses, and the ledger is append-only, so nothing could be back-dated. As a result all demo activity sits on the day the data was last reset (11 Dec 2026): the dashboard's 8-week chart shows one busy week, and from the next day "movements today" stays at 0 until someone records something.
- **Try the role difference.** Sign in as the manager and as a staff member side by side, in a private window. Staff see only the actions they're allowed, and the server refuses the rest even if called directly. Changes appear in the other window live, with a notification.
- **Feel free to record movements, import and archive.** The ledger and history can't be edited or deleted, by design, so whatever you do stays on the item's record.
- New sign-ups become staff with no locations, so they can look around but can't record movements until a manager assigns them.
- **Security and testing.** `docs/security.md` lists every security control, where it lives and how it was checked. It also gives the results of a full check of the live site: the API test suite, every page in a browser, the brief's rules through the API alone, and a stress test.

## Demo credentials

| Role | Email | Password | Can act at |
|------|-------|----------|-----------|
| Inventory manager | manager@demo.com | Manager123! | every location |
| Warehouse staff | staff@demo.com | Staff123! | WH-N63 (Noida Central Warehouse), SHOP-S18 (Sector 18 Store) |
| Warehouse staff | priya@demo.com | Staff123! | SHOP-S18 |
| Warehouse staff | arjun@demo.com | Staff123! | SITE-150, WH-GN |

The sign-in page also has **Demo manager** and **Demo staff** buttons that sign in as the first two accounts in one click.

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | React 19, Vite, Tailwind 4 with DaisyUI, Motion, lucide icons, sonner toasts, Socket.IO client | Fastest for me. DaisyUI gives one theme file (light and dark) on top of Tailwind. |
| Backend | Node 20, Express 5, zod validation, JWT auth, Socket.IO, Drizzle ORM + postgres.js; 128 API tests (node:test + supertest) against a real Postgres | Small, explicit. Every rule lives in a service inside one transaction, and the tests hit the real database, not mocks. |
| Database | PostgreSQL 17 on Supabase, hand-written SQL migrations | Rules that must hold for any writer live in the database: append-only ledger and history (triggers), CHECKs, foreign keys, row locks. Started on MongoDB and switched; see `docs/decisions.md`, decision 1. |
| Hosting | Vercel (client), Render (API, `render.yaml`), Supabase (database), UptimeRobot (keep-awake) | The free-tier combination the brief suggests. Secrets live only in the host dashboards. |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Email and password, manager and staff roles. Every rule is checked on the server, with tests calling the API directly as staff. Extras: public sign-up (always staff, no locations), password change (older tokens refused), login rate limits. |
| 2 | Items | Done | SKU (can't change after creation), name, description, unit, reorder level, category from a manager-maintained list. Edit, archive and restore. Archived items leave day-to-day lists and refuse movements; their history stays. |
| 3 | Stock movements | Done | Receipt, issue, transfer (source and destination), adjustment. Quantity, location and who recorded it. The item page shows the full history in order, with a running total. |
| 4 | The stock ledger | Done | Append-only, enforced by database triggers. On-hand is always a sum, never stored. A transfer is one row, so it's atomic by construction. No movement of any kind may take a location below zero, safe under concurrent requests (tested). Adjustments without a reason are refused by the API and by a database CHECK. |
| 5 | Location assignment | Done | Many-to-many; only managers change assignments. Staff act only at their locations (for transfers, the source). Managers act everywhere. |
| 6 | Finding items | Done | One SQL query on the server: name/SKU search; category, location ("has stock there"), archived and at-or-below-reorder filters; sort by name, on hand or reorder level; pagination with total count. State lives in the URL. |
| 7 | Bulk import and export | Done | Items and receipts from CSV. A per-row report gives the spreadsheet line and every reason it failed; valid rows still import, in one transaction. Templates on the page. Stock-position export as CSV (one row per item per location). |
| 8 | Dashboard | Done | The four headline numbers, on hand by category and by location (grouped by unit, since packs and kg don't add up), and receipts and issues per week for 8 weeks, as a chart with a table view. "Today" and "this week" use the business time zone. |
| 9 | History you cannot rewrite | Done | Creation, every field change with old and new value and who made it, archive and restore, and notes, all in one timeline. Database triggers refuse edits and deletes for everyone, managers included. |
| 10 | Low-stock alerts | Done | Based on the total across all locations. Alerts page plus a nav count badge, updated live. Managers dismiss (with Undo). Once stock rises above the level, the next fall brings the alert back. |

Beyond the brief: live updates and notifications across users (Socket.IO from Postgres notifications), dark mode, a landing page, sign-up and password change. No stretch ideas were built.

## How much time did you actually spend?

About 18 hours, over five sessions from 7 to 11 December. That's more than the 12-hour budget, and I believe it. Most of the extra went on two things, switching from MongoDB to Postgres halfway through (roughly one whole session), and the extras I chose to build, like live updates, dark mode and the UI redesign. The breakdown per session is in `docs/plan.md`.

## What would you do next, with another 12 hours?

1. **A stock balance cache**: a per-item, per-location balance table kept in step by a trigger in the same transaction as each ledger insert, so the list, dashboard and alerts stop re-summing the whole ledger. The ledger stays the source of truth. This is the first thing that breaks at 100x (`docs/schema.md`).
2. **Browser tests in CI.** Turn the scripted click-throughs used during development into a committed Playwright suite, and run it alongside the API tests in GitHub Actions on every push.
3. **Trigram search** (`pg_trgm`) so name/SKU search uses an index.
4. **Smaller client bundle**: split routes so the landing page doesn't load the chart and import code (the build warns at ~500 KB).
5. **Reorder suggestions** (the stretch idea that builds most directly on what exists): average daily issues over the last N weeks, times lead time, minus on hand.
6. **Move the database to Singapore**, next to the API.

## What are you least happy with in this codebase, and why?

- **There are no automated tests for the UI.** The API has 128 tests that run against a real database and I trust those. The screens, though I only checked with click-through scripts that I ran by hand and those scripts are not in the repo. They caught real bugs that lint and the build missed, the Locations page crashed when you opened its dialog and the item form's Save button did nothing if you clicked it before the categories had loaded. That told me the UI needed a proper test suite from the first module. I never built one.
- **Every stock number is worked out from scratch on each request.** On-hand is always the sum of the ledger, which is what the brief asks for, and it's correct. But the item list, the dashboard and the alerts all re-add the whole ledger each time. That's fine with the demo data and would be the first thing to fall over with real volume. I know the fix (a balance table kept up to date in the same transaction, explained in `docs/schema.md`), but I didn't get to it.
- **I deployed at the very end.** The problems that only show up on real hosting cost me time on the last day, when they would have been cheap to find on day one: which Supabase connection string Render can actually use, a header the browser hid across domains, and having the API and the database in different regions. Next time I'd deploy an empty skeleton first.
- **The history shows a rewrite.** I started on MongoDB, then moved to Postgres after the sixth module, because the database itself could then enforce the rules I cared about most (append-only history, no negative stock). I still think the switch was right. But if I had thought it through properly at the start, I would have saved a whole session.
