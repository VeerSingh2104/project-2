import { sql } from 'drizzle-orm';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { categories, items, locations, stockEffects, stockMovements } from '../db/schema.js';

/**
 * Goal 8: the dashboard, in one SQL statement, so every number on it comes
 * from the same snapshot of the ledger (no total that disagrees with its own
 * breakdown because a movement landed between two queries).
 *
 * Calendar words follow the business's time zone (env.timeZone), not the
 * server's clock: "today" starts at local midnight, a week starts on Monday
 * at local midnight. `now() AT TIME ZONE tz` gives the local wall-clock time;
 * truncating that and converting back with `AT TIME ZONE tz` gives the
 * instant the local day or week began.
 *
 * Quantities are never added across units: 5 boxes and 5 kg are not "10".
 * Each breakdown row lists its quantity per unit instead. The weekly chart is
 * the exception the brief asks for (one volume per week); it sums quantities
 * as recorded and says so on screen.
 *
 * Stock of archived items still counts in the breakdowns: it is physically on
 * the shelves until issued or adjusted away. The headline counts cover active
 * items only, like the item list and the alerts.
 */

export const WEEKS = 8;

export async function dashboard() {
  const tz = env.timeZone;
  const [row] = await db.execute(sql`
    WITH bounds AS (
      SELECT (date_trunc('day', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz}) AS today_start,
             date_trunc('week', now() AT TIME ZONE ${tz}) AS week_local
    ),
    -- On hand per item per location, zero rows left out.
    stock AS (
      SELECT e.item_id, e.location_id, sum(e.delta)::int AS qty
        FROM ${stockEffects} e
       GROUP BY e.item_id, e.location_id
      HAVING sum(e.delta) <> 0
    ),
    item_totals AS (
      SELECT i.id, i.reorder_level, i.low_stock_dismissed_at, coalesce(sum(s.qty), 0)::int AS on_hand
        FROM ${items} i
        LEFT JOIN stock s ON s.item_id = i.id
       WHERE NOT i.archived
       GROUP BY i.id
    ),
    by_category AS (
      SELECT i.category_id, i.unit, sum(s.qty)::int AS qty, count(DISTINCT i.id)::int AS items
        FROM stock s JOIN ${items} i ON i.id = s.item_id
       GROUP BY i.category_id, i.unit
    ),
    by_location AS (
      SELECT s.location_id, i.unit, sum(s.qty)::int AS qty, count(DISTINCT i.id)::int AS items
        FROM stock s JOIN ${items} i ON i.id = s.item_id
       GROUP BY s.location_id, i.unit
    ),
    weeks AS (
      SELECT wk, wk AT TIME ZONE ${tz} AS starts, (wk + interval '1 week') AT TIME ZONE ${tz} AS ends
        FROM bounds b,
             generate_series(b.week_local - make_interval(weeks => ${WEEKS - 1}), b.week_local, interval '1 week') AS wk
    )
    SELECT
      (SELECT count(*) FROM item_totals)::int AS active_items,
      (SELECT count(*) FROM item_totals WHERE on_hand <= reorder_level)::int AS low_items,
      (SELECT count(*) FROM item_totals WHERE on_hand <= reorder_level AND low_stock_dismissed_at IS NULL)::int AS open_alerts,
      (SELECT count(*) FROM ${stockMovements} m, bounds b WHERE m.created_at >= b.today_start)::int AS movements_today,
      (SELECT count(DISTINCT m.item_id) FROM ${stockMovements} m, bounds b
        WHERE m.created_at >= (b.week_local AT TIME ZONE ${tz}))::int AS items_moved_this_week,
      (SELECT json_agg(c ORDER BY lower(c.name)) FROM (
         SELECT cat.id, cat.name,
                coalesce(sum(bc.items), 0)::int AS items,
                coalesce(json_agg(json_build_object('unit', bc.unit, 'quantity', bc.qty) ORDER BY bc.qty DESC, bc.unit)
                           FILTER (WHERE bc.unit IS NOT NULL), '[]') AS units
           FROM ${categories} cat
           LEFT JOIN by_category bc ON bc.category_id = cat.id
          GROUP BY cat.id
      ) c) AS by_category,
      (SELECT json_agg(l ORDER BY l.code) FROM (
         SELECT loc.id, loc.code, loc.name, loc.type,
                coalesce(sum(bl.items), 0)::int AS items,
                coalesce(json_agg(json_build_object('unit', bl.unit, 'quantity', bl.qty) ORDER BY bl.qty DESC, bl.unit)
                           FILTER (WHERE bl.unit IS NOT NULL), '[]') AS units
           FROM ${locations} loc
           LEFT JOIN by_location bl ON bl.location_id = loc.id
          GROUP BY loc.id
      ) l) AS by_location,
      (SELECT json_agg(w ORDER BY w."weekStart") FROM (
         SELECT to_char(wk.wk, 'YYYY-MM-DD') AS "weekStart",
                coalesce(sum(m.quantity) FILTER (WHERE m.kind = 'receipt'), 0)::int AS received,
                coalesce(sum(m.quantity) FILTER (WHERE m.kind = 'issue'), 0)::int AS issued,
                count(m.id) FILTER (WHERE m.kind = 'receipt')::int AS receipts,
                count(m.id) FILTER (WHERE m.kind = 'issue')::int AS issues
           FROM weeks wk
           LEFT JOIN ${stockMovements} m
                  ON m.kind IN ('receipt', 'issue') AND m.created_at >= wk.starts AND m.created_at < wk.ends
          GROUP BY wk.wk
      ) w) AS weekly`);

  return {
    timeZone: tz,
    totals: {
      activeItems: row.active_items,
      lowStockItems: row.low_items,
      openAlerts: row.open_alerts,
      movementsToday: row.movements_today,
      itemsMovedThisWeek: row.items_moved_this_week,
    },
    byCategory: row.by_category ?? [],
    byLocation: row.by_location ?? [],
    weekly: row.weekly,
  };
}
