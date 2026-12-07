import { Item } from '../models/Item.js';
import { ItemEvent } from '../models/ItemEvent.js';
import { Category } from '../models/Category.js';
import { HttpError } from '../utils/HttpError.js';
import { withTransaction } from '../utils/transaction.js';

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
