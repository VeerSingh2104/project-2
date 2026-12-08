-- Initial schema. Runs with search_path set to the app's own schema
-- ("inventory", or "inventory_test" for the test suite), so nothing here
-- names a schema and nothing lands in Supabase's exposed "public" schema.
--
-- Rules the database enforces itself, whatever the application does:
--   * unique emails, SKUs, location codes; category and location names
--     unique ignoring case;
--   * foreign keys: no movement or event for a missing item, location or user,
--     and a category used by an item cannot be deleted;
--   * a SKU never changes after creation;
--   * every movement is well formed (sign of quantity, transfer ends,
--     adjustments carry a reason);
--   * the stock ledger and the item history are append-only: no UPDATE,
--     DELETE or TRUNCATE.
-- Rules that need the current balance (no location below zero) stay in the
-- application, inside a transaction holding a lock on the item row.

CREATE TYPE user_role AS ENUM ('manager', 'staff');
CREATE TYPE location_type AS ENUM ('warehouse', 'retail', 'site');
CREATE TYPE item_unit AS ENUM ('each', 'box', 'pack', 'pair', 'kg', 'g', 'l', 'ml', 'm');
CREATE TYPE movement_kind AS ENUM ('receipt', 'issue', 'transfer', 'adjustment');
CREATE TYPE item_event_type AS ENUM ('created', 'updated', 'archived', 'restored', 'note');

-- ---------------------------------------------------------------- people

CREATE TABLE users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               text NOT NULL CHECK (email = lower(btrim(email)) AND email <> ''),
  name                text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 100),
  password_hash       text NOT NULL,
  role                user_role NOT NULL,
  active              boolean NOT NULL DEFAULT true,
  -- Tokens issued before this moment are refused (password change signs out
  -- every other session).
  password_changed_at timestamptz,
  -- Manager who created or last changed this account; null for self sign-up.
  updated_by          uuid REFERENCES users (id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (email);

-- ---------------------------------------------------------------- catalogue

CREATE TABLE categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 60),
  updated_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX categories_name_key ON categories (lower(name));

CREATE TABLE locations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Short code used in CSV files and compact UI, e.g. "WH1". Fixed once created.
  code       text NOT NULL CHECK (code ~ '^[A-Z0-9-]{1,12}$'),
  name       text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 80),
  type       location_type NOT NULL,
  address    text NOT NULL DEFAULT '' CHECK (char_length(address) <= 200),
  updated_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX locations_code_key ON locations (code);
CREATE UNIQUE INDEX locations_name_key ON locations (lower(name));

-- Many-to-many: which staff may record movements where. Managers act everywhere.
CREATE TABLE user_locations (
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES locations (id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, location_id)
);
-- "Who is assigned to location X?"
CREATE INDEX user_locations_location_idx ON user_locations (location_id);

CREATE TABLE items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku           text NOT NULL CHECK (sku ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$'),
  name          text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 120),
  description   text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  unit          item_unit NOT NULL,
  reorder_level integer NOT NULL CHECK (reorder_level >= 0),
  category_id   uuid NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  archived      boolean NOT NULL DEFAULT false,
  archived_at   timestamptz,
  created_by    uuid NOT NULL REFERENCES users (id),
  -- Goal 10: a manager's dismissal of this item's low-stock alert. Cleared by
  -- any write that leaves stock above the reorder level.
  low_stock_dismissed_by uuid REFERENCES users (id),
  low_stock_dismissed_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- Note what is NOT here: no quantity. Stock is always summed from the ledger.
  CONSTRAINT items_archived_at CHECK (archived = (archived_at IS NOT NULL)),
  CONSTRAINT items_dismissal_whole CHECK ((low_stock_dismissed_by IS NULL) = (low_stock_dismissed_at IS NULL))
);
CREATE UNIQUE INDEX items_sku_key ON items (sku);
CREATE INDEX items_category_idx ON items (category_id);
CREATE INDEX items_active_name_idx ON items (archived, lower(name));

-- The SKU is what imports and shelf labels refer to: it never changes.
CREATE FUNCTION forbid_sku_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.sku IS DISTINCT FROM OLD.sku THEN
    RAISE EXCEPTION 'An item''s SKU cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER items_sku_fixed BEFORE UPDATE OF sku ON items
  FOR EACH ROW EXECUTE FUNCTION forbid_sku_change();

-- ---------------------------------------------------------------- the ledger

