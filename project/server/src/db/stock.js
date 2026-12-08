import { eq, sql } from 'drizzle-orm';
import { db } from './client.js';
import { stockEffects } from './schema.js';

// Stock is never stored: every figure here is a SUM over the stock_effects
// view (one signed row per movement per location touched).

// On hand per location for one item: Map of locationId -> quantity, zero rows omitted.
export async function onHandByLocation(itemId, tx = db) {
  const rows = await tx
    .select({ locationId: stockEffects.locationId, qty: sql`sum(${stockEffects.delta})`.mapWith(Number) })
    .from(stockEffects)
    .where(eq(stockEffects.itemId, itemId))
    .groupBy(stockEffects.locationId);
  return new Map(rows.filter((r) => r.qty !== 0).map((r) => [r.locationId, r.qty]));
}

// Total on hand across every location.
export async function totalOnHand(itemId, tx = db) {
  const [row] = await tx
    .select({ total: sql`coalesce(sum(${stockEffects.delta}), 0)`.mapWith(Number) })
    .from(stockEffects)
    .where(eq(stockEffects.itemId, itemId));
  return row.total;
}
