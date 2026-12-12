import mongoose from 'mongoose';

const followUpEventSchema = new mongoose.Schema({
  status: { type: String, enum: ['contacted', 'repayment_arranged', 'resolved'], required: true },
  notes: { type: String, required: true, trim: true, maxlength: 1000 },
  arrangementAmount: { type: Number, min: 0 },
  arrangementDueDate: { type: Date },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  changedAt: { type: Date, default: Date.now, required: true },
}, { _id: true });

const defaultCaseSchema = new mongoose.Schema({
  member: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true, immutable: true },
  schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentSchedule', required: true, immutable: true },
  payout: { type: mongoose.Schema.Types.ObjectId, ref: 'Payout', required: true, immutable: true },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  amountDue: { type: Number, required: true, min: 0.01 },
  outstandingAmount: { type: Number, required: true, min: 0.01 },
  status: { type: String, enum: ['open', 'resolved'], default: 'open' },
  followUpStatus: { type: String, enum: ['new', 'contacted', 'repayment_arranged', 'resolved'], default: 'new' },
  detectedAt: { type: Date, default: Date.now, immutable: true },
  followUpHistory: { type: [followUpEventSchema], default: [] },
}, { timestamps: true });

defaultCaseSchema.index({ schedule: 1 }, { unique: true });
defaultCaseSchema.index({ owner: 1, status: 1, detectedAt: -1 });

export default mongoose.model('DefaultCase', defaultCaseSchema);