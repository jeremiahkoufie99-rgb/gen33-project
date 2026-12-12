import mongoose from 'mongoose';

const paymentScheduleSchema = new mongoose.Schema(
  {
    member: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
      immutable: true,
    },
    plan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ContributionPlan',
      default: null,
      immutable: true,
    },
    cycle: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
    },
    amountDue: {
      type: Number,
      required: true,
      min: 0.01,
      max: 1_000_000_000,
      immutable: true,
    },
    dueDate: {
      type: Date,
      required: true,
      immutable: true,
    },
    frequency: {
      type: String,
      enum: ['daily', 'weekly', 'biweekly', 'monthly'],
      default: null,
      immutable: true,
    },
    payoutDate: {
      type: Date,
      default: null,
      immutable: true,
    },
    payoutRecipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      default: null,
      immutable: true,
    },
    payoutPosition: {
      type: Number,
      min: 1,
      default: null,
      immutable: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
  },
  { timestamps: true },
);

paymentScheduleSchema.index(
  { member: 1, cycle: 1 },
  { unique: true, name: 'unique_member_payment_schedule_cycle' },
);

export default mongoose.model('PaymentSchedule', paymentScheduleSchema);
