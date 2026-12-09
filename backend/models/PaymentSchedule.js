import mongoose from 'mongoose';

const paymentScheduleSchema = new mongoose.Schema(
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
