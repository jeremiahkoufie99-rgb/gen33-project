import mongoose from 'mongoose';
import Contribution from '../models/Contribution.js';
import ContributionPlan from '../models/ContributionPlan.js';
import Member from '../models/Member.js';
import PaymentSchedule from '../models/PaymentSchedule.js';
import {
  buildContributionScheduleDates,
  confirmedContributionMap,
  CONTRIBUTION_FREQUENCIES,
  getScheduleStatus,
} from '../utils/paymentSchedule.js';
import { memberEligibilityError } from '../utils/memberEligibility.js';

const ownMembers = (user) => (user.role === 'admin' ? {} : { user: user._id });
const memberIdsFor = (user) => ['customer', 'member'].includes(user.role)
  ? Member.find({ customerUser: user._id }).distinct('_id')
  : Member.find(ownMembers(user)).distinct('_id');

const serializeSchedule = (schedule, contribution) => {
  const { createdBy, ...publicSchedule } = schedule;
  return {
    ...publicSchedule,
    id: schedule._id.toString(),
    ...getScheduleStatus(schedule, contribution),
  };
};

export const validateContributionPlan = (body = {}) => {
  const errors = {};
  const memberIds = body.memberIds;
  if (!Array.isArray(memberIds) || memberIds.length < 1 || memberIds.length > 100
    || memberIds.some((id) => !mongoose.isValidObjectId(id))) {
    errors.memberIds = 'Select between 1 and 100 valid group members.';
  } else if (new Set(memberIds.map(String)).size !== memberIds.length) {
    errors.memberIds = 'A member can only appear once in a contribution plan.';
  }
  if (!CONTRIBUTION_FREQUENCIES.includes(body.frequency)) {
    errors.frequency = 'Frequency must be daily, weekly, biweekly, or monthly.';
  }
  if (typeof body.amountPerMember !== 'number' || !Number.isFinite(body.amountPerMember)
    || body.amountPerMember <= 0 || body.amountPerMember > 1_000_000_000) {
    errors.amountPerMember = 'Contribution amount must be positive and no greater than 1,000,000,000.';
  } else if (Math.round(body.amountPerMember * 100) / 100 !== body.amountPerMember) {
    errors.amountPerMember = 'Contribution amount must have no more than two decimal places.';
  }
  if (typeof body.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.startDate)
    || Number.isNaN(Date.parse(`${body.startDate}T00:00:00.000Z`))
    || new Date(`${body.startDate}T00:00:00.000Z`).toISOString().slice(0, 10) !== body.startDate) {
    errors.startDate = 'Enter a valid start date.';
  }
  if (!Array.isArray(body.payoutOrder)
    || body.payoutOrder.some((id) => !mongoose.isValidObjectId(id))) {
    errors.payoutOrder = 'Set a valid payout order for every selected member.';
  } else if (Array.isArray(memberIds)
    && (body.payoutOrder.length !== memberIds.length
      || new Set(body.payoutOrder.map(String)).size !== body.payoutOrder.length
      || body.payoutOrder.some((id) => !memberIds.map(String).includes(String(id))))) {
    errors.payoutOrder = 'Payout order must include each selected member exactly once.';
  }

  return errors;
};

export const getPaymentSchedules = async (req, res) => {
  try {
    const memberIds = await memberIdsFor(req.user);
    const query = { member: { $in: memberIds } };

    if (req.query.memberId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.memberId)) {
        return res.status(400).json({ message: 'Customer ID is invalid.' });
      }
      query.member = { $in: memberIds, $eq: req.query.memberId };
    }

    const schedules = await PaymentSchedule.find(query)
      .populate('member', 'name email susuGroup')
      .populate('payoutRecipient', 'name')
      .sort({ dueDate: 1, cycle: 1 })
      .lean();
    const contributionTotals = schedules.length
      ? await Contribution.aggregate([
          {
            $match: {
              member: { $in: schedules.map((schedule) => schedule.member._id) },
              cycle: { $in: schedules.map((schedule) => schedule.cycle) },
              status: 'confirmed',
              $or: [{ paymentVerified: true }, { providerVerified: true }],
              isDemo: { $ne: true },
              voidedAt: null,
            },
          },
          {
            $group: {
              _id: { member: '$member', cycle: '$cycle' },
              confirmedAmountCents: {
                $sum: { $round: [{ $multiply: ['$amount', 100] }, 0] },
              },
            },
          },
        ])
      : [];
    const contributionByCycle = confirmedContributionMap(contributionTotals);
    const data = schedules.map((schedule) =>
      serializeSchedule(schedule, contributionByCycle.get(`${schedule.member._id}:${schedule.cycle}`)),
    );

    return res.status(200).json({ schedules: data });
  } catch (error) {
    console.error('Payment schedule query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load payment schedules right now.' });
  }
};

