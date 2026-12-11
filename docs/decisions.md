# Decisions

The decisions that actually shaped the codebase, roughly in the order they were made. A longer running log, with smaller calls, was kept in a tracker doc during the build. Decision 1 is the one I reversed.

## Decision 1: Database: MongoDB first, then Postgres

- **Chose:** MongoDB (Atlas for deployment; locally a single-node replica set, since transactions need one), with Mongoose. This was the "MERN" stack I started with.
- **Rejected:** Postgres from day one; a standalone `mongod` (no transactions).
- **Why:** it was the stack I was fastest in, and multi-document transactions covered the two hard rules, atomic transfers and no-negative checks.
- **Later reversed:** after module 6 (2026-12-08) I moved to **Postgres on Supabase, with Drizzle**, in three reviewable steps (commits `18f0ef0`, `67c17a3`, `efdea20`). The API tests had to stay green at every step. What changed my mind:
  - **Integrity was all in application code.** Append-only was a Mongoose plugin, "SKU can't change" was a check in a route, and uniqueness relied on indexes I had to remember. Any script, or anyone in a database GUI, could still rewrite the ledger. In Postgres these became triggers, CHECKs and foreign keys that hold for every writer.
  - **Concurrency.** The per-item lock in Mongo was a fake write (bumping a counter) to force write conflicts. Postgres has real row locks (`SELECT … FOR UPDATE`).
  - **Deployment.** A free managed Postgres plus a free Render web service was simpler than Atlas, and realtime moved from change streams (which need a replica set) to `LISTEN/NOTIFY`.
  - **Cost:** roughly a session of rewriting the data layer. The client didn't change, because the API contract stayed the same.

## Decision 2: Supabase as a database only; our own auth and realtime

- **Chose:** our own JWT auth, our own Socket.IO realtime fed by Postgres triggers, all access through the Express API. Row-level security is on with *no* policies, so Supabase's auto-generated Data API can't read anything.
- **Rejected:** Supabase Auth, the Supabase Data API from the browser, Supabase Realtime.
- **Why:** goal 1 says permissions must be enforced on the server. With one API enforcing everything, there's one place to read and test the rules, rather than half in Postgres policies and half in the API. It also meant the client didn't change during the database switch.

## Decision 3: The ledger: one row per movement, stock always derived, append-only in the database

- **Chose:** `stock_movements` is the only record of stock. A transfer is **one row with two effects** (−q at the source, +q at the destination), expanded by the `stock_effects` view. On-hand is always `SUM(delta)` over that view. Database triggers refuse `UPDATE`, `DELETE` and `TRUNCATE` on the ledger and on item history.
- **Rejected:** a stored on-hand balance; a transfer as two linked rows; append-only enforced only by the API.
- **Why:** the brief's core complaint is numbers that drift from what actually happened. A single transfer row can't be half-recorded, which is exactly the "logged at the sending end but never at the receiving end" failure the brief describes. A stored balance would be a second source of truth. The cost is that reads sum the ledger every time; `schema.md` explains when that stops being fine and what replaces it.

## Decision 4: Concurrency: lock the item row; no movement may take a location below zero

- **Chose:** every movement, item edit and alert dismissal starts by locking that item's row (`SELECT 1 … FOR UPDATE`). Then the service reads the stock and checks it. The no-negative rule applies to **every** kind of movement, not just transfers.
- **Rejected:**
  - relying on the transaction's normal isolation alone;
  - SERIALIZABLE isolation with retries;
  - checking only transfers, as the brief literally states.
- **Why:** without the lock, 12 parallel issues of 1 unit against 5 in stock ended at **−7**. Each transaction read "5 available" before any of the others had committed. With the lock, exactly 5 succeed, and a test fires them simultaneously to prove it. Locking only the one item keeps unrelated items fully parallel. Applying the rule to issues too is plain sense: you can't issue stock you don't have, and one rule everywhere is easier to reason about.

## Decision 5: Low-stock alerts computed, not stored; only the dismissal is stored

