import mongoose from 'mongoose';
import { Item } from '../models/Item.js';
import { Location } from '../models/Location.js';
import { ROLES, canActAt } from '../db/users.js';
import { StockMovement, MOVEMENT_KINDS, buildEffects } from '../models/StockMovement.js';
import { HttpError } from '../utils/HttpError.js';
import { withTransaction } from '../utils/transaction.js';

const { ObjectId } = mongoose.Types;

// On-hand quantity per location for one item, summed from the ledger.
// Returns a Map of locationId (string) -> quantity, zero rows omitted.
export async function onHandByLocation(itemId, { session } = {}) {
  const rows = await StockMovement.aggregate([
    { $match: { item: new ObjectId(String(itemId)) } },
    { $unwind: '$effects' },
    { $group: { _id: '$effects.location', qty: { $sum: '$effects.delta' } } },
  ]).session(session ?? null);
  return new Map(rows.filter((r) => r.qty !== 0).map((r) => [r._id.toString(), r.qty]));
}

// Total on hand across every location.
export async function totalOnHand(itemId, options) {
  const byLocation = await onHandByLocation(itemId, options);
  return [...byLocation.values()].reduce((a, b) => a + b, 0);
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
 *  1. claims the item (bumps a counter on the item document), which also
 *     confirms the item exists and isn't archived;
 *  2. sums the ledger for the affected locations;
 *  3. refuses the movement if any location would go below zero;
 *  4. re-arms a dismissed low-stock alert if stock ends above reorder level;
 *  5. appends the movement.
 *
 * Why step 1: MongoDB transactions use snapshot isolation, so two concurrent
 * issues could each read "10 on hand", each pass the check, and together take
 * the shelf to -10 (write skew). Making every movement for an item write the
 * same document turns that race into a write conflict; the driver retries the
 * loser, which then re-reads the up-to-date balance. Net effect: movements for
 * the same item are serialised, movements for different items run in parallel.
 */
export async function recordMovement(itemId, input, user) {
  const { kind, quantity, location, toLocation = null, reason, note } = input;
  assertAllowed(user, { kind, location });

  return withTransaction(async (session) => {
    const item = await Item.findOneAndUpdate(
      { _id: itemId },
      { $inc: { ledgerSeq: 1 } },
      { session, timestamps: false, returnDocument: 'after' }
    );
    if (!item) throw HttpError.notFound('Item not found');
    if (item.archived) {
      throw HttpError.conflict('This item is archived; restore it before recording movements');
    }

    const locationIds = [location, toLocation].filter(Boolean);
    const found = await Location.countDocuments({ _id: { $in: locationIds } }).session(session);
    if (found !== locationIds.length) throw HttpError.badRequest('Location does not exist');

    const effects = buildEffects({ kind, quantity, location, toLocation });
    const onHand = await onHandByLocation(itemId, { session });
    const shortfalls = effects
      .map((e) => {
        const before = onHand.get(String(e.location)) || 0;
        return { location: String(e.location), before, after: before + e.delta };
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
    if (item.lowStockDismissal && totalAfter > item.reorderLevel) {
      await Item.updateOne({ _id: itemId }, { $set: { lowStockDismissal: null } }, { session, timestamps: false });
    }

    const [movement] = await StockMovement.create(
      [{ item: itemId, kind, quantity, location, toLocation, effects, reason, note, recordedBy: user._id }],
      { session }
    );
    return movement;
  });
}

// Full history for an item, oldest first, each row carrying the item's total
// on hand (across all locations) after that movement.
export async function movementHistory(itemId) {
  const rows = await StockMovement.aggregate([
    { $match: { item: new ObjectId(String(itemId)) } },
    { $sort: { createdAt: 1, _id: 1 } },
    { $set: { netChange: { $sum: '$effects.delta' } } },
    {
      $setWindowFields: {
        sortBy: { createdAt: 1, _id: 1 },
        output: { totalAfter: { $sum: '$netChange', window: { documents: ['unbounded', 'current'] } } },
      },
    },
  ]);
  return StockMovement.populate(rows, [
    { path: 'location', select: 'code name' },
    { path: 'toLocation', select: 'code name' },
    { path: 'recordedBy', select: 'name email' },
  ]);
}
