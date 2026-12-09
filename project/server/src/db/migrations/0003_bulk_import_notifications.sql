-- Bulk imports: one notification per import, not one per row.
--
-- A CSV import can insert thousands of items or movements in one
-- transaction. Announced row by row, each would make the API look up names
-- and totals for a popup nobody can read at that rate, and would tie up the
-- small connection pool while it did.
--
-- So an import transaction runs
--   SELECT set_config('app.bulk_import', 'on', true)
-- (true = for this transaction only), which silences the per-row trigger,
-- and sends one summary NOTIFY of its own before it commits
-- (src/services/importService.js). Every other write is announced as before.

CREATE OR REPLACE FUNCTION notify_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  hidden CONSTANT text[] := ARRAY['password_hash', 'description', 'note', 'changes'];
BEGIN
  IF current_setting('app.bulk_import', true) = 'on' THEN
    RETURN NULL;
  END IF;
  PERFORM pg_notify(
    TG_TABLE_SCHEMA || '_changes',
    jsonb_build_object(
      'table', TG_TABLE_NAME,
      'op', lower(TG_OP),
      'at', clock_timestamp(),
      'new', CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - hidden END,
      'old', CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - hidden END
    )::text
  );
  RETURN NULL;
END $$;
