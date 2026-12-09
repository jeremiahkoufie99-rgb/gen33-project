import mongoose from 'mongoose';
import Contribution from '../models/Contribution.js';
import Member from '../models/Member.js';
import PaymentSchedule from '../models/PaymentSchedule.js';
import { getScheduleStatus } from '../utils/paymentSchedule.js';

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
      .sort({ dueDate: 1, cycle: 1 })
      .lean();
    const contributions = await Contribution.find({
      member: { $in: schedules.map((schedule) => schedule.member._id) },
      cycle: { $in: schedules.map((schedule) => schedule.cycle) },
    }).lean();
    const contributionByCycle = new Map(
      contributions.map((item) => [`${item.member}:${item.cycle}`, item]),
    );
    const data = schedules.map((schedule) =>
      serializeSchedule(schedule, contributionByCycle.get(`${schedule.member._id}:${schedule.cycle}`)),
    );

    return res.status(200).json({ schedules: data });
  } catch (error) {
    console.error('Payment schedule query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load payment schedules right now.' });
  }
};

export const createPaymentSchedule = async (req, res) => {
  const { memberId, cycle, amountDue, dueDate } = req.body || {};
  const errors = {};

  if (!mongoose.isValidObjectId(memberId)) errors.memberId = 'Select a valid customer.';
  if (!Number.isInteger(cycle) || cycle < 1) errors.cycle = 'Cycle must be a positive whole number.';
  if (typeof amountDue !== 'number' || !Number.isFinite(amountDue) || amountDue <= 0 || amountDue > 1_000_000_000) {
    errors.amountDue = 'Amount due must be a positive number no greater than 1,000,000,000.';
  } else if (Math.round(amountDue * 100) !== amountDue * 100) {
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
    }).select('_id');
    if (!member) return res.status(404).json({ message: 'Active customer not found in your account.' });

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