- **Chose:** whether an item is "low" is computed from the ledger on every request. Only the dismissal (who, when) is stored, on the item row. Any write that leaves stock **above** the reorder level clears the dismissal in the same transaction. That is how goal 10's "rises above, then falls back, the alert reappears" works. Lowering the reorder level below current stock also clears it. Archived items have no alerts. Alerts are sorted by most urgent first (on hand ÷ reorder level), not by units short.
- **Rejected:**
  - an `alerts` table kept in step with movements;
  - working out "has it risen since the dismissal?" by replaying ledger history at read time.
- **Why:** a computed alert can never be stale. The re-arm rule sits beside the only writes that can trigger it, under the same lock. Replaying history would also need the reorder level *as it was* at each point, which isn't stored. On sorting: 1 left of 5 is more urgent than 90 left of 100, even though the second is more units short.

## Decision 6: Realtime from database notifications, and clients refetch rather than patch

- **Chose:** table triggers call `pg_notify`. The API listens and pushes a Socket.IO event, and each client refetches the views affected by that kind of change. After a reconnect, a client refetches everything.
- **Rejected:** emitting events from the route handlers; polling; patching client state from event payloads.
- **Why:** a trigger catches every change, including seed scripts and edits made in the Supabase dashboard. NOTIFY is transactional, so a rolled-back change is never announced. Refetching means one code path for loading and syncing, so the screen always matches the server. CSV imports switch the per-row triggers off and send **one** summary notification. Otherwise a 1,000-row import would trigger 1,000 refetches on every open screen and exhaust the connection pool (migration `0003`).

## Decision 7: CSV import: validate every row, import the valid ones in one transaction

- **Chose:**
  - every row is validated up front, and every reason it fails is collected;
  - all valid rows are inserted in **one** transaction with set-based statements;
  - anything that can change between the check and the insert (SKU taken, item archived, category deleted) is re-checked inside that transaction, and becomes a failed row instead of an error;
  - the report gives each failed row's spreadsheet line number;
  - a file that can't be read at all (bad header, over 5,000 rows or 2 MB) is a 400.

  The export is long format (one row per item per location), with spreadsheet-formula cells neutralised.
- **Rejected:** one transaction per row; rejecting the whole file over one bad row; a CSV library with multipart upload; one column per location in the export.
- **Why:** the brief requires valid rows to import despite bad ones. Row by row at ~250 ms per database round trip would take minutes for 1,000 rows. Long format keeps one shape however many locations exist, and matches the receipts import's columns. Neutralising cells stops an item name like `=HYPERLINK(…)` from running as a formula when someone opens the file in Excel.

## Decision 8: Item history written from the first item module, in the same transaction

- **Chose:** item create, edit, archive and restore have written `item_events` since module 2, in the same transaction as the change itself. The timeline module (goal 9) only had to display them. Each field change stores old and new values, including the category *name* as it was, plus who made it.
- **Rejected:** waiting until the timeline module to start recording history.
- **Why:** history can't be reconstructed later. Every edit made between modules 2 and 5 would have been lost. Snapshotting the category name means renaming a category later doesn't rewrite what the history says happened.

## Smaller calls worth knowing

- **SKU can't be changed** after creation (database trigger): imports and shelf labels refer to it.
- **Staff transfer out of a location they're assigned to**, into any location. The brief says staff record transfers "only at the locations they are assigned to", but a transfer touches two locations, so I had to pick which one counts. I chose the source, because the person sending the goods is the one who records the move. A staff member can't pull stock out of a location they don't work at (403), but they can send stock to one. Requiring assignment at both ends would block ordinary warehouse-to-shop transfers, since warehouse staff are rarely assigned to the shops they supply. The check is `canActAt(user, location)` in `stockService.js`, and `ledger.test.js` tests it.
- **Whole-number quantities only:** no floating-point drift in ledger sums. Items measured in kg or litres count in whole units.
- **Public sign-up creates staff with no locations:** nobody can make themselves a manager, and a manager decides where they can act.
- **Dashboard sums are grouped by unit** ("70 pack · 62 kg"), and "today" and "this week" use the business time zone (`APP_TIMEZONE`, default Asia/Kolkata), not the server clock, because Render runs in UTC.
- **Deployment: one Supabase project, one schema per use** (`inventory`, `inventory_dev`, `inventory_test`). I had planned separate dev and production projects; one project is simpler, and the schemas never touch each other.
