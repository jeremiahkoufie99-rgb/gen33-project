import mongoose from 'mongoose';
import Contribution from '../models/Contribution.js';
import CirclePolicy from '../models/CirclePolicy.js';
import DefaultCase from '../models/DefaultCase.js';
import Member from '../models/Member.js';
import Notification from '../models/Notification.js';
import PaymentSchedule from '../models/PaymentSchedule.js';
import Payout from '../models/Payout.js';
import { getScheduleStatus } from '../utils/paymentSchedule.js';

const verifiedPaymentMatch = { $or: [{ paymentVerified: true }, { providerVerified: true }] };
const money = (value) => Math.round(value * 100) / 100;

export const getRiskSummary = async (req, res) => {
  try {
    const members = await Member.find({})
      .select('_id user customerUser name email phone susuGroup position verificationStatus approvalStatus agreement guarantor securityDeposit')
      .lean();
    const memberIds = members.map((member) => member._id);
    const [schedules, payouts, contributions, defaults, policies] = await Promise.all([
      PaymentSchedule.find({ member: { $in: memberIds } })
        .populate('member', 'name email phone user customerUser susuGroup')
        .sort({ dueDate: 1, cycle: 1 })
        .lean(),
      Payout.find({ member: { $in: memberIds }, status: 'paid', ...verifiedPaymentMatch })
        .populate('member', 'name email phone susuGroup')
        .sort({ paidAt: -1 })
        .lean(),
      Contribution.aggregate([
        { $match: { member: { $in: memberIds }, status: 'confirmed', ...verifiedPaymentMatch, isDemo: { $ne: true }, voidedAt: null } },
        { $group: {
          _id: { member: '$member', cycle: '$cycle' },
          amountCents: { $sum: { $round: [{ $multiply: ['$amount', 100] }, 0] } },
        } },
      ]),
      DefaultCase.find({}).populate('member', 'name email susuGroup')
        .populate('schedule', 'cycle dueDate amountDue').populate('payout', 'cycle amount payoutReference')
        .sort({ detectedAt: -1 }).lean(),
      CirclePolicy.find({}).select('owner groupName contributionAmount frequency periodCount paymentDeadline defaultConsequences requiresGuarantor securityDepositRequired securityDepositAmount securityDepositDeductionsAllowed version').lean(),
    ]);

    const paidAmounts = new Map(contributions.map((item) => [
      `${item._id.member}:${item._id.cycle}`,
      item.amountCents / 100,
    ]));
    const scheduleSummaries = schedules.map((schedule) => {
      const member = schedule.member;
      const confirmedAmount = paidAmounts.get(`${member._id}:${schedule.cycle}`) || 0;
      const hasPriorPayout = payouts.some((payout) => (
        payout.member._id.toString() === member._id.toString() && payout.cycle < schedule.cycle
      ));
      const status = getScheduleStatus(
        schedule,
        confirmedAmount > 0 ? { amount: confirmedAmount, status: 'confirmed' } : null,
        new Date(),
        hasPriorPayout,
      );
      return {
        id: schedule._id.toString(),
        memberId: member._id.toString(),
        member: member.name,
        phone: member.phone,
        email: member.email,
        group: member.susuGroup,
        cycle: schedule.cycle,
        amountDue: schedule.amountDue,
        paidAmount: status.paidAmount,
        outstandingAmount: status.outstandingAmount,
        dueDate: schedule.dueDate,
        status: status.status,
        hasReceivedPayout: hasPriorPayout,
      };
    }).filter((schedule) => schedule.outstandingAmount > 0);

    return res.status(200).json({
      riskManagement: {
        membersWithPayouts: [...new Map(payouts.map((payout) => [payout.member._id.toString(), {
          id: payout.member._id.toString(), name: payout.member.name, group: payout.member.susuGroup,
          phone: payout.member.phone, lastPayoutAt: payout.paidAt, lastPayoutAmount: payout.amount,
        }])).values()],
        outstandingContributions: scheduleSummaries,
        overduePayments: scheduleSummaries.filter((schedule) => ['overdue', 'defaulted'].includes(schedule.status)),
        approvedGuarantors: members.filter((member) => member.guarantor?.applicationStatus === 'approved'
          && member.guarantor?.acceptanceStatus === 'accepted').map((member) => ({
          memberId: member._id.toString(), member: member.name, group: member.susuGroup,
          guarantorName: member.guarantor.name, guarantorPhone: member.guarantor.phone,
          acceptedAt: member.guarantor.acceptedAt, reviewedAt: member.guarantor.reviewedAt,
        })),
        securityDeposits: members.filter((member) => (
          member.securityDeposit?.requiredAmount > 0 || member.securityDeposit?.amountHeld > 0
        )).map((member) => ({
          memberId: member._id.toString(), member: member.name, group: member.susuGroup,
          requiredAmount: member.securityDeposit.requiredAmount,
          amountHeld: member.securityDeposit.amountHeld,
          amountRefunded: member.securityDeposit.amountRefunded,
          amountDeducted: member.securityDeposit.amountDeducted,
          status: member.securityDeposit.status,
          events: member.securityDeposit.events,
        })),
        defaults,
        policies,
        totals: {
          membersWithPayouts: new Set(payouts.map((payout) => payout.member._id.toString())).size,
          outstandingSchedules: scheduleSummaries.length,
          overduePayments: scheduleSummaries.filter((schedule) => ['overdue', 'defaulted'].includes(schedule.status)).length,
          openDefaultCases: defaults.filter((item) => item.status === 'open').length,
        },
      },
    });
  } catch (error) {
    console.error('Risk-management summary failed:', error.message);
    return res.status(500).json({ message: 'Unable to load member risk data right now.' });
  }
};

