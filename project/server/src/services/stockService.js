import { eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { items, locations, MOVEMENT_KINDS, stockMovements, users } from '../db/schema.js';
import { onHandByLocation, totalOnHand } from '../db/stock.js';
import { canActAt, ROLES } from '../db/users.js';
import { HttpError } from '../utils/HttpError.js';
import { findItem } from './itemService.js';

export { MOVEMENT_KINDS, onHandByLocation, totalOnHand };

// The signed change a movement makes at each location it touches: the same
// rule as the stock_effects view in the database, used here to check the
// result BEFORE inserting. A transfer is one movement with two effects.
export function buildEffects({ kind, quantity, location, toLocation }) {
  switch (kind) {
    case MOVEMENT_KINDS.RECEIPT:
    case MOVEMENT_KINDS.ADJUSTMENT:
      return [{ location, delta: quantity }];
    case MOVEMENT_KINDS.ISSUE:
      return [{ location, delta: -quantity }];
    case MOVEMENT_KINDS.TRANSFER:
      return [
        { location, delta: -quantity },
        { location: toLocation, delta: quantity },
      ];
    default:
      throw new Error(`Unknown movement kind: ${kind}`);
  }
}

// Who may record what, where. Checked on the server for every movement.
function assertAllowed(user, { kind, location }) {
  if (kind === MOVEMENT_KINDS.ADJUSTMENT && user.role !== ROLES.MANAGER) {
    throw HttpError.forbidden('Only managers can record adjustments');
  }
  // Staff act only where they're assigned. For a transfer that's the source:
  // the person sending stock out is the one recording it.
  if (!canActAt(user, location)) {
    throw HttpError.forbidden('You are not assigned to that location');
  }
}

/**
 * Records one movement. Within a single transaction it:
 *  1. locks the item's row (SELECT ... FOR UPDATE), which also confirms the
 *     item exists and isn't archived;
 *  2. sums the ledger for the item;
 *  3. refuses the movement if any location would go below zero;
 *  4. re-arms a dismissed low-stock alert if stock ends above reorder level;
 *  5. appends the movement.
 *
 * Why step 1: without it, two concurrent issues could each read "10 on hand",
 * each pass the check, and together take the shelf to -10 (write skew). With
 * the lock, the second waits until the first commits, then (READ COMMITTED:
 * each statement sees the latest committed data) sums a balance that already
 * includes the first. Movements for the same item are serialised; movements
 * for different items lock different rows and run in parallel.
 */
export async function recordMovement(itemId, input, user) {
  const { kind, quantity, location, toLocation = null, reason = null, note = null } = input;
  assertAllowed(user, { kind, location });

  return db.transaction(async (tx) => {
    const item = await findItem(itemId, tx, { lock: true });
    if (!item) throw HttpError.notFound('Item not found');
    if (item.archived) {
      throw HttpError.conflict('This item is archived; restore it before recording movements');
    }

    const locationIds = [location, toLocation].filter(Boolean);
    const found = await tx.$count(locations, inArray(locations.id, locationIds));
    if (found !== locationIds.length) throw HttpError.badRequest('Location does not exist');

    const effects = buildEffects({ kind, quantity, location, toLocation });
    const onHand = await onHandByLocation(itemId, tx);
    const shortfalls = effects
      .map((e) => {
        const before = onHand.get(e.location) || 0;
        return { location: e.location, before, after: before + e.delta };
      })
      .filter((e) => e.after < 0);

    if (shortfalls.length) {
      const [s] = shortfalls;
      throw HttpError.conflict(
        `Not enough stock: ${s.before} on hand at that location, this would leave ${s.after}`,
        shortfalls
      );
    }

    // Goal 10 re-arm: once the total is back above the reorder level, a
    // dismissed alert is cleared, so the next drop shows it again. Same
    // transaction as the movement, so the two can never disagree.
    const sum = (values) => values.reduce((a, b) => a + b, 0);
    const totalAfter = sum([...onHand.values()]) + sum(effects.map((e) => e.delta));
    if (item.lowStockDismissedAt && totalAfter > item.reorderLevel) {
      await tx
        .update(items)
        .set({ lowStockDismissedBy: null, lowStockDismissedAt: null })
        .where(eq(items.id, itemId));
    }

    const [movement] = await tx
      .insert(stockMovements)
      .values({ itemId, kind, quantity, locationId: location, toLocationId: toLocation, reason, note, recordedBy: user.id })
      .returning({ id: stockMovements.id });
    return movement;
  });
}

// An item's movements, oldest first, each with its net change to the total
// (0 for a transfer) and the item's total on hand after it, from a running
// SUM window. With `movementId`, just that movement (window still over all).
export async function movementHistory(itemId, { movementId } = {}) {
  const rows = await db.execute(sql`
    SELECT * FROM (
      SELECT m.id, m.kind, m.quantity, m.reason, m.note, m.created_at,
             m.location_id, l.code AS location_code, l.name AS location_name,
             m.to_location_id, tl.code AS to_location_code, tl.name AS to_location_name,
             m.recorded_by, u.name AS recorded_by_name,
             n.net_change,
             sum(n.net_change) OVER (ORDER BY m.created_at, m.seq ROWS UNBOUNDED PRECEDING)::int AS total_after,
             m.created_at AS sort_at, m.seq AS sort_seq
        FROM ${stockMovements} m
        JOIN ${locations} l ON l.id = m.location_id
        LEFT JOIN ${locations} tl ON tl.id = m.to_location_id
        JOIN ${users} u ON u.id = m.recorded_by
        CROSS JOIN LATERAL (
          SELECT CASE m.kind WHEN 'issue' THEN -m.quantity WHEN 'transfer' THEN 0 ELSE m.quantity END AS net_change
        ) n
       WHERE m.item_id = ${itemId}
    ) h
    ${movementId ? sql`WHERE h.id = ${movementId}` : sql``}
    ORDER BY h.sort_at, h.sort_seq`);

  const loc = (id, code, name) => (id ? { id, code, name } : null);
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    quantity: r.quantity,
    location: loc(r.location_id, r.location_code, r.location_name),
    toLocation: loc(r.to_location_id, r.to_location_code, r.to_location_name),
    netChange: r.net_change,
    totalAfter: r.total_after,
    reason: r.reason,
    note: r.note,
    recordedBy: { id: r.recorded_by, name: r.recorded_by_name },
    createdAt: r.created_at,
  }));
}
