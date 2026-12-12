import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const payoutStatusEventSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['pending', 'paid'], required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now, required: true },
    verificationReference: { type: String, trim: true, maxlength: 100 },
    verificationMethod: { type: String, enum: ['bank_statement', 'manual_receipt'] },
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
    paymentVerified: { type: Boolean, default: false },
    verifiedAt: { type: Date, default: null },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verificationReference: { type: String, trim: true, maxlength: 100 },
    verificationMethod: { type: String, enum: ['bank_statement', 'manual_receipt'] },
    status: {
      type: String,
      enum: ['pending', 'paid'],
      default: 'pending',
    },
    paidAt: {
      type: Date,
      default: null,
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

payoutSchema.pre('validate', function validatePaidPayout() {
  if (this.status === 'paid' && !this.paymentVerified && !this.providerVerified) {
    this.invalidate('status', 'A payout cannot be marked paid without verified payment evidence.');
  }
  if (this.paymentVerified && (!this.verifiedAt || !this.verifiedBy || !this.verificationReference || !this.verificationMethod)) {
    this.invalidate('paymentVerified', 'Verified payouts require an administrator, timestamp, method and evidence reference.');
  }
});

payoutSchema.index(
  { member: 1, cycle: 1 },
  { unique: true, name: 'unique_member_payout_cycle' },
);

export default mongoose.model('Payout', payoutSchema);
