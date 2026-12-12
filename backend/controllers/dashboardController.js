import Contribution from '../models/Contribution.js';
import Member from '../models/Member.js';
import PaymentSchedule from '../models/PaymentSchedule.js';
import Payout from '../models/Payout.js';
import { getScheduleStatus } from '../utils/paymentSchedule.js';

export const dashboardMemberQuery = (user) => (user.role === 'admin' ? {} : { user: user._id });

export const buildDashboardSummary = ({
  members,
  contributionCycles,
  schedules,
  payouts,
  now = new Date(),
}) => {
  const contributionByCycle = new Map(
    contributionCycles.map((item) => [
      `${item._id.member}:${item._id.cycle}`,
      item.confirmedAmountCents / 100,
    ]),
  );
  const scheduleSummaries = schedules.map((schedule) => {
    const confirmedAmount = contributionByCycle.get(
      `${schedule.member._id}:${schedule.cycle}`,
    ) || 0;
    const status = getScheduleStatus(
      schedule,
      confirmedAmount > 0 ? { amount: confirmedAmount, status: 'confirmed' } : null,
      now,
    );
    return {
      id: schedule._id.toString(),
      customer: schedule.member.name,
      group: schedule.member.susuGroup,
      cycle: schedule.cycle,
      amountDue: schedule.amountDue,
      paidAmount: status.paidAmount,
      outstandingAmount: status.outstandingAmount,
      dueDate: schedule.dueDate,
      status: status.status,
    };
  });
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  return {
    totalCustomers: members.filter((member) => member.isActive).length,
    totalContributionRecords: contributionCycles.reduce(
      (total, item) => total + item.recordCount,
      0,
    ),
    totalConfirmedContributions: contributionCycles.reduce(
      (total, item) => total + item.confirmedAmountCents,
      0,
    ) / 100,
    outstandingBalance: scheduleSummaries.reduce(
      (total, schedule) => total + Math.round(schedule.outstandingAmount * 100),
      0,
    ) / 100,
    upcomingSchedules: scheduleSummaries
      .filter((schedule) => new Date(schedule.dueDate).getTime() >= startOfToday
        && schedule.outstandingAmount > 0)
      .sort((left, right) => new Date(left.dueDate) - new Date(right.dueDate))
      .slice(0, 5),
    recentPayouts: payouts.map((payout) => ({
      id: payout._id.toString(),
      customer: payout.member.name,
      group: payout.member.susuGroup,
      cycle: payout.cycle,
      amount: payout.amount,
      status: payout.status === 'paid' && !payout.paymentVerified && !payout.providerVerified ? 'pending' : payout.status,
      payoutReference: payout.payoutReference,
      date: payout.paidAt || payout.createdAt,
    })),
    currency: 'GHS',
  };
};

export const getDashboardSummary = async (req, res) => {
  try {
    const memberQuery = dashboardMemberQuery(req.user);
    const members = await Member.find(memberQuery)
      .select('_id name susuGroup isActive')
      .lean();
    const memberIds = members.map((member) => member._id);

    const [contributionCycles, schedules, payouts] = await Promise.all([
      Contribution.aggregate([
        {
          $match: {
            member: { $in: memberIds },
            isDemo: { $ne: true },
            voidedAt: null,
          },
        },
        {
          $group: {
            _id: { member: '$member', cycle: '$cycle' },
            recordCount: { $sum: 1 },
            confirmedAmountCents: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$status', 'confirmed'] }, { $or: [{ $eq: ['$paymentVerified', true] }, { $eq: ['$providerVerified', true] }] }] },
                  { $round: [{ $multiply: ['$amount', 100] }, 0] },
                  0,
                ],
              },
            },
          },
        },
      ]),
      PaymentSchedule.find({ member: { $in: memberIds } })
        .populate('member', 'name susuGroup')
        .sort({ dueDate: 1, cycle: 1 })
        .lean(),
      Payout.find({ member: { $in: memberIds } })
        .populate('member', 'name susuGroup')
        .sort({ createdAt: -1, _id: -1 })
        .limit(5)
        .lean(),
    ]);

    return res.status(200).json({
      dashboard: buildDashboardSummary({
        members,
        contributionCycles,
        schedules,
        payouts,
      }),
    });
  } catch (error) {
    console.error('Dashboard summary query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load dashboard data right now.' });
  }
};
