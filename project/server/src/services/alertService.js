import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { categories, items, stockEffects, users } from '../db/schema.js';
import { totalOnHand } from '../db/stock.js';
import { HttpError } from '../utils/HttpError.js';
import { findItem } from './itemService.js';

/**
 * Goal 10: low-stock alerts.
 *
 * An item is low when its on-hand quantity, summed across every location, is
 * at or below its reorder level. Archived items are left out: they are off the
 * day-to-day lists and can't be restocked until restored.
 *
 * Alerts are not stored. "Low" is computed from the ledger on every request,
 * exactly as the item list's low-stock filter does. The only stored state is a
 * manager's dismissal (items.low_stock_dismissed_by/_at), and every write that
 * leaves the item above its reorder level clears it (see
 * stockService.recordMovement and itemService.updateItem). So a dismissed
 * alert reappears after stock rises above the level and falls back, and not
 * before.
 */

// Active items that are low right now, with their on-hand total.
const LOW_ITEMS = sql`
  SELECT i.id, i.sku, i.name, i.unit, i.reorder_level, i.category_id,
         i.low_stock_dismissed_by, i.low_stock_dismissed_at, s.on_hand,
         i.low_stock_dismissed_at IS NOT NULL AS dismissed
    FROM ${items} i
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(e.delta), 0)::int AS on_hand FROM ${stockEffects} e WHERE e.item_id = i.id
    ) s
   WHERE NOT i.archived AND s.on_hand <= i.reorder_level`;

const COUNTS = sql`
  SELECT count(*) FILTER (WHERE NOT dismissed)::int AS active,
         count(*) FILTER (WHERE dismissed)::int AS dismissed
    FROM low`;

// Just the numbers, for the badge in the navigation.
export async function alertCounts() {
  const [counts] = await db.execute(sql`WITH low AS (${LOW_ITEMS}) ${COUNTS}`);
  return { active: counts.active, dismissed: counts.dismissed };
}

/**
 * One page of alerts, most urgent first: out of stock, then by how full the
 * shelf is relative to its reorder level (1 of 5 before 90 of 100), then name.
 * Counts for both tabs come back in the same round trip.
 */
export async function listAlerts({ status, page, pageSize }) {
  const rows = await db.execute(sql`
    WITH low AS (${LOW_ITEMS}),
         counts AS (${COUNTS})
    SELECT c.active AS count_active, c.dismissed AS count_dismissed, r.*
      FROM counts c
      LEFT JOIN LATERAL (
        SELECT low.*, cat.name AS category_name, u.name AS dismissed_by_name,
               -- on_hand > 0 here implies reorder_level > 0: no division by zero.
               CASE WHEN low.on_hand <= 0 THEN 0 ELSE low.on_hand::numeric / low.reorder_level END AS fill
          FROM low
          JOIN ${categories} cat ON cat.id = low.category_id
          LEFT JOIN ${users} u ON u.id = low.low_stock_dismissed_by
         WHERE low.dismissed = ${status === 'dismissed'}
         ORDER BY fill, lower(low.name), low.id
         LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      ) r ON true
     ORDER BY r.fill, lower(r.name), r.id`);

  const counts = { active: rows[0].count_active, dismissed: rows[0].count_dismissed };
  const total = counts[status];
  return {
    rows: rows
      .filter((r) => r.id)
      .map((r) => ({
        id: r.id,
        sku: r.sku,
        name: r.name,
        unit: r.unit,
        reorderLevel: r.reorder_level,
        onHand: r.on_hand,
        category: { id: r.category_id, name: r.category_name },
        dismissed: r.low_stock_dismissed_at
          ? { at: r.low_stock_dismissed_at, by: { id: r.low_stock_dismissed_by, name: r.dismissed_by_name } }
          : null,
      })),
    counts,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/**
 * Hide an item's alert until it next rises above its reorder level.
 *
 * Takes the same row lock as stock movements, so a dismissal and a movement
 * on the same item never interleave: if a receipt lifting the item above its
 * level commits first, this sees the new stock and refuses (409) instead of
 * hiding an alert that has already ended.
 */
export async function dismissAlert(itemId, actor) {
  return db.transaction(async (tx) => {
    const item = await findItem(itemId, tx, { lock: true });
    if (!item) throw HttpError.notFound('Item not found');
    if (item.archived) throw HttpError.conflict('Archived items have no low-stock alert');

    const onHand = await totalOnHand(itemId, tx);
    if (onHand > item.reorderLevel) {
      throw HttpError.conflict(`Stock (${onHand}) is above the reorder level (${item.reorderLevel}); there is no alert to dismiss`);
    }
    // Already dismissed: keep the original who and when.
    if (item.lowStockDismissedAt) return item;

    // Not an edit of the item itself, so updated_at is left alone.
    const [updated] = await tx
      .update(items)
      .set({ lowStockDismissedBy: actor.id, lowStockDismissedAt: new Date() })
      .where(eq(items.id, itemId))
      .returning();
    return updated;
  });
}

// Undo a dismissal made by mistake: the alert shows again straight away.
export async function reopenAlert(itemId) {
  const [item] = await db
    .update(items)
    .set({ lowStockDismissedBy: null, lowStockDismissedAt: null })
    .where(eq(items.id, itemId))
    .returning();
  if (!item) throw HttpError.notFound('Item not found');
  return item;
}
