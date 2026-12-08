import mongoose from 'mongoose';

export const LOCATION_TYPES = ['warehouse', 'retail', 'site'];

const locationSchema = new mongoose.Schema(
  {
    // Short code used in CSV files and compact UI, e.g. "WH1".
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 12 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: LOCATION_TYPES, required: true },
    address: { type: String, trim: true, maxlength: 200, default: '' },
    // Who last created/changed it (see Category.updatedBy).
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

locationSchema.index({ code: 1 }, { unique: true });
locationSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const Location = mongoose.model('Location', locationSchema);
