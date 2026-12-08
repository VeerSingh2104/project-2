import { Item } from '../models/Item.js';
import { HttpError } from '../utils/HttpError.js';
import { withTransaction } from '../utils/transaction.js';
import { totalOnHand } from './stockService.js';

/**
 * Goal 10: low-stock alerts.
 *
 * An item is low when its on-hand quantity, summed across every location, is
 * at or below its reorder level. Archived items are left out: they are off the
 * day-to-day lists and can't be restocked until restored.
 *
 * Alerts are not stored. "Low" is computed from the ledger on every request,
 * exactly as the item list's low-stock filter does. The only stored state is a
 * manager's dismissal (Item.lowStockDismissal), and every write that leaves the
 * item above its reorder level clears it (see stockService.recordMovement and
 * itemService.updateItem). So a dismissed alert reappears after stock rises
 * above the level and falls back, and not before.
 */

// MongoDB stage, kept here only until alerts move to Postgres (step 2).
const STOCK_LOOKUP = {
  $lookup: {
    from: 'stockmovements',
    let: { itemId: '$_id' },
    pipeline: [
      { $match: { $expr: { $eq: ['$item', '$$itemId'] } } },
      { $unwind: '$effects' },
      { $group: { _id: '$effects.location', qty: { $sum: '$effects.delta' } } },
    ],
    as: 'stock',
  },
};

// Shared start of both queries: active items that are low right now.
const LOW_ITEMS = [
  { $match: { archived: false } },
  STOCK_LOOKUP,
  { $set: { onHand: { $sum: '$stock.qty' } } },
  { $match: { $expr: { $lte: ['$onHand', '$reorderLevel'] } } },
  { $set: { dismissed: { $ne: [{ $ifNull: ['$lowStockDismissal', null] }, null] } } },
];

function countsFrom(groups) {
  const counts = { active: 0, dismissed: 0 };
  for (const g of groups) counts[g._id ? 'dismissed' : 'active'] = g.n;
  return counts;
}

// Just the numbers, for the badge in the navigation.
export async function alertCounts() {
  const groups = await Item.aggregate([...LOW_ITEMS, { $group: { _id: '$dismissed', n: { $sum: 1 } } }]);
  return countsFrom(groups);
}

/**
 * One page of alerts, most urgent first: out of stock, then by how full the
 * shelf is relative to its reorder level (2 of 50 before 4 of 5), then name.
 */
export async function listAlerts({ status, page, pageSize }) {
  const [result] = await Item.aggregate([
    ...LOW_ITEMS,
    {
      $facet: {
        counts: [{ $group: { _id: '$dismissed', n: { $sum: 1 } } }],
        rows: [
          { $match: { dismissed: status === 'dismissed' } },
          {
            $set: {
              // onHand > 0 here implies reorderLevel > 0, so no division by zero.
              fill: { $cond: [{ $lte: ['$onHand', 0] }, 0, { $divide: ['$onHand', '$reorderLevel'] }] },
            },
          },
          { $sort: { fill: 1, name: 1, _id: 1 } },
          { $skip: (page - 1) * pageSize },
          { $limit: pageSize },
          { $lookup: { from: 'categories', localField: 'category', foreignField: '_id', as: 'category' } },
          { $lookup: { from: 'users', localField: 'lowStockDismissal.by', foreignField: '_id', as: 'dismissedBy' } },
          {
            $project: {
              sku: 1,
              name: 1,
              unit: 1,
              reorderLevel: 1,
              onHand: 1,
              lowStockDismissal: 1,
              category: { $first: '$category' },
              dismissedBy: { $first: '$dismissedBy' },
            },
          },
        ],
      },
    },
  ]).collation({ locale: 'en', strength: 2 });

  const counts = countsFrom(result.counts);
  const total = counts[status];
  return { rows: result.rows, counts, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/**
 * Hide an item's alert until it next rises above its reorder level.
 *
 * Checks and writes inside one transaction: the write to the item document
 * conflicts with any movement committed meanwhile (movements write the same
 * document), so the check is re-run on fresh stock rather than dismissing an
 * alert that a concurrent receipt has already resolved.
 */
export async function dismissAlert(itemId, actor) {
  return withTransaction(async (session) => {
    const item = await Item.findById(itemId).session(session);
    if (!item) throw HttpError.notFound('Item not found');
    if (item.archived) throw HttpError.conflict('Archived items have no low-stock alert');

    const onHand = await totalOnHand(itemId, { session });
    if (onHand > item.reorderLevel) {
      throw HttpError.conflict(`Stock (${onHand}) is above the reorder level (${item.reorderLevel}); there is no alert to dismiss`);
    }
    // Already dismissed: keep the original who and when.
    if (item.lowStockDismissal) return item;

    item.lowStockDismissal = { by: actor._id, at: new Date() };
    // Not an edit of the item itself, so updatedAt is left alone.
    await item.save({ session, timestamps: false });
    return item;
  });
}

// Undo a dismissal made by mistake: the alert shows again straight away.
export async function reopenAlert(itemId) {
  const item = await Item.findOneAndUpdate(
    { _id: itemId },
    { $set: { lowStockDismissal: null } },
    { timestamps: false, returnDocument: 'after' }
  );
  if (!item) throw HttpError.notFound('Item not found');
  return item;
}
