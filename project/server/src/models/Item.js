import mongoose from 'mongoose';

export const UNITS = ['each', 'box', 'pack', 'pair', 'kg', 'g', 'l', 'ml', 'm'];

// Note what is NOT here: no quantity field. On-hand stock is always derived
// from the stock-movement ledger, never stored on the item.
const itemSchema = new mongoose.Schema(
  {
    // Immutable after creation: it's the identifier used by CSV imports and
    // printed on shelves, so changing it would orphan external references.
    sku: { type: String, required: true, trim: true, uppercase: true, immutable: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    unit: { type: String, enum: UNITS, required: true },
    reorderLevel: { type: Number, required: true, min: 0 },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
    archived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Count of movements recorded. Not a quantity and never read for stock:
    // every movement bumps it so concurrent movements on one item conflict and
    // are serialised (see services/stockService.js).
    ledgerSeq: { type: Number, default: 0, select: false },
    // Goal 10: set when a manager dismisses this item's low-stock alert, and
    // cleared (re-armed) by any write that leaves the item ABOVE its reorder
    // level: a movement, or a lower reorder level. So the alert stays hidden
    // while stock stays low, and comes back after the next rise-then-fall.
    lowStockDismissal: {
      type: new mongoose.Schema(
        {
          by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
          at: { type: Date, required: true },
        },
        { _id: false }
      ),
      default: null,
    },
  },
  { timestamps: true }
);

itemSchema.index({ sku: 1 }, { unique: true });
itemSchema.index({ category: 1 });
itemSchema.index({ archived: 1, name: 1 });

export const Item = mongoose.model('Item', itemSchema);
