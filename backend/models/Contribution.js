import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const contributionSchema = new mongoose.Schema(
  {
    member: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
      immutable: true,
    },
    amount: {
      type: Number,
      required: [true, 'Contribution amount is required'],
      min: [0.01, 'Amount must be a positive number'],
      max: 1_000_000_000,
      immutable: true,
    },
    cycle: {
      type: Number, // which cycle/round of the Susu this belongs to
      required: [true, 'Cycle number is required'],
      min: 1,
      immutable: true,
    },
    transactionReference: {
      type: String,
      required: true,
      unique: true,
      default: () => `SUSU-${randomUUID()}`,
      immutable: true,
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
    paidAt: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'missed'],
      default: 'pending',
    },
    notes: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

contributionSchema.index(
  { recordedBy: 1, requestId: 1 },
  { unique: true, name: 'unique_contribution_request_per_collector' },
);
contributionSchema.index(
  { member: 1, cycle: 1 },
  { unique: true, name: 'unique_contribution_per_member_cycle' },
);
contributionSchema.index({ member: 1, paidAt: -1 });

const Contribution = mongoose.model('Contribution', contributionSchema);

export default Contribution;