export const createContributionPlan = async (req, res) => {
  const errors = validateContributionPlan(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });
  }

  const memberIds = req.body.memberIds.map((id) => new mongoose.Types.ObjectId(id));
  try {
    const members = await Member.find({
      _id: { $in: memberIds },
      isActive: true,
      ...ownMembers(req.user),
    }).select('_id user name susuGroup position isActive verificationStatus approvalStatus identityVerificationStatus identityVerificationExpiresAt phoneVerified agreement guarantor securityDeposit').lean();

    if (members.length !== memberIds.length) {
      return res.status(404).json({ message: 'One or more selected active members were not found in your account.' });
    }
    const groupNames = new Set(members.map((member) => member.susuGroup));
    const owners = new Set(members.map((member) => member.user.toString()));
    if (groupNames.size !== 1 || owners.size !== 1) {
      return res.status(400).json({ message: 'A contribution plan must contain members from one group and one collector.' });
    }

    const membersById = new Map(members.map((member) => [member._id.toString(), member]));
    const payoutOrder = req.body.payoutOrder.map((id) => membersById.get(String(id)));
    if (payoutOrder.some((member) => !member)) {
      return res.status(400).json({ message: 'Payout order must include each selected member exactly once.' });
    }

    const ineligibleMembers = members
      .map((member) => ({ name: member.name, error: memberEligibilityError(member) }))
      .filter((member) => member.error);
    if (ineligibleMembers.length) {
      return res.status(409).json({
        message: 'Every member must meet the existing eligibility requirements before scheduling.',
        ineligibleMembers,
      });
    }

    const dates = buildContributionScheduleDates({
      startDate: new Date(`${req.body.startDate}T00:00:00.000Z`),
      frequency: req.body.frequency,
      memberCount: members.length,
    });
    const session = await mongoose.startSession();
    let plan;
    try {
      await session.withTransaction(async () => {
        const [createdPlan] = await ContributionPlan.create([{
          groupName: members[0].susuGroup,
          groupOwner: members[0].user,
          createdBy: req.user._id,
          frequency: req.body.frequency,
          amountPerMember: Math.round(req.body.amountPerMember * 100) / 100,
          startDate: dates[0].dueDate,
          memberCount: members.length,
          members: members.map((member) => member._id),
          payoutOrder: payoutOrder.map((member) => member._id),
          cycleCount: dates.length,
        }], { session });
        plan = createdPlan;

        const scheduleRows = dates.flatMap(({ cycle, dueDate, payoutDate }) => {
          const recipient = payoutOrder[cycle - 1];
          return members.map((member) => ({
            member: member._id,
            plan: createdPlan._id,
            cycle,
            amountDue: Math.round(req.body.amountPerMember * 100) / 100,
            dueDate,
            frequency: req.body.frequency,
            payoutDate,
            payoutRecipient: recipient._id,
            payoutPosition: cycle,
            createdBy: req.user._id,
          }));
        });

        await PaymentSchedule.insertMany(scheduleRows, { session, ordered: true });
      });
    } finally {
      await session.endSession();
    }

    return res.status(201).json({
      plan: {
        id: plan._id.toString(),
        groupName: plan.groupName,
        frequency: plan.frequency,
        amountPerMember: plan.amountPerMember,
        memberCount: plan.memberCount,
        cycleCount: plan.cycleCount,
        startDate: plan.startDate,
        payoutOrder: payoutOrder.map((member) => ({ id: member._id.toString(), name: member.name })),
      },
      scheduleCount: members.length * dates.length,
      message: `Contribution plan saved with ${members.length * dates.length} member schedules. Statuses will follow verified contribution records.`,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        message: 'A schedule already exists for one or more selected members and cycles. No plan was generated.',
      });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ message: 'Contribution plan details are invalid.' });
    }
    console.error('Contribution plan creation failed:', error.message);
    return res.status(500).json({ message: 'Unable to generate contribution schedules right now.' });
  }
};

export const createPaymentSchedule = async (req, res) => {
  const { memberId, cycle, amountDue, dueDate } = req.body || {};
  const errors = {};

  if (!mongoose.isValidObjectId(memberId)) errors.memberId = 'Select a valid customer.';
  if (!Number.isInteger(cycle) || cycle < 1) errors.cycle = 'Cycle must be a positive whole number.';
  if (typeof amountDue !== 'number' || !Number.isFinite(amountDue) || amountDue <= 0 || amountDue > 1_000_000_000) {
    errors.amountDue = 'Amount due must be a positive number no greater than 1,000,000,000.';
  } else if (Math.round(amountDue * 100) / 100 !== amountDue) {
    errors.amountDue = 'Amount due must have no more than two decimal places.';
  }
  if (typeof dueDate !== 'string' || Number.isNaN(Date.parse(dueDate))) {
    errors.dueDate = 'Enter a valid payment due date.';
  }
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });
  }

  try {
    const member = await Member.findOne({
      _id: memberId,
      isActive: true,
      ...ownMembers(req.user),
    }).select('_id isActive verificationStatus approvalStatus identityVerificationStatus identityVerificationExpiresAt phoneVerified agreement guarantor securityDeposit');
    if (!member) return res.status(404).json({ message: 'Active customer not found in your account.' });
    const eligibilityError = memberEligibilityError(member);
    if (eligibilityError) return res.status(409).json({ message: eligibilityError });

    const schedule = await PaymentSchedule.create({
      member: member._id,
      cycle,
      amountDue: Math.round(amountDue * 100) / 100,
      dueDate: new Date(dueDate),
      createdBy: req.user._id,
    });
    const populated = await PaymentSchedule.findById(schedule._id)
      .populate('member', 'name email susuGroup')
      .lean();
    return res.status(201).json({
      schedule: serializeSchedule(populated),
      message: 'Payment schedule saved. Its status is calculated from the saved contribution history and due date.',
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'A schedule already exists for this customer and cycle.' });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ message: 'Payment schedule details are invalid.' });
    }
    console.error('Payment schedule creation failed:', error.message);
    return res.status(500).json({ message: 'Unable to create the payment schedule right now.' });
  }
};
