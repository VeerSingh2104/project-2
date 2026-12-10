# Schema

Postgres, in schema `inventory`. The source of truth is the hand-written SQL in `project/server/src/db/migrations/` (`0001_init.sql` is the schema; `0002` and `0003` add change notifications). `src/db/schema.js` mirrors it for Drizzle. All ids are `uuid` (`gen_random_uuid()`), and all times are `timestamptz`.

## Tables

**users**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| email | text | unique; CHECK stored lower-case and trimmed |
| name | text | CHECK non-blank, ≤ 100 |
| password_hash | text | bcrypt |
| role | enum `manager` \| `staff` | |
| active | boolean | default true |
| password_changed_at | timestamptz | tokens issued before it are refused |
| updated_by | uuid → users | who last changed this user (realtime notifications name them) |
| created_at, updated_at | timestamptz | |

**categories**: `id`, `name` (unique case-insensitively via an index on `lower(name)`, ≤ 60), `updated_by → users`, `created_at`, `updated_at`.

**locations**: `id`, `code` (unique; CHECK `^[A-Z0-9-]{1,12}# Schema

Postgres, in schema `inventory`. The source of truth is the hand-written SQL in `project/server/src/db/migrations/` (`0001_init.sql` is the schema; `0002` and `0003` add change notifications). `src/db/schema.js` mirrors it for Drizzle. All ids are `uuid` (`gen_random_uuid()`), and all times are `timestamptz`.

## Tables

**users**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| email | text | unique; CHECK stored lower-case and trimmed |
| name | text | CHECK non-blank, ≤ 100 |
| password_hash | text | bcrypt |
| role | enum `manager` \| `staff` | |
| active | boolean | default true |
| password_changed_at | timestamptz | tokens issued before it are refused |
| updated_by | uuid → users | who last changed this user (realtime notifications name them) |
| created_at, updated_at | timestamptz | |

**categories**: `id`, `name` (unique case-insensitively via an index on `lower(name)`, ≤ 60), `updated_by → users`, `created_at`, `updated_at`.

**locations**: `id`, ; the API's update ignores it, so it's fixed once created), `name` (unique case-insensitively), `type` (enum `warehouse` \| `retail` \| `site`), `address` (≤ 200), `updated_by → users`, timestamps.

**user_locations** (staff assignment): `user_id → users`, `location_id → locations`, primary key `(user_id, location_id)`, plus an index on `location_id` for "who works at X".

**items**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| sku | text | unique; CHECK `^[A-Z0-9][A-Z0-9._-]{0,39}$`; a trigger refuses any change |
| name | text | CHECK non-blank, ≤ 120 |
| description | text | default `''`, ≤ 1000 |
| unit | enum `each`, `box`, `pack`, `pair`, `kg`, `g`, `l`, `ml`, `m` | |
| reorder_level | integer | CHECK ≥ 0 |
| category_id | uuid → categories | `ON DELETE RESTRICT` |
| archived, archived_at | boolean, timestamptz | CHECK both set or neither |
| created_by | uuid → users | |
| low_stock_dismissed_by, low_stock_dismissed_at | uuid → users, timestamptz | the alert dismissal; CHECK both set or neither |
| created_at, updated_at | timestamptz | |

**stock_movements**: the ledger. Append-only.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| seq | bigint identity, unique | total order for movements recorded in the same instant |
| item_id | uuid → items | `RESTRICT` |
| kind | enum `receipt` \| `issue` \| `transfer` \| `adjustment` | |
| quantity | integer | CHECK > 0, except adjustments: ≠ 0 (signed) |
| location_id | uuid → locations | the location; for a transfer, the source |
| to_location_id | uuid → locations | CHECK set only for transfers, and different from the source |
| reason | text | CHECK required, non-blank, for adjustments |
| note | text | optional, ≤ 500 |
| recorded_by | uuid → users | |
| created_at | timestamptz | |

**stock_effects** (view, not a table): turns each movement into its effect on one location. A receipt is +q, an issue −q, an adjustment ±q, and a transfer gives *two* rows: −q at the source and +q at the destination. Every stock figure in the app is `SUM(delta)` over this view.

**item_events**: item history. Append-only.

| Column | Type | Notes |
|---|---|---|
| id, seq | uuid PK, bigint identity | |
| item_id | uuid → items | |
| type | enum `created` \| `updated` \| `archived` \| `restored` \| `note` | |
| changes | jsonb | a list of `{ field, from, to }`; CHECK present if and only if `type = 'updated'` |
| note | text | ≤ 2000; CHECK present if and only if `type = 'note'` |
| actor_id | uuid → users | |
| at | timestamptz | `clock_timestamp()`, so two events in one transaction keep their order |

## Relationships

- **One-to-many:** category → items; item → stock_movements; item → item_events; location → stock_movements (twice: as `location_id`, and as `to_location_id` for transfers); user → movements recorded, events authored, items created.
- **Many-to-many:** staff ↔ locations, through `user_locations`. A person can work at any number of locations, and a location can have any number of staff (goal 5).
- A **transfer is one row**, not two linked rows. A half-recorded transfer (sent but never received, the failure the brief describes) can't exist, because there's nothing to half-insert.

## What the database enforces, and what the application enforces

**The database** enforces anything that must hold no matter who writes, whether that's the API, the seed script, a future script, or someone in the Supabase SQL editor:

- unique keys: email, SKU, location code and name, and category name (case-insensitively);
- foreign keys, with `RESTRICT` where deletion would orphan history. Deleting a category that's in use fails with 23503, which the API turns into a 409 message;
- CHECKs on the *shape* of a row: signs of quantities, both ends of a transfer, an adjustment needing a reason, enum values, lengths, "both columns set or neither";
- **append-only**: triggers refuse `UPDATE`, `DELETE` and `TRUNCATE` on `stock_movements` and `item_events`. This applies to managers as well, which is goal 9's "nothing can be edited or deleted after the fact";
- **the SKU can't change** (a trigger);
- row-level security on every table with no policies, so Supabase's public Data API sees nothing.

**The application** (inside each service's transaction) enforces rules that depend on *who* is acting or on *other rows*:

- roles and location assignment (goals 1 and 5): who may do what, where;
- **no location below zero**: this needs the sum of the ledger, read under the per-item row lock;
- no movements against archived items;
- alert re-arming: clearing a dismissal when stock rises above the level;
- "re-check inside the transaction" during CSV imports.

**Where I drew the line:** a rule goes in the database if it can be checked by looking at a single row (or a key). A rule that needs a sum over many rows or knowledge of the actor stays in the service, guarded by the row lock. I could have written "no negative stock" as a trigger too. I kept it in one readable place, with a concurrency test proving it holds, rather than spreading it across PL/pgSQL.

## What I deliberately denormalised

Very little, and stock is deliberately *not* among it: on-hand is never stored, as the brief requires.

- **The alert dismissal lives on `items`**, as two columns, rather than in its own table. An item has at most one current dismissal, and it is read on every alerts query. Keeping it on the row means the same lock that serialises movements also serialises dismissals.
- **`item_events.changes` snapshots values**, including the category *name* at the time, not just its id. Renaming a category later must not rewrite what the history says happened.
- **`updated_by` on categories, locations and users** exists only so realtime notifications can name who made a change and not echo it back to them.
- **`seq` identity columns** duplicate the ordering `created_at` already gives, because two rows can share a timestamp.

## What breaks first at 100x the data

At 100x (a few thousand items, a few hundred thousand movements), in the order it would hurt:

1. **Summing the ledger on every read.** The items list sums each matching item's movements through a LATERAL subquery on `stock_effects`. The dashboard and the alerts badge (refetched after every change) sum everything. These costs grow with the size of the ledger, not the number of items. **Fix:** a per-item, per-location balance table maintained by a trigger in the same transaction as each insert. That keeps the ledger as the truth and the balance as a cache that can be rebuilt from it, and the "never stored" rule holds in spirit because no one can type a number into it. Monthly closing snapshots would also work.
2. **Search.** Name/SKU search is case-insensitive `ILIKE '%term%'`, which can't use a B-tree index, so it scans every item. **Fix:** a `pg_trgm` GIN index on `name` and `sku`.
3. **Alerts.** "Which items are at or below their level" is computed from the full sum each time. It's solved by the same balance table.
4. **Realtime refetches.** Each change makes every connected client refetch the views it shows. With many users that multiplies database load. **Fix:** send the changed ids in the event and refetch only the affected rows, or debounce.
5. **The free tier's ~15 pooler connections** would cap concurrent users well before the data size does.

Indexes already in place: `stock_movements (item_id, created_at, seq)`, `stock_movements (created_at, kind)` (dashboard), `item_events (item_id, at, seq)`, `items (archived, lower(name))`, `items (category_id)`, `user_locations (location_id)`.
