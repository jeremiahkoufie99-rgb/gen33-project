import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const payoutStatusEventSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['pending', 'paid'], required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now, required: true },
  },
  { _id: false },
);

const payoutSchema = new mongoose.Schema(
  {
    member: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
      immutable: true,
    },
    cycle: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
      max: 1_000_000_000,
      immutable: true,
    },
    payoutReference: {
      type: String,
      required: true,
      unique: true,
      default: () => `PAYOUT-${randomUUID()}`,
      immutable: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    method: {
      type: String,
      enum: ['manual'],
      default: 'manual',
      immutable: true,
    },
    providerVerified: {
      type: Boolean,
      default: false,
      immutable: true,
    },
    status: {
      type: String,
      enum: ['pending', 'paid'],
      default: 'paid',
    },
    paidAt: {
      type: Date,
      default: Date.now,
    },
    statusHistory: { type: [payoutStatusEventSchema], default: [] },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  { timestamps: true },
);

payoutSchema.index(
  { member: 1, cycle: 1 },
  { unique: true, name: 'unique_member_payout_cycle' },
);

export default mongoose.model('Payout', payoutSchema);
