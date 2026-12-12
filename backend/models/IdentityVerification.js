import mongoose from 'mongoose';

const identityVerificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: ['unverified', 'pending_verification', 'verified', 'rejected', 'requires_manual_review'],
      default: 'unverified',
      index: true,
    },
    phoneNumber: { type: String, trim: true, maxlength: 16 },
    phoneStatus: {
      type: String,
      enum: ['unverified', 'pending', 'verified'],
      default: 'unverified',
    },
    phoneVerifiedAt: { type: Date, default: null },
    phoneConsentAt: { type: Date, default: null },
    consent: {
      grantedAt: { type: Date, default: null },
      privacyPolicyVersion: { type: String, trim: true, maxlength: 40 },
      privacyPolicyUrl: { type: String, trim: true, maxlength: 2048 },
    },
    provider: {
      name: { type: String, enum: ['smile_id', null], default: null },
      sessionReference: { type: String, trim: true, maxlength: 80 },
      jobId: { type: String, trim: true, maxlength: 120 },
      userId: { type: String, trim: true, maxlength: 120 },
      result: { type: String, enum: ['clear', 'attention', 'block', 'error', null], default: null },
      reason: { type: String, trim: true, maxlength: 120 },
      submittedAt: { type: Date, default: null },
      completedAt: { type: Date, default: null },
    },
    identityFingerprint: { type: String, select: false },
    possibleDuplicateOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IdentityVerification',
      default: null,
    },
    expiresAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewHistory: {
      type: [{
        action: { type: String, required: true, maxlength: 60 },
        fromStatus: { type: String, enum: ['unverified', 'pending_verification', 'verified', 'rejected', 'requires_manual_review'] },
        toStatus: { type: String, enum: ['unverified', 'pending_verification', 'verified', 'rejected', 'requires_manual_review'] },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        note: { type: String, trim: true, maxlength: 500 },
        at: { type: Date, default: Date.now, required: true },
      }],
      default: [],
    },
  },
  { timestamps: true },
);

identityVerificationSchema.index(
  { identityFingerprint: 1 },
  {
    unique: true,
    name: 'unique_verified_identity_fingerprint',
    partialFilterExpression: { identityFingerprint: { $type: 'string' } },
  },
);
identityVerificationSchema.index(
  { 'provider.jobId': 1 },
  {
    unique: true,
    sparse: true,
    name: 'unique_identity_provider_job',
  },
);
identityVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'identity_verification_retention' });

const IdentityVerification = mongoose.model('IdentityVerification', identityVerificationSchema);

export default IdentityVerification;