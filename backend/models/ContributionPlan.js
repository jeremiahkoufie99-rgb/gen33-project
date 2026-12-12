import mongoose from 'mongoose';

const contributionPlanSchema = new mongoose.Schema(
  {
    groupName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      immutable: true,
    },
    groupOwner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    frequency: {
      type: String,
      enum: ['daily', 'weekly', 'biweekly', 'monthly'],
      required: true,
      immutable: true,
    },
    amountPerMember: {
      type: Number,
      required: true,
      min: 0.01,
      max: 1_000_000_000,
      immutable: true,
    },
    startDate: {
      type: Date,
      required: true,
      immutable: true,
    },
    memberCount: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
      immutable: true,
    },
    members: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Member' }],
      required: true,
      validate: {
        validator: (members) => members.length >= 1 && members.length <= 100,
        message: 'A plan must contain between 1 and 100 members.',
      },
      immutable: true,
    },
    payoutOrder: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Member' }],
      required: true,
      validate: {
        validator: (order) => order.length >= 1 && order.length <= 100,
        message: 'Payout order must contain between 1 and 100 members.',
      },
      immutable: true,
    },
    cycleCount: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
      immutable: true,
    },
  },
  { timestamps: true },
);

contributionPlanSchema.index({ groupOwner: 1, createdAt: -1 });

export default mongoose.model('ContributionPlan', contributionPlanSchema);