CREATE TABLE stock_movements (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Insertion order, used to break ties between movements in the same instant.
  seq            bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  item_id        uuid NOT NULL REFERENCES items (id) ON DELETE RESTRICT,
  kind           movement_kind NOT NULL,
  -- Positive for receipt, issue and transfer; signed and never 0 for adjustment.
  quantity       integer NOT NULL,
  -- Where it happened. For a transfer, the source.
  location_id    uuid NOT NULL REFERENCES locations (id) ON DELETE RESTRICT,
  to_location_id uuid REFERENCES locations (id) ON DELETE RESTRICT,
  reason         text CHECK (char_length(reason) <= 500),
  note           text CHECK (char_length(note) <= 500),
  recorded_by    uuid NOT NULL REFERENCES users (id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_movements_quantity_sign CHECK (
    CASE WHEN kind = 'adjustment' THEN quantity <> 0 ELSE quantity > 0 END),
  CONSTRAINT stock_movements_transfer_ends CHECK (
    CASE WHEN kind = 'transfer' THEN to_location_id IS NOT NULL AND to_location_id <> location_id
         ELSE to_location_id IS NULL END),
  CONSTRAINT stock_movements_adjustment_reason CHECK (
    kind <> 'adjustment' OR (reason IS NOT NULL AND btrim(reason) <> ''))
);
-- An item's history, in order.
CREATE INDEX stock_movements_item_idx ON stock_movements (item_id, created_at, seq);
-- Dashboard: movements today / this week / volume by kind over time.
CREATE INDEX stock_movements_time_idx ON stock_movements (created_at, kind);

-- The signed change each movement makes at each location. A transfer is ONE
-- row in stock_movements and two rows here (-q at the source, +q at the
-- destination), so it is atomic by construction. Every stock question is a
-- SUM(delta) over this view; it is derived, never stored, so it can't drift.
-- security_invoker: the view reads with the caller's rights, so it can never
-- be a way around row-level security on stock_movements.
CREATE VIEW stock_effects WITH (security_invoker = true) AS
  SELECT id AS movement_id, seq, item_id, location_id,
         CASE WHEN kind IN ('issue', 'transfer') THEN -quantity ELSE quantity END AS delta,
         kind, created_at
    FROM stock_movements
  UNION ALL
  SELECT id, seq, item_id, to_location_id, quantity, kind, created_at
    FROM stock_movements
   WHERE kind = 'transfer';

-- ---------------------------------------------------------------- item history

-- Creation, field edits, archive/restore and notes, in one ordered stream.
CREATE TABLE item_events (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq      bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  item_id  uuid NOT NULL REFERENCES items (id) ON DELETE RESTRICT,
  type     item_event_type NOT NULL,
  -- [{ field, from, to }], values snapshotted as they read at the time (a
  -- category's name then), so history stays true after later renames.
  changes  jsonb,
  note     text CHECK (char_length(note) <= 2000),
  actor_id uuid NOT NULL REFERENCES users (id),
  at       timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT item_events_changes_iff_updated CHECK ((type = 'updated') = (changes IS NOT NULL)),
  CONSTRAINT item_events_note_iff_note CHECK ((type = 'note') = (note IS NOT NULL))
);
CREATE INDEX item_events_item_idx ON item_events (item_id, at, seq);

-- ---------------------------------------------------------------- append-only

-- Nobody can rewrite the ledger or the history, managers included: the
-- database refuses, whichever code path or SQL client tries.
CREATE FUNCTION forbid_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only and cannot be changed or deleted', TG_ARGV[0]
    USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER stock_movements_append_only BEFORE UPDATE OR DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION forbid_rewrite('The stock ledger');
CREATE TRIGGER stock_movements_no_truncate BEFORE TRUNCATE ON stock_movements
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_rewrite('The stock ledger');
CREATE TRIGGER item_events_append_only BEFORE UPDATE OR DELETE ON item_events
  FOR EACH ROW EXECUTE FUNCTION forbid_rewrite('Item history');
CREATE TRIGGER item_events_no_truncate BEFORE TRUNCATE ON item_events
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_rewrite('Item history');

-- ---------------------------------------------------------------- Supabase

-- Row-level security on, with no policies: Supabase's auto-generated Data API
-- (and any role other than the owner) can read or write nothing here. The API
-- server connects as the owner, which RLS does not restrict. The tables also
-- live outside "public", which the Data API exposes by default.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_events ENABLE ROW LEVEL SECURITY;
