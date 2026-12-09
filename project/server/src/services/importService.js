import { inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { categories, itemEvents, items, locations, MOVEMENT_KINDS, stockEffects, stockMovements, UNITS } from '../db/schema.js';
import { canActAt } from '../db/users.js';
import { headerKey, parseCsv } from '../utils/csv.js';
import { HttpError } from '../utils/HttpError.js';
import { nonEmptyText, quantity, sku } from '../utils/schemas.js';

/**
 * Goal 7: bulk import of items and of stock receipts from CSV.
 *
 * Every row is judged on its own. The result is a report with one entry per
 * data row, naming the spreadsheet line and, for a failed row, every reason
 * it failed; every valid row is imported, whatever happened to the others.
 * Only a file that can't be read at all (no header, a missing column, an
 * unclosed quote, too many rows) is refused as a whole, since then no row
 * can be trusted.
 *
 * The valid rows go in with ONE transaction and a few set-based statements,
 * not one request's worth of work per row: on the free tier a round trip to
 * the database costs ~200 ms, so 1,000 rows one by one would take minutes.
 * Anything that can change between the checks and the insert (a SKU taken by
 * someone else, an item archived, a category deleted) is checked again
 * inside the transaction, under a lock or by the insert itself, and turns
 * into a failed row, never a failed import.
 */

export const MAX_ROWS = 5000;

// Column specs: header key (see headerKey) -> { field, required }.
const ITEM_COLUMNS = {
  sku: { field: 'sku', required: true },
  name: { field: 'name', required: true },
  description: { field: 'description', required: false },
  unit: { field: 'unit', required: true },
  reorderlevel: { field: 'reorderLevel', required: true },
  category: { field: 'category', required: true },
};

const RECEIPT_COLUMNS = {
  sku: { field: 'sku', required: true },
  location: { field: 'location', required: true },
  quantity: { field: 'quantity', required: true },
  note: { field: 'note', required: false },
};

// Cells arrive as text. A whole number in a cell, e.g. "12".
const wholeNumber = (label) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, `${label} must be a whole number, 0 or more`)
    .transform(Number)
    .pipe(quantity);

const itemRow = z.object({
  sku,
  name: nonEmptyText(120),
  description: z.string().trim().max(1000, 'At most 1000 characters').default(''),
  unit: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(UNITS, { error: `Unit must be one of: ${UNITS.join(', ')}` })),
  reorderLevel: wholeNumber('Reorder level'),
  category: nonEmptyText(80),
});

const receiptRow = z.object({
  sku,
  location: z.string().trim().toUpperCase().min(1, 'Required'),
  quantity: wholeNumber('Quantity').refine((n) => n > 0, 'Quantity must be more than 0'),
  note: z.string().trim().max(500, 'At most 500 characters').default(''),
});

const RECEIPT_TEMPLATE = 'sku,location,quantity,note';
const ITEM_TEMPLATE = 'sku,name,description,unit,reorder_level,category';

/**
 * Reads the CSV into [{ line, cells: { field: text } }]. Throws a 400 for a
 * file that can't be read as a whole.
 */
function readRows(text, columns, template) {
  if (typeof text !== 'string' || !text.trim()) {
    throw HttpError.badRequest(`The file is empty. Expected a header row: ${template}`);
  }
  let records;
  try {
    records = parseCsv(text);
  } catch (err) {
    throw HttpError.badRequest(err.message);
  }
  const [header, ...data] = records;
  const keys = header.values.map((name) => headerKey(name));

  const unknown = header.values.filter((name, i) => keys[i] && !columns[keys[i]]);
  const missing = Object.entries(columns)
    .filter(([key, spec]) => spec.required && !keys.includes(key))
    .map(([key]) => key);
  const repeated = keys.filter((key, i) => key && keys.indexOf(key) !== i);
  const problems = [
    ...missing.map((key) => ({ field: key, message: 'Missing column' })),
    ...unknown.map((name) => ({ field: name, message: 'Unknown column' })),
    ...repeated.map((key) => ({ field: key, message: 'Column appears twice' })),
  ];
  if (problems.length) {
    throw HttpError.badRequest(`The header row doesn't match. Expected: ${template}`, problems);
  }
  if (!data.length) throw HttpError.badRequest('The file has a header row but no data rows');
  if (data.length > MAX_ROWS) {
    throw HttpError.badRequest(`The file has ${data.length} rows; the limit is ${MAX_ROWS} per import. Split it into smaller files.`);
  }

  return data.map(({ line, values }) => {
    const cells = {};
    keys.forEach((key, i) => {
      if (columns[key]) cells[columns[key].field] = values[i] ?? '';
    });
    return { line, extra: values.length > keys.length, cells };
  });
}

