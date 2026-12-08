import { Item } from '../models/Item.js';
import { ItemEvent } from '../models/ItemEvent.js';
import { Category } from '../models/Category.js';
import { HttpError } from '../utils/HttpError.js';
import { withTransaction } from '../utils/transaction.js';
import { totalOnHand } from './stockService.js';

// Every write to an item happens in the same transaction as the timeline event
// that describes it, so there can never be an item change without its history
// entry (or a history entry for a change that didn't happen).

const TRACKED_FIELDS = ['name', 'description', 'unit', 'reorderLevel', 'category'];

async function requireCategory(categoryId, session) {
  const category = await Category.findById(categoryId).session(session);
  if (!category) throw HttpError.badRequest('Category does not exist');
  return category;
}

export async function createItem(data, actor) {
  return withTransaction(async (session) => {
    await requireCategory(data.category, session);
    const [item] = await Item.create([{ ...data, createdBy: actor._id }], { session });
    await ItemEvent.create([{ item: item._id, type: 'created', actor: actor._id }], { session });
    return item;
  });
}

export async function updateItem(itemId, patch, actor) {
  return withTransaction(async (session) => {
    const item = await Item.findById(itemId).populate('category', 'name').session(session);
    if (!item) throw HttpError.notFound('Item not found');

    const changes = [];
    for (const field of TRACKED_FIELDS) {
      if (patch[field] === undefined) continue;

      if (field === 'category') {
        if (item.category._id.toString() === patch.category) continue;
        const newCategory = await requireCategory(patch.category, session);
        changes.push({ field, from: item.category.name, to: newCategory.name });
        item.category = newCategory._id;
      } else {
        if (item[field] === patch[field]) continue;
        changes.push({ field, from: item[field], to: patch[field] });
        item[field] = patch[field];
      }
    }

    // A no-op edit leaves no trace in the timeline.
    if (changes.length === 0) return item;

    // Goal 10 re-arm: a lower reorder level can lift the item out of "low".
    // Then the dismissed alert has ended, and a later drop is a new alert.
    if (item.lowStockDismissal && changes.some((c) => c.field === 'reorderLevel')) {
      if ((await totalOnHand(item._id, { session })) > item.reorderLevel) item.lowStockDismissal = null;
    }

    await item.save({ session });
    await ItemEvent.create([{ item: item._id, type: 'updated', changes, actor: actor._id }], { session });
    return item;
  });
}

export async function setArchived(itemId, archived, actor) {
  return withTransaction(async (session) => {
    const item = await Item.findById(itemId).session(session);
    if (!item) throw HttpError.notFound('Item not found');
    if (item.archived === archived) {
      throw HttpError.conflict(archived ? 'Item is already archived' : 'Item is not archived');
    }

    item.archived = archived;
    item.archivedAt = archived ? new Date() : null;
    await item.save({ session });
    await ItemEvent.create(
      [{ item: item._id, type: archived ? 'archived' : 'restored', actor: actor._id }],
      { session }
    );
    return item;
  });
}

// ---- Timeline (goal 9) ----

// The item's full timeline, oldest first: creation, field changes, archive and
// restore, and notes, in one ordered stream. Ties on `at` are broken by _id so
// the order is stable.
export async function itemTimeline(itemId) {
  const exists = await Item.exists({ _id: itemId });
  if (!exists) throw HttpError.notFound('Item not found');
  return ItemEvent.find({ item: itemId })
    .sort({ at: 1, _id: 1 })
    .populate('actor', 'name role')
    .lean();
}

// Anyone signed in can leave a note, on active or archived items alike: a note
// is history, not a stock movement. A single insert, so no transaction needed;
// like every timeline entry it can never be edited or deleted afterwards.
export async function addNote(itemId, text, actor) {
  const exists = await Item.exists({ _id: itemId });
  if (!exists) throw HttpError.notFound('Item not found');
  const event = await ItemEvent.create({ item: itemId, type: 'note', note: text, actor: actor._id });
  return event.populate('actor', 'name role');
}
