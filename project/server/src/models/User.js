import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const ROLES = Object.freeze({
  MANAGER: 'manager',
  STAFF: 'staff',
});

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true, // enforced by a unique index in the database
      lowercase: true,
      trim: true,
    },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: Object.values(ROLES), required: true },
    active: { type: Boolean, default: true },
    // Tokens issued before this moment are rejected (see requireAuth), so
    // changing the password signs out every other session.
    passwordChangedAt: { type: Date, select: false },
    // Many-to-many with Location, stored as an array on the user side.
    // Only meaningful for staff: managers can act at every location.
    assignedLocations: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Location' }],
    // Manager who created or last changed this account; empty for self sign-up.
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// "Which staff are assigned to location X?" is a multikey index lookup.
userSchema.index({ assignedLocations: 1 });

userSchema.methods.checkPassword = function checkPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.statics.hashPassword = function hashPassword(plain) {
  return bcrypt.hash(plain, 10);
};

// Shape sent to the client: never includes the password hash.
userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    email: this.email,
    name: this.name,
    role: this.role,
    active: this.active,
    assignedLocations: (this.assignedLocations || []).map((loc) =>
      // Works whether or not the field was populated.
      loc?._id ? { id: loc._id.toString(), code: loc.code, name: loc.name } : loc.toString()
    ),
  };
};

// True if this user may record movements at the given location.
userSchema.methods.canActAt = function canActAt(locationId) {
  if (this.role === ROLES.MANAGER) return true;
  const target = locationId.toString();
  return this.assignedLocations.some((loc) => (loc._id ?? loc).toString() === target);
};

export const User = mongoose.model('User', userSchema);