// Parses one row's cells; returns { data } or { errors: [{ field, message }] }.
function validate(schema, { cells, extra }) {
  const result = schema.safeParse(cells);
  const errors = result.success
    ? []
    : result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
  if (extra) errors.push({ field: '', message: 'More cells than columns (an unquoted comma?)' });
  return errors.length ? { errors } : { data: result.data };
}

// Marks the transaction as a bulk import (per-row change notifications off,
// see migration 0003) and returns the function that sends its one summary.
async function startBulk(tx) {
  await tx.execute(sql`SELECT set_config('app.bulk_import', 'on', true)`);
  return (kind, count, actorId) =>
    tx.execute(
      sql`SELECT pg_notify(${`${env.dbSchema}_changes`}, ${JSON.stringify({
        table: 'bulk_import',
        op: 'insert',
        at: new Date().toISOString(),
        kind,
        count,
        actor_id: actorId,
      })})`
    );
}

function report(rows) {
  rows.sort((a, b) => a.line - b.line);
  const imported = rows.filter((r) => r.status === 'imported').length;
  return { total: rows.length, imported, failed: rows.length - imported, rows };
}

const failed = (row, errors) => ({ line: row.line, sku: row.cells.sku?.trim() || null, status: 'failed', errors });

/** Items CSV: sku, name, description (optional), unit, reorder_level, category (by name). */
export async function importItems(text, actor) {
  const rows = readRows(text, ITEM_COLUMNS, ITEM_TEMPLATE);
  const results = [];
  const candidates = [];
  const firstLine = new Map(); // SKU -> line it first appeared on

  for (const row of rows) {
    const { data, errors } = validate(itemRow, row);
    if (errors) {
      results.push(failed(row, errors));
      continue;
    }
    const seen = firstLine.get(data.sku);
    if (seen) {
      results.push(failed(row, [{ field: 'sku', message: `Same SKU as line ${seen} of this file` }]));
      continue;
    }
    firstLine.set(data.sku, row.line);
    candidates.push({ row, data });
  }

  // Categories are a list managers maintain: an import uses them, never adds one.
  const allCategories = await db.select({ id: categories.id, name: categories.name }).from(categories);
  const categoryByName = new Map(allCategories.map((c) => [c.name.toLowerCase(), c]));
  const existing = new Set(
    candidates.length
      ? (await db.select({ sku: items.sku }).from(items).where(inArray(items.sku, candidates.map((c) => c.data.sku)))).map((r) => r.sku)
      : []
  );

  const ready = [];
  for (const c of candidates) {
    const errors = [];
    if (existing.has(c.data.sku)) errors.push({ field: 'sku', message: 'An item with this SKU already exists' });
    const category = categoryByName.get(c.data.category.toLowerCase());
    if (!category) errors.push({ field: 'category', message: `No category named "${c.data.category}"` });
    if (errors.length) results.push(failed(c.row, errors));
    else ready.push({ ...c, categoryId: category.id });
  }

  if (ready.length) {
    const inserted = await db.transaction(async (tx) => {
      const announce = await startBulk(tx);
      // Keep the categories from being deleted until this commits; any that
      // went since the check above fail their rows instead of the import.
      const categoryIds = [...new Set(ready.map((r) => r.categoryId))];
      const kept = new Set(
        (await tx.execute(sql`SELECT id FROM ${categories} WHERE id IN ${categoryIds} FOR KEY SHARE`)).map((r) => r.id)
      );
      const insertable = ready.filter((r) => kept.has(r.categoryId));
      for (const r of ready) {
        if (!kept.has(r.categoryId)) results.push(failed(r.row, [{ field: 'category', message: 'That category was just deleted' }]));
      }
      if (!insertable.length) return [];

      // A SKU taken by someone else since the check: skipped here, reported below.
      const created = await tx
        .insert(items)
        .values(
          insertable.map(({ data, categoryId }) => ({
            sku: data.sku,
            name: data.name,
            description: data.description,
            unit: data.unit,
            reorderLevel: data.reorderLevel,
            categoryId,
            createdBy: actor.id,
          }))
        )
        .onConflictDoNothing({ target: items.sku })
        .returning({ id: items.id, sku: items.sku });

      if (created.length) {
        await tx.insert(itemEvents).values(created.map((item) => ({ itemId: item.id, type: 'created', actorId: actor.id })));
        await announce('items', created.length, actor.id);
      }
      const idBySku = new Map(created.map((item) => [item.sku, item.id]));
      return insertable.map((r) => ({ ...r, itemId: idBySku.get(r.data.sku) }));
    });

    for (const r of inserted) {
      results.push(
        r.itemId
          ? { line: r.row.line, sku: r.data.sku, status: 'imported', itemId: r.itemId }
          : failed(r.row, [{ field: 'sku', message: 'An item with this SKU already exists' }])
      );
    }
  }
  return report(results);
}

/**
 * Receipts CSV: sku, location (code), quantity, note (optional). One receipt
 * movement per row, recorded by the importer, with the same rules as a
 * receipt entered by hand: the item must exist and not be archived, and staff
 * may only receive at locations they are assigned to.
 */
