import { sql } from 'drizzle-orm';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { categories, items, locations, stockEffects } from '../db/schema.js';
import { toCsv } from '../utils/csv.js';

export const STOCK_HEADER = ['sku', 'name', 'category', 'unit', 'location_code', 'location_name', 'on_hand', 'archived'];

/**
 * Goal 7: the current stock position as CSV, one row per item per location
 * holding stock, from one query (one consistent snapshot of the ledger).
 *
 * Long format (a row per item and location, not a column per location):
 * it stays the same shape however many locations there are, sorts and
 * pivots in any spreadsheet, and its sku/location/quantity columns are
 * the same as the receipts import.
 *
 * Every active item appears, so an item with nothing on hand anywhere shows
 * as one row with no location and 0. Archived items appear only while they
 * still hold stock, since that stock is physically on a shelf.
 */
export async function stockPositionCsv() {
  const rows = await db.execute(sql`
    WITH stock AS (
      SELECT e.item_id, e.location_id, sum(e.delta)::int AS qty
        FROM ${stockEffects} e
       GROUP BY e.item_id, e.location_id
      HAVING sum(e.delta) <> 0
    )
    SELECT i.sku, i.name, c.name AS category, i.unit, l.code, l.name AS location_name,
           coalesce(s.qty, 0) AS qty, i.archived
      FROM ${items} i
      JOIN ${categories} c ON c.id = i.category_id
      LEFT JOIN stock s ON s.item_id = i.id
      LEFT JOIN ${locations} l ON l.id = s.location_id
     WHERE NOT i.archived OR s.qty IS NOT NULL
     ORDER BY i.sku, l.code NULLS FIRST`);

  return toCsv([
    STOCK_HEADER,
    ...rows.map((r) => [r.sku, r.name, r.category, r.unit, r.code ?? '', r.location_name ?? '', Number(r.qty), r.archived ? 'yes' : 'no']),
  ]);
}

// "2026-12-09": today's date where the business is, for the file name.
export function businessDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: env.timeZone }).format(new Date());
}
