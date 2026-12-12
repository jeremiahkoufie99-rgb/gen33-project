import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  member: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true, immutable: true },
  schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentSchedule', required: true, immutable: true },
  type: { type: String, enum: ['payment_reminder', 'payment_due', 'payment_overdue', 'default_review'], required: true, immutable: true },
  title: { type: String, required: true, maxlength: 120, immutable: true },
  message: { type: String, required: true, maxlength: 500, immutable: true },
  dedupeKey: { type: String, required: true, immutable: true },
  readAt: { type: Date, default: null },
}, { timestamps: true });

notificationSchema.index({ recipient: 1, dedupeKey: 1 }, { unique: true });
notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);