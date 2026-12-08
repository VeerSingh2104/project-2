import mongoose from 'mongoose';
import { Item } from '../models/Item.js';

const { ObjectId } = mongoose.Types;

// Escapes user input so it is matched literally inside a regex:
// searching "1/2\" (13mm)" must not be parsed as a pattern.
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Adds `stock`: [{ _id: locationId, qty }] per item, summed from the ledger.
// Shared with the low-stock alerts so both agree on what "on hand" means.
export const STOCK_LOOKUP = {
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

const SORT_FIELDS = {
  name: 'name',
  reorderLevel: 'reorderLevel',
  // With a location filter, "on hand" means on hand at that location.
  onHand: 'sortOnHand',
};

/**
 * The item list, entirely in one aggregation so search, filters, sorting and
 * pagination all happen in the database rather than in the browser.
 *
 * Because on-hand is never stored, it's computed here per item by summing its
 * ledger effects. That is what lets us filter and sort by stock at all; the
 * cost is that every list request reads the movements of every item that
 * survives the cheap filters (see docs/schema.md, "what breaks at 100x").
 */
export async function listItems({ q, category, location, archived, lowStock, sort, dir, page, pageSize }) {
  // 1. Cheap filters on the item itself, first, so the ledger lookup runs on as few items as possible.
  const match = {};
  if (archived !== 'all') match.archived = archived === 'true';
  if (category) match.category = new ObjectId(category);
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    match.$or = [{ name: re }, { sku: re }];
  }

  const locationId = location ? new ObjectId(location) : null;

  const pipeline = [
    { $match: match },

    // 2. Stock per location for each item, summed from the ledger.
    STOCK_LOOKUP,
    {
      $set: {
        onHand: { $sum: '$stock.qty' },
        locationOnHand: locationId
          ? {
              $sum: {
                $map: {
                  input: { $filter: { input: '$stock', cond: { $eq: ['$$this._id', locationId] } } },
                  in: '$$this.qty',
                },
              },
            }
          : null,
      },
    },
    // Low stock is judged on the total across all locations (goal 10).
    { $set: { lowStock: { $lte: ['$onHand', '$reorderLevel'] } } },
    { $set: { sortOnHand: locationId ? '$locationOnHand' : '$onHand' } },
  ];

  // 3. Filters that depend on stock.
  // Location filter = items that currently have stock at that location.
  if (locationId) pipeline.push({ $match: { locationOnHand: { $gt: 0 } } });
  if (lowStock) pipeline.push({ $match: { lowStock: true } });

  // 4. Sort (with _id as a tie-breaker so pages never overlap or skip rows),
  //    then count and page in one round trip.
  const direction = dir === 'desc' ? -1 : 1;
  pipeline.push(
    { $sort: { [SORT_FIELDS[sort]]: direction, _id: 1 } },
    {
      $facet: {
        total: [{ $count: 'n' }],
        rows: [
          { $skip: (page - 1) * pageSize },
          { $limit: pageSize },
          { $lookup: { from: 'categories', localField: 'category', foreignField: '_id', as: 'category' } },
          { $set: { category: { $first: '$category' } } },
          { $project: { stock: 0, sortOnHand: 0, ledgerSeq: 0 } },
        ],
      },
    }
  );

  // Case-insensitive ordering for names ("apple" next to "Apple").
  const [result] = await Item.aggregate(pipeline).collation({ locale: 'en', strength: 2 });
  const total = result.total[0]?.n ?? 0;
  return {
    rows: result.rows,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
