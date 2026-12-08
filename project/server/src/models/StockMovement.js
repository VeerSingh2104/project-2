import mongoose from 'mongoose';
import { appendOnly } from './plugins/appendOnly.js';

export const MOVEMENT_KINDS = Object.freeze({
  RECEIPT: 'receipt',
  ISSUE: 'issue',
  TRANSFER: 'transfer',
  ADJUSTMENT: 'adjustment',
});

// The signed change each movement makes at each location it touches.
// A transfer is ONE document with two effects (-q at source, +q at
// destination), so it is atomic by construction: there is no state in which
// one end has been written and the other hasn't.
const effectSchema = new mongoose.Schema(
  {
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    delta: { type: Number, required: true },
  },
  { _id: false }
);

const stockMovementSchema = new mongoose.Schema({
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
  kind: { type: String, enum: Object.values(MOVEMENT_KINDS), required: true },
  // Positive for receipt/issue/transfer; signed (never 0) for adjustment.
  quantity: { type: Number, required: true },
  // Where it happened. For a transfer this is the source.
  location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
  toLocation: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null },
  // Derived from kind/quantity/location/toLocation when the movement is built
  // (see buildEffects). Stored so every stock question is one $unwind + $group.
  effects: { type: [effectSchema], required: true },
  reason: { type: String, trim: true, maxlength: 500 },
  note: { type: String, trim: true, maxlength: 500 },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now, immutable: true },
});

// Item history, in order.
stockMovementSchema.index({ item: 1, createdAt: 1, _id: 1 });
// On-hand per item per location.
stockMovementSchema.index({ 'effects.location': 1, item: 1 });
// Dashboard: movements today / this week / volume by kind over time.
stockMovementSchema.index({ createdAt: 1, kind: 1 });

appendOnly(stockMovementSchema, { modelLabel: 'The stock ledger' });

export const StockMovement = mongoose.model('StockMovement', stockMovementSchema);

// Single source of truth for how a movement changes stock.
export function buildEffects({ kind, quantity, location, toLocation }) {
  switch (kind) {
    case MOVEMENT_KINDS.RECEIPT:
      return [{ location, delta: quantity }];
    case MOVEMENT_KINDS.ISSUE:
      return [{ location, delta: -quantity }];
    case MOVEMENT_KINDS.ADJUSTMENT:
      return [{ location, delta: quantity }];
    case MOVEMENT_KINDS.TRANSFER:
      return [
        { location, delta: -quantity },
        { location: toLocation, delta: quantity },
      ];
    default:
      throw new Error(`Unknown movement kind: ${kind}`);
  }
}