export async function importReceipts(text, user) {
  const rows = readRows(text, RECEIPT_COLUMNS, RECEIPT_TEMPLATE);
  const results = [];
  const candidates = [];

  for (const row of rows) {
    const { data, errors } = validate(receiptRow, row);
    if (errors) results.push(failed(row, errors));
    else candidates.push({ row, data });
  }

  const skus = [...new Set(candidates.map((c) => c.data.sku))];
  const codes = [...new Set(candidates.map((c) => c.data.location))];
  const [itemRows, locationRows] = await Promise.all([
    skus.length ? db.select({ id: items.id, sku: items.sku, archived: items.archived }).from(items).where(inArray(items.sku, skus)) : [],
    codes.length ? db.select({ id: locations.id, code: locations.code }).from(locations).where(inArray(locations.code, codes)) : [],
  ]);
  const itemBySku = new Map(itemRows.map((i) => [i.sku, i]));
  const locationByCode = new Map(locationRows.map((l) => [l.code, l]));

  const ready = [];
  for (const c of candidates) {
    const errors = [];
    const item = itemBySku.get(c.data.sku);
    const location = locationByCode.get(c.data.location);
    if (!item) errors.push({ field: 'sku', message: 'No item with this SKU' });
    else if (item.archived) errors.push({ field: 'sku', message: 'This item is archived; restore it before receiving stock' });
    if (!location) errors.push({ field: 'location', message: `No location with code "${c.data.location}"` });
    else if (!canActAt(user, location.id)) errors.push({ field: 'location', message: `You are not assigned to ${location.code}` });
    if (errors.length) results.push(failed(c.row, errors));
    else ready.push({ ...c, itemId: item.id, locationId: location.id });
  }

  if (ready.length) {
    const recorded = await db.transaction(async (tx) => {
      const announce = await startBulk(tx);
      // The same per-item row lock a single movement takes, for every item in
      // the file at once, in id order so two imports can't deadlock.
      const itemIds = [...new Set(ready.map((r) => r.itemId))].sort();
      const locked = new Map(
        (
          await tx.execute(sql`
            SELECT i.id, i.archived, i.reorder_level, i.low_stock_dismissed_at
              FROM ${items} i
             WHERE i.id IN ${itemIds}
             ORDER BY i.id
               FOR UPDATE`)
        ).map((r) => [r.id, r])
      );
      // Archived since the check above: those rows fail, the rest go in.
      const insertable = [];
      for (const r of ready) {
        if (locked.get(r.itemId)?.archived) {
          results.push(failed(r.row, [{ field: 'sku', message: 'This item is archived; restore it before receiving stock' }]));
        } else insertable.push(r);
      }
      if (!insertable.length) return [];

      // Goal 10 re-arm, as for a single receipt: a dismissed alert clears once
      // the total is back above the reorder level. Receipts only add, so the
      // total after the whole file is what decides it.
      const dismissed = [...locked.values()].filter((i) => i.low_stock_dismissed_at && !i.archived);
      if (dismissed.length) {
        const ids = dismissed.map((i) => i.id);
        const totals = new Map(
          (
            await tx
              .select({ itemId: stockEffects.itemId, total: sql`sum(${stockEffects.delta})`.mapWith(Number) })
              .from(stockEffects)
              .where(inArray(stockEffects.itemId, ids))
              .groupBy(stockEffects.itemId)
          ).map((r) => [r.itemId, r.total])
        );
        const added = new Map();
        for (const r of insertable) added.set(r.itemId, (added.get(r.itemId) || 0) + r.data.quantity);
        const rearm = dismissed
          .filter((i) => (totals.get(i.id) || 0) + (added.get(i.id) || 0) > i.reorder_level)
          .map((i) => i.id);
        if (rearm.length) {
          await tx.update(items).set({ lowStockDismissedBy: null, lowStockDismissedAt: null }).where(inArray(items.id, rearm));
        }
      }

      // One statement, rows in file order, so the ledger keeps the file's order.
      const movements = await tx
        .insert(stockMovements)
        .values(
          insertable.map((r) => ({
            itemId: r.itemId,
            kind: MOVEMENT_KINDS.RECEIPT,
            quantity: r.data.quantity,
            locationId: r.locationId,
            note: r.data.note || null,
            recordedBy: user.id,
          }))
        )
        .returning({ id: stockMovements.id });
      await announce('receipts', movements.length, user.id);
      return insertable.map((r, i) => ({ ...r, movementId: movements[i].id }));
    });

    for (const r of recorded) {
      results.push({ line: r.row.line, sku: r.data.sku, status: 'imported', itemId: r.itemId, movementId: r.movementId });
    }
  }
  return report(results);
}

export const TEMPLATES = { items: ITEM_TEMPLATE, receipts: RECEIPT_TEMPLATE };