export const updateDefaultCase = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Default case ID is invalid.' });
  const { status, notes, arrangementAmount, arrangementDueDate } = req.body || {};
  const errors = {};
  if (!['contacted', 'repayment_arranged', 'resolved'].includes(status)) errors.status = 'Choose contacted, repayment_arranged or resolved.';
  if (typeof notes !== 'string' || !notes.trim() || notes.trim().length > 1000) errors.notes = 'Follow-up notes are required and limited to 1,000 characters.';
  if (status === 'repayment_arranged' && (!Number.isFinite(arrangementAmount) || arrangementAmount <= 0
    || Math.round(arrangementAmount * 100) / 100 !== arrangementAmount)) {
    errors.arrangementAmount = 'Repayment arrangement amount must be positive with at most two decimals.';
  }
  if (status === 'repayment_arranged' && (typeof arrangementDueDate !== 'string' || Number.isNaN(Date.parse(arrangementDueDate)))) {
    errors.arrangementDueDate = 'A valid repayment arrangement due date is required.';
  }
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });

  try {
    const defaultCase = await DefaultCase.findById(req.params.id);
    if (!defaultCase) return res.status(404).json({ message: 'Default case not found.' });
    if (status === 'resolved') {
      const [totals] = await Contribution.aggregate([
        { $match: {
          member: defaultCase.member,
          cycle: (await PaymentSchedule.findById(defaultCase.schedule).select('cycle').lean())?.cycle,
          status: 'confirmed',
          ...verifiedPaymentMatch,
          isDemo: { $ne: true },
          voidedAt: null,
        } },
        { $group: { _id: null, cents: { $sum: { $round: [{ $multiply: ['$amount', 100] }, 0] } } } },
      ]);
      const schedule = await PaymentSchedule.findById(defaultCase.schedule).select('amountDue').lean();
      if (!schedule || (totals?.cents || 0) < Math.round(schedule.amountDue * 100)) {
        return res.status(409).json({ message: 'Only verified contributions covering the scheduled amount can resolve this default.' });
      }
      defaultCase.status = 'resolved';
      defaultCase.outstandingAmount = 0;
    }
    defaultCase.followUpStatus = status;
    defaultCase.followUpHistory.push({
      status,
      notes: notes.trim(),
      ...(status === 'repayment_arranged' ? {
        arrangementAmount: money(arrangementAmount),
        arrangementDueDate: new Date(arrangementDueDate),
      } : {}),
      changedBy: req.user._id,
      changedAt: new Date(),
    });
    await defaultCase.save();
    return res.status(200).json({ defaultCase, message: 'Default follow-up action recorded.' });
  } catch (error) {
    console.error('Default follow-up update failed:', error.message);
    return res.status(500).json({ message: 'Unable to update this default case right now.' });
  }
};

export const getNotifications = async (req, res) => {
  try {
    const notifications = await Notification.find({ recipient: req.user._id })
      .select('member schedule type title message readAt createdAt')
      .sort({ createdAt: -1 }).limit(100).lean();
    return res.status(200).json({ notifications });
  } catch (error) {
    console.error('Notification query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load notifications right now.' });
  }
};

export const markNotificationRead = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Notification ID is invalid.' });
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user._id },
      { $set: { readAt: new Date() } },
      { new: true },
    ).select('readAt');
    if (!notification) return res.status(404).json({ message: 'Notification not found.' });
    return res.status(200).json({ notification, message: 'Notification marked as read.' });
  } catch (error) {
    console.error('Notification update failed:', error.message);
    return res.status(500).json({ message: 'Unable to update this notification right now.' });
  }
};