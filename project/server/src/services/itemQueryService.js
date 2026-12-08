import { sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { categories, items, stockEffects } from '../db/schema.js';

// Escapes LIKE wildcards in user input so they match literally:
// searching "50%" or "a_b" must not act as a pattern.
const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// Whitelisted ORDER BY expressions (never user text). "On hand" means on hand
// at the filtered location when there is one.
const SORTS = {
  name: 'lower(f.name)',
  reorderLevel: 'f.reorder_level',
  onHand: 'f.sort_on_hand',
};

/**
 * The item list, in ONE SQL statement, so search, filters, sorting and
 * pagination all happen in the database rather than in the browser.
 *
 *  1. Cheap filters on the item itself (archived, category, name/SKU search).
 *  2. Stock per item, summed from the ledger with a LATERAL subquery over
 *     stock_effects (uses the stock_movements (item_id, ...) index).
 *  3. Filters that need that stock: "has stock at location X", "low".
 *  4. Count all matches and return one page, sorted, with id as the
 *     tie-breaker so pages never overlap or skip rows.
 *
 * On-hand is never stored, so every request sums the movements of the items
 * that survive step 1: see docs/schema.md, "what breaks at 100x".
 */
export async function listItems({ q, category, location, archived, lowStock, sort, dir, page, pageSize }) {
  const where = [sql`true`];
  if (archived !== 'all') where.push(sql`i.archived = ${archived === 'true'}`);
  if (category) where.push(sql`i.category_id = ${category}`);
  if (q) {
    const pattern = `%${escapeLike(q)}%`;
    where.push(sql`(i.name ILIKE ${pattern} OR i.sku ILIKE ${pattern})`);
  }
  // Location filter = items that currently have stock at that location.
  if (location) where.push(sql`s.location_on_hand > 0`);
  // Low stock is judged on the total across all locations (goal 10).
  if (lowStock) where.push(sql`s.on_hand <= i.reorder_level`);

  const order = sql.raw(`${SORTS[sort]} ${dir === 'desc' ? 'DESC' : 'ASC'}, f.id ASC`);

  const rows = await db.execute(sql`
    WITH filtered AS (
      SELECT i.*, c.name AS category_name, s.on_hand, s.location_on_hand,
             ${location ? sql`s.location_on_hand` : sql`s.on_hand`} AS sort_on_hand
        FROM ${items} i
        JOIN ${categories} c ON c.id = i.category_id
        CROSS JOIN LATERAL (
          SELECT coalesce(sum(e.delta), 0)::int AS on_hand,
                 coalesce(sum(e.delta) FILTER (WHERE e.location_id = ${location ?? null}::uuid), 0)::int AS location_on_hand
            FROM ${stockEffects} e
           WHERE e.item_id = i.id
        ) s
       WHERE ${sql.join(where, sql` AND `)}
    )
    SELECT t.total, f.*
      FROM (SELECT count(*)::int AS total FROM filtered) t
      LEFT JOIN LATERAL (
        SELECT * FROM filtered f ORDER BY ${order} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      ) f ON true
     ORDER BY ${order}`);

  const total = rows[0]?.total ?? 0;
  return {
    rows: rows
      .filter((r) => r.id)
      .map((r) => ({
        id: r.id,
        sku: r.sku,
        name: r.name,
        description: r.description,
        unit: r.unit,
        reorderLevel: r.reorder_level,
        categoryId: r.category_id,
        categoryName: r.category_name,
        archived: r.archived,
        archivedAt: r.archived_at,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        onHand: r.on_hand,
        locationOnHand: r.location_on_hand,
        lowStock: r.on_hand <= r.reorder_level,
      })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
