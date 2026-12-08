import mongoose from 'mongoose';

// A short, manager-maintained list. Items reference a category by id rather
// than storing free text, so "Fasteners" and "fasteners " can't both exist.
const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    // Who last created/changed it: lets realtime notifications name the person
    // and skip echoing someone's own change back to them.
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// Case-insensitive uniqueness, enforced by the database.
categorySchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const Category = mongoose.model('Category', categorySchema);
