# Inventory & Stock Control

Take-home assignment: the brief is `README.md` (goals 1–10), the hand-in is `SUBMISSION.md`.
Built one module at a time. After each module: verify, commit, then stop for review before the next.

## Layout

- `project/server`: Express 5 API on Node 20, Drizzle ORM + postgres.js, zod, JWT, Socket.IO.
- `project/client`: React 19 + Vite, Tailwind with DaisyUI, Motion, lucide icons. Oxlint, no tests.
- `docs/`: decisions, schema, architecture, plan, AI prompts (to fill in for the submission).
- Ignore any `project-2` folder outside this repo: it's an old copy.

## Commands

| What | Where | Command |
| --- | --- | --- |
| API with reload (port 4000) | project/server | `npm run dev` |
| Client (port 5173, proxies /api) | project/client | `npm run dev` |
| All API tests | project/server | `npm test` |
| One test file | project/server | `npm test -- tests/alerts.test.js` |
| Apply migrations by hand | project/server | `npm run db:migrate` (the server also runs them at startup) |
| Demo data (wipes catalogue and stock) | project/server | `npm run seed:demo -- --reset` |
| Lint and build the client | project/client | `npm run lint`, `npm run build` |
| Migrate / seed production | project/server | `npm run prod:migrate`, `npm run prod:seed -- --reset` (same project as dev, schema `inventory`, via `src/scripts/production.js`) |

## Deployment

- API on Render (`render.yaml` at the repo root, Singapore, free tier), client on Vercel (`project/client/vercel.json`, root directory `project/client`, `VITE_API_URL` = the Render URL), database in the one Supabase project (Sydney, ap-southeast-2: Render has no Sydney region).
- Render's `CORS_ORIGIN` must list the Vercel URL. `/api/health` is Render's liveness check; `/api/health/db` is for the uptime pinger and keeps the free Supabase project from pausing.

## Database

- Postgres on Supabase, used as the database only: auth is our own JWT, realtime is our own Socket.IO.
- Connect through the session pooler (IPv4; supports transactions and LISTEN). Not the transaction pooler.
- `DATABASE_URL` lives in `project/server/.env`. The user pastes it there; never ask for it in chat, never print it.
- One Supabase project holds everything, one schema per use (`DB_SCHEMA`): `inventory` is the live site, `inventory_dev` is local development (set in `.env`), and tests drop and rebuild `inventory_test` (`tests/helpers.js` refuses any schema not ending in `_test`). Never point local work at `inventory`.
- The live API and local work share the pooler's ~15 connections: keep local `DB_POOL_MAX` at 3.
- The schema is hand-written SQL in `src/db/migrations/NNNN_name.sql`. Never edit an applied migration: add the next number. `src/db/schema.js` mirrors it for Drizzle.
- Rules the database enforces, so don't re-implement or work around them:
  - unique keys;
  - foreign keys;
  - movement CHECKs;
  - the SKU can't change;
  - `stock_movements` and `item_events` are append-only, with UPDATE, DELETE and TRUNCATE refused;
  - RLS is on with no policies.
- Stock is never stored. It is always a `SUM(delta)` over the `stock_effects` view.
- Concurrency: every movement, item edit and alert dismissal locks the item row first (`findItem(id, tx, { lock: true })`).
- Realtime: triggers `pg_notify` on `<schema>_changes`, and `src/realtime/changeFeed.js` turns that into Socket.IO events. On the client, `src/realtime/syncBus.js` maps each collection to the API paths that refetch. Add a new API path there.
- Bulk writes (CSV imports, `src/services/importService.js`) run `set_config('app.bulk_import', 'on', true)` so the per-row triggers stay silent (migration 0003), then send one `bulk_import` NOTIFY that the change feed turns into a single event. Any new bulk write should do the same, or it floods the pool with per-row lookups.
- CSV imports: a file that can't be read at all is a 400; otherwise always 200 with a per-row report (`line` = spreadsheet line), valid rows imported in one transaction, and anything that can change between check and insert is re-checked inside it and becomes a failed row.
- Calendar logic (dashboard "today", "this week") uses `env.timeZone` (`APP_TIMEZONE`, default Asia/Kolkata) inside SQL, never the server clock: Render runs in UTC.
- Quantities are never added across units (box, kg, each…) except where the brief demands one number, and then the UI says so.
- The free tier allows ~15 pooler connections in total. Don't run the seed and the full test suite at the same time.
- The project is far away (~300 ms per query from the dev machine) and the link sometimes stalls past the 8 s statement timeout. A seed that dies that way is rerun with `--reset`; never run two seeds at once. The full suite takes 10+ minutes. Run single files while working, and the full suite in the background before committing.

## Gotchas

- Drizzle prints columns unqualified inside `sql\`\`` select lists: alias tables explicitly in raw SQL.
- Drizzle's `.for('update', { of })` writes a schema-qualified name that Postgres rejects. Use a separate `SELECT 1 … FOR UPDATE`.
- Postgres error codes map to HTTP in `src/middleware/error.js`: 23505 and 23503 give 409; 23514 and 22P02 give 400.
- Never do string replaces with `$` in the replacement, in JS or in the shell: `$$`, `` $` `` and `$'` are special. Use an editor tool.
- Ids are uuids. Validate them with `id` from `src/utils/schemas.js`.

## Conventions

- Routes parse with zod (`parse()`, giving a 400 with field errors), check the role, call a service, and shape the response. Business rules live in `src/services/*`, inside transactions.
- Item writes and their `item_events` entry go in the same transaction.
- The UI hides what a role can't do; the server enforces it. Every rule must hold through the API alone.
- Comments explain why, not what.
- The client fetches with `useApi(path)`, which also refetches on realtime sync.
- Light and dark themes (`stock`, `stock-dark` in `index.css`; `src/theme.js`). Use theme colours, never fixed hex.
- The "warehouse floor" look:
  - **Palette:** concrete greys and graphite. The sidebar is graphite "racking" (`bg-rack`) in both themes. Panels are raised with `shadow-panel`; hover and pop-overs use `shadow-lift`.
  - **Safety yellow** (`warning`) means caution or low stock and nothing else. As text it is `text-warning-ink`, because `text-warning` is too faint on white.
  - **Stock in and out:** `text-in-ink` and `text-out-ink`, matching the chart's `var(--viz-1)` and `var(--viz-2)`.
  - **Type:** one family, Archivo. `font-display` for headings and big numbers, `font-code` for SKUs and CSV names (never monospace), `num` for quantities.
  - **Location codes:** always `<BinLabel code=…/>`.
  - **Copy:** sentence case. No all-caps labels, no " · " joins.
  - **Hazard tape** (`hazard-tape`) marks the one thing needing action: the low-stock tile and panel, and the landing page's call to action.
  - **Motion:** use the helpers in `src/components/motion.jsx` (`Stagger`/`StaggerItem`, `Reveal`, `AnimatedNumber` with `countUp`, `GrowBar`), plus `Skeleton` / `Table loading` for loading states. Keep it short and eased out (`ease` in `motionPresets.js`). Only count up a number once its real data is in. Everything must respect reduced motion.

## Git

- Never commit `.env`. Stage paths explicitly; no `git add -A`.
- Commit when a module or step is verified. The user pushes; don't push or force-push.
