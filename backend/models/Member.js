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
      trim: true,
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
