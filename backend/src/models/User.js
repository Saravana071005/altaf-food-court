import mongoose from 'mongoose';

export function normalizeUserRole(role) {
  if (role === 'OWNER' || role === 'ADMIN') return 'ADMIN';
  if (role === 'CHEF') return 'CHEF';
  if (role === 'WAITER') return 'WAITER';
  return role || 'STAFF';
}

const userSchema = new mongoose.Schema(
  {
    adminId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ['ADMIN', 'CHEF', 'WAITER', 'OWNER', 'STAFF'],
      default: 'ADMIN',
    },
    passwordHash: {
      type: String,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model('User', userSchema);
