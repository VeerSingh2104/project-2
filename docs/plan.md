# Plan

## How I split the work

I read the brief, then split it into **nine modules**, each ending in something I could test and commit:

| # | Module | Goals |
|---|---|---|
| 1 | Accounts and roles (JWT, manager/staff, server-side checks) | 1 |
| 2 | Categories, locations, items, staff-to-location assignment; item history recorded from the start | 2, 5 |
| 3 | The stock ledger: receipts, issues, transfers, adjustments, no-negative rule | 3, 4 |
| 4 | The item list: search, filters, sort, pagination on the server | 6 |
| 5 | Item timeline and notes | 9 |
| 6 | Low-stock alerts with the re-arm rule | 10 |
| 7 | Dashboard | 8 |
| 8 | CSV import and export | 7 |
| 9 | Seed data, deployment, docs | hosting, submission |

The rule I kept throughout: **finish one module, verify it, commit it, then stop and review** before starting the next. Each module's server part and UI part are separate commits, so the history shows the API landing before the screen that uses it.

## The sessions, as they actually happened

| Session | Date | What got done |
|---|---|---|
| 1 | 7 Dec | Read the brief, made the module plan and a progress tracker. Modules 1 and 2 (server and UI scaffolds, auth, catalogue, assignments). |
| 2 | 8 Dec | Modules 3–6: ledger, item list, timeline, alerts. Extras in between: restyle with DaisyUI and Motion, a demo seed (a building-supplies business in Noida), landing page, sign-up, password change, realtime notifications. Then the decision to leave MongoDB, and step 1 of the Postgres move. |
| 3 | 9 Dec | Postgres steps 2–3 (ledger, alerts and realtime on Postgres; MongoDB removed). Module 7 (dashboard) and module 8 (CSV). A full click-through of every page as both roles, which found 7 UI bugs, fixed along with adding dark mode. |
| 4 | 10 Dec | Module 9: deployment (Supabase, Render, Vercel, uptime pinger), the one production-only bug it surfaced, and these docs. Then a full UI redesign (the "warehouse floor" look), followed by a second pass adding depth and motion. |
| 5 | 11 Dec | A full check of the deployed site: API suite, every page as both roles, the brief's rules probed through the API, security probes and a stress test. Added security headers to the website, fixed a dark-mode contrast bug on the Staff page, wrote `docs/security.md`, and checked the submission against the brief. |

## Why this order

- **Auth first**, because every later rule depends on who is acting: "staff only at assigned locations" can't be built or tested without users and roles.
- **The catalogue before the ledger**, because a movement needs an item and a location to point at. Item history was recorded from module 2, before the timeline UI existed, because history can't be reconstructed later.
- **The ledger third.** It is the heart of the brief (goals 3 and 4), and the item list, alerts and dashboard all derive their numbers from it. Getting it right early, including the concurrency test, meant everything later was built on numbers I trusted.
- **List, timeline, alerts, dashboard** then each read from what already existed.
- **CSV last among features**, because imports reuse the item and movement services and their rules. Writing it before those settled would have meant writing the rules twice.
- **Deployment last.** In hindsight that was a mistake; see below.

## Estimated versus actual

The brief budgets about 12 hours. My plan assumed roughly an hour per module, with extra time for the ledger and the deployment.

**Actual: about 18 hours** over five sessions, worked out from my commit times:

| Session | Date | Hours | Mostly on |
|---|---|---|---|
| 1 | 7 Dec | ~2 | Reading the brief, planning, modules 1 and 2 |
| 2 | 8 Dec | ~4.5 | Modules 3 to 6, the extras, starting the Postgres move |
| 3 | 9 Dec | ~5.5 | Finishing the Postgres move, modules 7 and 8, the full click-through and dark mode |
| 4 | 10 Dec | ~4 | Deployment, docs, the UI redesign |
| 5 | 11 Dec | ~2 | Checking the live site, security headers, the security doc, the final submission check |

So I went about 6 hours over the budget, mostly on the database switch and the extras.

Where the estimate was wrong:

- **The database switch was unplanned** and cost about a session. It was the right call (see `decisions.md`, decision 1), but it would have been free if I had chosen Postgres on day one.
- **Tests against a remote database are slow.** The first dev database was in Tokyo, so the full API suite took 10+ minutes, and occasional network stalls produced timeouts that looked like bugs until I traced them with `pg_stat_activity`. Running single test files while working, and the full suite in the background before each commit, kept this manageable.
- **The extras** (realtime, restyle, sign-up, dark mode) were not in the original estimate.
- **Deployment surfaced issues only the real hosts show.** One was a production-only bug: the export's filename was hidden from the browser across origins. Another was choosing the right Supabase connection string, since the direct connection is IPv6-only and Render can't use it.

## What I cut

- **All stretch ideas**: barcode lookup, reorder suggestions, unit conversion, cycle counts, suppliers, email digest, batch tracking, pick lists, labels.
- **Decimal quantities** (whole numbers only) and **per-location reorder levels**.
- **A committed browser test suite.** The UI was verified with scripted click-throughs run during development, but those scripts aren't in the repo or in CI.
- **Code-splitting the client bundle.** It is just over 500 KB and the build warns about it.

## What I'd do differently

**Deploy a skeleton on day one.** Every production surprise (connection strings, CORS, a header hidden across origins, region choice) would have been found in module 1, when it was cheap, instead of at the end.
