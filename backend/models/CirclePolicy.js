import mongoose from 'mongoose';

const circlePolicySchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  groupName: { type: String, required: true, trim: true, maxlength: 80 },
  contributionAmount: { type: Number, required: true, min: 0.01, max: 1_000_000_000 },
  frequency: { type: String, enum: ['weekly', 'biweekly', 'monthly'], required: true },
  periodCount: { type: Number, required: true, min: 1, max: 600 },
  paymentDeadline: { type: String, required: true, trim: true, maxlength: 120 },
  defaultConsequences: { type: String, required: true, trim: true, maxlength: 1000 },
  requiresGuarantor: { type: Boolean, default: false },
  securityDepositRequired: { type: Boolean, default: false },
  securityDepositAmount: { type: Number, default: 0, min: 0, max: 1_000_000_000 },
  securityDepositDeductionsAllowed: { type: Boolean, default: false },
  version: { type: Number, required: true, default: 1, min: 1 },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

circlePolicySchema.index({ owner: 1, groupName: 1 }, { unique: true });

export default mongoose.model('CirclePolicy', circlePolicySchema);