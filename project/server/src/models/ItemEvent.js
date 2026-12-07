import mongoose from 'mongoose';
import { appendOnly } from './plugins/appendOnly.js';

// One entry in an item's timeline: creation, field edits, archive/restore,
// and staff notes all live here in a single ordered stream. Append-only.
export const ITEM_EVENT_TYPES = ['created', 'updated', 'archived', 'restored', 'note'];

const changeSchema = new mongoose.Schema(
  {
    field: { type: String, required: true },
    // Values are snapshotted as they read at the time (e.g. the category's
    // name then, not a live reference), so history stays true after renames.
    from: { type: mongoose.Schema.Types.Mixed },
    to: { type: mongoose.Schema.Types.Mixed },
  },
  { _id: false }
);

const itemEventSchema = new mongoose.Schema({
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
  type: { type: String, enum: ITEM_EVENT_TYPES, required: true },
  changes: { type: [changeSchema], default: undefined },
  note: { type: String, trim: true, maxlength: 2000 },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, default: Date.now, immutable: true },
});

itemEventSchema.index({ item: 1, at: 1, _id: 1 });

appendOnly(itemEventSchema, { modelLabel: 'Item history' });

export const ItemEvent = mongoose.model('ItemEvent', itemEventSchema);
