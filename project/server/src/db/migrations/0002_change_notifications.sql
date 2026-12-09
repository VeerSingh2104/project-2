-- Realtime: every committed insert, update or delete on the app's tables is
-- announced with NOTIFY on the channel "<schema>_changes" (so the test
-- schema's events never reach the dev server, and the other way round).
-- The API server LISTENs and turns these into Socket.IO events
-- (src/realtime/changeFeed.js).
--
-- NOTIFY is transactional: listeners hear nothing until the transaction
-- commits, and nothing at all if it rolls back, so a refused movement is
-- never announced.
--
-- The payload is the row before and after, minus the password hash and the
-- long free-text columns: a notification is capped at 8000 bytes, and the
-- listener reads anything else it needs from the table.

CREATE FUNCTION notify_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  hidden CONSTANT text[] := ARRAY['password_hash', 'description', 'note', 'changes'];
BEGIN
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

CREATE TRIGGER users_notify AFTER INSERT OR UPDATE OR DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE TRIGGER user_locations_notify AFTER INSERT OR UPDATE OR DELETE ON user_locations
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE TRIGGER categories_notify AFTER INSERT OR UPDATE OR DELETE ON categories
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE TRIGGER locations_notify AFTER INSERT OR UPDATE OR DELETE ON locations
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE TRIGGER items_notify AFTER INSERT OR UPDATE OR DELETE ON items
  FOR EACH ROW EXECUTE FUNCTION notify_change();
-- The two logs are append-only, so only inserts ever reach these.
CREATE TRIGGER stock_movements_notify AFTER INSERT ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE TRIGGER item_events_notify AFTER INSERT ON item_events
  FOR EACH ROW EXECUTE FUNCTION notify_change();
