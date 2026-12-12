import mongoose from 'mongoose';

const memberSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    customerUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      maxlength: 30,
    },
    susuGroup: {
      type: String,
      required: [true, 'Susu group name is required'],
      trim: true,
    },
    position: {
      type: Number, // payout order position in the rotation
      required: [true, 'Payout position is required'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'rejected'],
      default: 'pending',
    },
    identityVerificationStatus: {
      type: String,
      enum: ['unverified', 'pending_verification', 'verified', 'rejected', 'requires_manual_review'],
      default: 'unverified',
    },
    identityVerificationExpiresAt: { type: Date, default: null },
    phoneVerified: { type: Boolean, default: false },
    approvalStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    verificationReviewedAt: { type: Date, default: null },
    verificationReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvalReviewedAt: { type: Date, default: null },
    approvalReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    agreement: {
      status: { type: String, enum: ['pending', 'accepted'], default: 'pending' },
      acceptedAt: { type: Date, default: null },
      acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      policyVersion: { type: Number, default: null },
      terms: {
        contributionAmount: { type: Number, default: null },
        frequency: { type: String, default: null },
        periodCount: { type: Number, default: null },
        payoutPosition: { type: Number, default: null },
        paymentDeadline: { type: String, default: '' },
        defaultConsequences: { type: String, default: '' },
        requiresGuarantor: { type: Boolean, default: false },
        securityDepositRequired: { type: Boolean, default: false },
        securityDepositAmount: { type: Number, default: 0 },
        securityDepositDeductionsAllowed: { type: Boolean, default: false },
      },
    },
    guarantor: {
      name: { type: String, trim: true, maxlength: 80 },
      phone: { type: String, trim: true, maxlength: 30 },
      email: { type: String, trim: true, lowercase: true, maxlength: 254 },
      acceptanceStatus: { type: String, enum: ['pending', 'reported', 'accepted', 'declined'], default: 'pending' },
      reportedAt: { type: Date, default: null },
      acceptedAt: { type: Date, default: null },
      applicationStatus: { type: String, enum: ['not_submitted', 'pending', 'approved', 'rejected'], default: 'not_submitted' },
      reviewedAt: { type: Date, default: null },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewNote: { type: String, trim: true, maxlength: 500 },
      reviewHistory: {
        type: [{
          acceptanceStatus: { type: String, enum: ['pending', 'reported', 'accepted', 'declined'] },
          applicationStatus: { type: String, enum: ['not_submitted', 'pending', 'approved', 'rejected'] },
          changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
          changedAt: { type: Date, default: Date.now, required: true },
          note: { type: String, trim: true, maxlength: 500 },
        }],
        default: [],
      },
    },
    securityDeposit: {
      requiredAmount: { type: Number, default: 0, min: 0 },
      amountHeld: { type: Number, default: 0, min: 0 },
      amountRefunded: { type: Number, default: 0, min: 0 },
      amountDeducted: { type: Number, default: 0, min: 0 },
      status: { type: String, enum: ['not_required', 'pending', 'held', 'partially_refunded', 'refunded', 'partially_deducted', 'deducted'], default: 'not_required' },
      events: {
        type: [{
          action: { type: String, enum: ['received', 'refund', 'deduction'], required: true },
          amount: { type: Number, min: 0.01, required: true },
          evidenceReference: { type: String, trim: true, maxlength: 100 },
          reason: { type: String, trim: true, maxlength: 500 },
          authorizedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
          changedAt: { type: Date, default: Date.now, required: true },
        }],
        default: [],
      },
    },
    reviewHistory: {
      type: [{
        verificationStatus: { type: String, enum: ['pending', 'verified', 'rejected'] },
        approvalStatus: { type: String, enum: ['pending', 'approved', 'rejected'] },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        changedAt: { type: Date, default: Date.now, required: true },
        note: { type: String, trim: true, maxlength: 500 },
      }],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

memberSchema.index(
  { user: 1, email: 1 },
  { unique: true, name: 'unique_customer_email_per_collector' },
);

const Member = mongoose.model('Member', memberSchema);

export default Member;
