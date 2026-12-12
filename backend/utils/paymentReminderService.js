import Contribution from '../models/Contribution.js';
import DefaultCase from '../models/DefaultCase.js';
import Notification from '../models/Notification.js';
import PaymentSchedule from '../models/PaymentSchedule.js';
import Payout from '../models/Payout.js';
import { getScheduleStatus } from './paymentSchedule.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const utcDay = (date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

export const reminderStageFor = (dueDate, now = new Date()) => {
  const daysUntilDue = Math.floor((utcDay(new Date(dueDate)) - utcDay(now)) / DAY_MS);
  if (daysUntilDue >= 1 && daysUntilDue <= 3) return 'payment_reminder';
  if (daysUntilDue === 0) return 'payment_due';
  if (daysUntilDue < 0) return 'payment_overdue';
  return null;
};

const storeNotification = async ({ recipient, member, schedule, type, title, message }) => {
  const dateSuffix = type === 'payment_overdue' ? `:${utcDay(new Date()).toString()}` : '';
  const dedupeKey = `${schedule._id}:${type}${dateSuffix}`;
  await Notification.updateOne(
    { recipient, dedupeKey },
    { $setOnInsert: { recipient, member: member._id, schedule: schedule._id, type, title, message, dedupeKey } },
    { upsert: true },
  );
};

export const processPaymentReminders = async (now = new Date()) => {
  const startOfToday = utcDay(now);
  const endOfReminderWindow = new Date(startOfToday + 4 * DAY_MS);
  const schedules = await PaymentSchedule.find({ dueDate: { $lt: endOfReminderWindow } })
    .populate('member', 'name user customerUser susuGroup')
    .lean();
  if (schedules.length === 0) return { reminders: 0, defaults: 0 };

  const memberIds = [...new Set(schedules.map((schedule) => schedule.member._id.toString()))];
  const contributions = await Contribution.aggregate([
    { $match: {
      member: { $in: schedules.map((schedule) => schedule.member._id) },
      cycle: { $in: schedules.map((schedule) => schedule.cycle) },
      status: 'confirmed',
      $or: [{ paymentVerified: true }, { providerVerified: true }],
      isDemo: { $ne: true },
      voidedAt: null,
    } },
    { $group: {
      _id: { member: '$member', cycle: '$cycle' },
      amountCents: { $sum: { $round: [{ $multiply: ['$amount', 100] }, 0] } },
    } },
  ]);
  const paidAmounts = new Map(contributions.map((item) => [
    `${item._id.member}:${item._id.cycle}`,
    item.amountCents / 100,
  ]));
  const payouts = await Payout.find({
    member: { $in: schedules.map((schedule) => schedule.member._id) },
    status: 'paid',
    $or: [{ paymentVerified: true }, { providerVerified: true }],
  }).select('member cycle').lean();

  let reminders = 0;
  let defaults = 0;
  for (const schedule of schedules) {
    const member = schedule.member;
    const received = paidAmounts.get(`${member._id}:${schedule.cycle}`) || 0;
    const payout = payouts.find((item) => item.member.toString() === member._id.toString() && item.cycle < schedule.cycle);
    const status = getScheduleStatus(
      schedule,
      received > 0 ? { amount: received, status: 'confirmed' } : null,
      now,
      Boolean(payout),
    );
    if (status.outstandingAmount <= 0) continue;

    const stage = reminderStageFor(schedule.dueDate, now);
    if (stage) {
      const title = stage === 'payment_reminder'
        ? 'Contribution due soon'
        : stage === 'payment_due'
          ? 'Contribution due today'
          : 'Contribution overdue';
      const message = `Cycle ${schedule.cycle} has GH₵${status.outstandingAmount.toFixed(2)} outstanding; deadline ${new Date(schedule.dueDate).toISOString().slice(0, 10)}.`;
      const recipients = new Set([member.customerUser?.toString(), member.user?.toString()].filter(Boolean));
      for (const recipient of recipients) {
        await storeNotification({ recipient, member, schedule, type: stage, title, message });
        reminders += 1;
      }
    }

    if (status.status === 'defaulted' && payout) {
      const defaultCase = await DefaultCase.findOneAndUpdate(
        { schedule: schedule._id },
          { $set: { outstandingAmount: status.outstandingAmount }, $setOnInsert: {
          member: member._id,
          schedule: schedule._id,
          payout: payout._id,
          owner: member.user,
          amountDue: schedule.amountDue,
          outstandingAmount: status.outstandingAmount,
          detectedAt: now,
        } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      const recipients = new Set([member.customerUser?.toString(), member.user?.toString()].filter(Boolean));
      for (const recipient of recipients) {
        await storeNotification({
          recipient,
          member,
          schedule,
          type: 'default_review',
          title: 'Missed contribution needs review',
          message: `Cycle ${schedule.cycle} is overdue after a verified payout. Outstanding: GH₵${status.outstandingAmount.toFixed(2)}. Case ${defaultCase._id}.`,
        });
      }
      defaults += 1;
    }
  }

  return { reminders, defaults, memberCount: memberIds.length };
};