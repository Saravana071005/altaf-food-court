import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    alternateNames: {
      type: [String],
      default: [],
    },
    mobileNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      match: /^[6-9]\d{9}$/,
    },
    firstOrderDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    lastOrderDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    totalOrders: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    totalAmountSpent: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

customerSchema.index({ name: 1 });
customerSchema.index({ lastOrderDate: -1 });

export const Customer = mongoose.models.Customer || mongoose.model('Customer', customerSchema);
