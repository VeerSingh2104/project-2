import { asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { categories, itemEvents, items, users } from '../db/schema.js';
import { totalOnHand } from '../db/stock.js';
import { HttpError } from '../utils/HttpError.js';

// Every write to an item happens in the same transaction as the timeline event
// that describes it, so there can never be an item change without its history
// entry (or a history entry for a change that didn't happen).

const TRACKED_FIELDS = ['name', 'description', 'unit', 'reorderLevel', 'category'];

const withCategory = { ...getTableColumns(items), categoryName: categories.name };

// The item plus its category's name, or null. With `lock`, the item row is
// locked FOR UPDATE until the transaction ends: item edits, archive/restore,
// alert dismissals and stock movements all take this lock, so they happen one
// at a time per item and each sees the others' committed result.
export async function findItem(itemId, tx = db, { lock = false } = {}) {
  // Lock only the item row (never its category, which other items share).
  // A separate statement because Drizzle writes FOR UPDATE OF with the schema
  // name, which Postgres rejects.
  if (lock) await tx.execute(sql`SELECT 1 FROM ${items} WHERE id = ${itemId} FOR UPDATE`);
  const [item] = await tx
    .select(withCategory)
    .from(items)
    .innerJoin(categories, eq(categories.id, items.categoryId))
    .where(eq(items.id, itemId));
  return item ?? null;
}

async function requireCategory(categoryId, tx) {
  const [category] = await tx.select().from(categories).where(eq(categories.id, categoryId));
  if (!category) throw HttpError.badRequest('Category does not exist');
  return category;
}

export async function createItem(data, actor) {
  return db.transaction(async (tx) => {
    await requireCategory(data.category, tx);
    // A duplicate SKU is a 409 from the unique index (see the error handler).
    const [item] = await tx
      .insert(items)
      .values({
        sku: data.sku,
        name: data.name,
        description: data.description,
        unit: data.unit,
        reorderLevel: data.reorderLevel,
        categoryId: data.category,
        createdBy: actor.id,
      })
      .returning({ id: items.id });
    await tx.insert(itemEvents).values({ itemId: item.id, type: 'created', actorId: actor.id });
    return findItem(item.id, tx);
  });
}

export async function updateItem(itemId, patch, actor) {
  return db.transaction(async (tx) => {
    const item = await findItem(itemId, tx, { lock: true });
    if (!item) throw HttpError.notFound('Item not found');

    const changes = [];
    const set = {};
    for (const field of TRACKED_FIELDS) {
      if (patch[field] === undefined) continue;

      if (field === 'category') {
        if (item.categoryId === patch.category) continue;
        const newCategory = await requireCategory(patch.category, tx);
        changes.push({ field, from: item.categoryName, to: newCategory.name });
        set.categoryId = newCategory.id;
      } else {
        if (item[field] === patch[field]) continue;
        changes.push({ field, from: item[field], to: patch[field] });
        set[field] = patch[field];
      }
    }

    // A no-op edit leaves no trace in the timeline.
    if (changes.length === 0) return item;

    // Goal 10 re-arm: a lower reorder level can lift the item out of "low".
    // Then the dismissed alert has ended, and a later drop is a new alert.
    if (item.lowStockDismissedAt && set.reorderLevel !== undefined) {
      if ((await totalOnHand(itemId, tx)) > set.reorderLevel) {
        set.lowStockDismissedBy = null;
        set.lowStockDismissedAt = null;
      }
    }

    await tx.update(items).set({ ...set, updatedAt: new Date() }).where(eq(items.id, itemId));
    await tx.insert(itemEvents).values({ itemId, type: 'updated', changes, actorId: actor.id });
    return findItem(itemId, tx);
  });
}

export async function setArchived(itemId, archived, actor) {
  return db.transaction(async (tx) => {
    const item = await findItem(itemId, tx, { lock: true });
    if (!item) throw HttpError.notFound('Item not found');
    if (item.archived === archived) {
      throw HttpError.conflict(archived ? 'Item is already archived' : 'Item is not archived');
    }

    const now = new Date();
    await tx
      .update(items)
      .set({ archived, archivedAt: archived ? now : null, updatedAt: now })
      .where(eq(items.id, itemId));
    await tx.insert(itemEvents).values({ itemId, type: archived ? 'archived' : 'restored', actorId: actor.id });
    return findItem(itemId, tx);
  });
}

// ---- Timeline (goal 9) ----

const eventColumns = {
  id: itemEvents.id,
  type: itemEvents.type,
  at: itemEvents.at,
  changes: itemEvents.changes,
  note: itemEvents.note,
  actor: { id: users.id, name: users.name, role: users.role },
};

async function requireItem(itemId) {
  const [found] = await db.select({ id: items.id }).from(items).where(eq(items.id, itemId));
  if (!found) throw HttpError.notFound('Item not found');
}

// The item's full timeline, oldest first: creation, field changes, archive and
// restore, and notes, in one ordered stream. Ties on `at` are broken by
// insertion order (seq), so the order is stable.
export async function itemTimeline(itemId) {
  await requireItem(itemId);
  return db
    .select(eventColumns)
    .from(itemEvents)
    .innerJoin(users, eq(users.id, itemEvents.actorId))
    .where(eq(itemEvents.itemId, itemId))
    .orderBy(asc(itemEvents.at), asc(itemEvents.seq));
}

// Anyone signed in can leave a note, on active or archived items alike: a note
// is history, not a stock movement. A single insert, so no transaction needed;
// like every timeline entry it can never be edited or deleted afterwards (the
// database refuses: see migrations/0001_init.sql).
export async function addNote(itemId, text, actor) {
  await requireItem(itemId);
  const [event] = await db.insert(itemEvents).values({ itemId, type: 'note', note: text, actorId: actor.id }).returning();
  return { ...event, actor: { id: actor.id, name: actor.name, role: actor.role } };
}

