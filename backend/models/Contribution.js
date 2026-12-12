import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const contributionStatusEventSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['pending', 'confirmed', 'rejected', 'missed'], required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now, required: true },
    verificationReference: { type: String, trim: true, maxlength: 100 },
    verificationMethod: { type: String, enum: ['bank_statement', 'manual_receipt'] },
  },
  { _id: false },
);

const contributionSchema = new mongoose.Schema(
  {
    member: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
      immutable: true,
    },
    isDemo: {
      type: Boolean,
      default: false,
      immutable: true,
      validate: {
        validator: (value) => value === false,
        message: 'Demo contributions are no longer supported.',
      },
    },
    amount: {
      type: Number,
      required: [true, 'Contribution amount is required'],
      min: [0.01, 'Amount must be a positive number'],
      max: 1_000_000_000,
    },
    cycle: {
      type: Number, // which cycle/round of the Susu this belongs to
      required: [true, 'Cycle number is required'],
      min: 1,
    },
    transactionReference: {
      type: String,
      required: true,
      unique: true,
      default: () => `SUSU-${randomUUID()}`,
      trim: true,
      uppercase: true,
      maxlength: 80,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    requestId: {
      type: String,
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
    paidAt: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'rejected', 'missed'],
      default: 'pending',
    },
    statusHistory: { type: [contributionStatusEventSchema], default: [] },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  }
);

contributionSchema.pre('validate', function validateConfirmedPayment() {
  if (this.status === 'confirmed' && !this.paymentVerified && !this.providerVerified) {
    this.invalidate('status', 'A contribution cannot be confirmed without verified payment evidence.');
  }
  if (this.paymentVerified && (!this.verifiedAt || !this.verifiedBy || !this.verificationReference || !this.verificationMethod)) {
    this.invalidate('paymentVerified', 'Verified contributions require an administrator, timestamp, method and evidence reference.');
  }
});

contributionSchema.index(
  { recordedBy: 1, requestId: 1 },
  { unique: true, name: 'unique_contribution_request_per_collector' },
);
contributionSchema.index(
  { member: 1, cycle: 1 },
  {
    unique: true,
    name: 'unique_actual_contribution_per_member_cycle',
    partialFilterExpression: { isDemo: false, voidedAt: null },
  },
);
contributionSchema.index({ member: 1, paidAt: -1 });

const Contribution = mongoose.model('Contribution', contributionSchema);

export default Contribution;
