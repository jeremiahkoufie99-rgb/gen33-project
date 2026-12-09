import mongoose from 'mongoose';
import Contribution from '../models/Contribution.js';
import Member from '../models/Member.js';
import PaymentSchedule from '../models/PaymentSchedule.js';

const isCustomer = (user) => ['customer', 'member'].includes(user.role);
const memberIdsFor = (user) => (
  user.role === 'admin'
    ? Member.find({}).distinct('_id')
    : isCustomer(user)
      ? Member.find({ customerUser: user._id }).distinct('_id')
      : Member.find({ user: user._id }).distinct('_id')
);

export const validateContribution = (body = {}, requestId) => {
  const errors = {};

  if (!mongoose.isValidObjectId(body.memberId)) errors.memberId = 'Select a valid customer.';
  if (typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount <= 0 || body.amount > 1_000_000_000) {
    errors.amount = 'Amount must be a positive number no greater than 1,000,000,000.';
  } else if (Math.round(body.amount * 100) !== body.amount * 100) {
    errors.amount = 'Amount must have no more than two decimal places.';
  }
  if (!Number.isInteger(body.cycle) || body.cycle < 1) {
    errors.cycle = 'Cycle must be a positive whole number.';
  }
  if (typeof requestId !== 'string' || requestId.trim().length < 8 || requestId.trim().length > 128) {
    errors.requestId = 'A valid Idempotency-Key header is required.';
  }
  if (body.paidAt !== undefined && (
    typeof body.paidAt !== 'string'
    || Number.isNaN(Date.parse(body.paidAt))
    || Date.parse(body.paidAt) > Date.now()
  )) {
    errors.paidAt = 'Contribution date must be valid and not in the future.';
  }
  if (body.notes !== undefined && (typeof body.notes !== 'string' || body.notes.length > 500)) {
    errors.notes = 'Notes must be 500 characters or fewer.';
  }

  return errors;
};

const publicContribution = (item) => ({
  id: item._id.toString(),
  transactionReference: item.transactionReference,
  member: item.member,
  amount: item.amount,
  cycle: item.cycle,
  paidAt: item.paidAt,
  status: item.status,
  method: item.method,
  providerVerified: item.providerVerified,
  notes: item.notes || '',
});

const isSameContributionRequest = (existing, memberId, body) => (
  existing.member?._id?.toString() === memberId.toString()
  && existing.amount === body.amount
  && existing.cycle === body.cycle
);

export const getContributions = async (req, res) => {
  try {
    const memberIds = await memberIdsFor(req.user);
    const query = { member: { $in: memberIds } };

    if (req.query.memberId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.memberId)) {
        return res.status(400).json({ message: 'Customer ID is invalid.' });
      }
      query.member = { $in: memberIds, $eq: req.query.memberId };
    }
    if (req.query.cycle !== undefined) {
      const cycle = Number(req.query.cycle);
      if (!Number.isInteger(cycle) || cycle < 1) {
        return res.status(400).json({ message: 'Cycle must be a positive whole number.' });
      }
      query.cycle = cycle;
    }
    if (req.query.status !== undefined) {
      if (!['pending', 'confirmed', 'missed'].includes(req.query.status)) {
        return res.status(400).json({ message: 'Contribution status is invalid.' });
      }
      query.status = req.query.status;
    }

    const records = await Contribution.find(query)
      .populate('member', 'name email susuGroup')
      .sort({ paidAt: -1, _id: -1 })
      .lean();
    return res.status(200).json({ contributions: records.map(publicContribution) });
  } catch (error) {
    console.error('Contribution query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load contribution history right now.' });
  }
};

export const getContributionBalance = async (req, res) => {
  try {
    const memberIds = await memberIdsFor(req.user);
    let scopedIds = memberIds;
    if (req.query.memberId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.memberId)) {
        return res.status(400).json({ message: 'Customer ID is invalid.' });
      }
      scopedIds = memberIds.filter((id) => id.toString() === req.query.memberId);
    }

    const [totals, members] = await Promise.all([
      Contribution.aggregate([
        { $match: { member: { $in: scopedIds }, status: 'confirmed' } },
        { $group: { _id: '$member', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
      Member.find({ _id: { $in: scopedIds } }).select('_id name email susuGroup').lean(),
    ]);

    const totalByMember = new Map(totals.map((entry) => [entry._id.toString(), entry]));
    const balances = members.map((member) => ({
      memberId: member._id.toString(),
      name: member.name,
      email: member.email,
      susuGroup: member.susuGroup,
      totalContributed: totalByMember.get(member._id.toString())?.total || 0,
      confirmedContributionCount: totalByMember.get(member._id.toString())?.count || 0,
    }));

    return res.status(200).json({
      balances,
      totalContributed: balances.reduce((sum, item) => sum + item.totalContributed, 0),
      currency: 'GHS',
    });
  } catch (error) {
    console.error('Contribution balance query failed:', error.message);
    return res.status(500).json({ message: 'Unable to calculate contribution balances right now.' });
  }
};

export const getContributionById = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Contribution ID is invalid.' });
  }

  try {
    const memberIds = await memberIdsFor(req.user);
    const item = await Contribution.findOne({
      _id: req.params.id,
      member: { $in: memberIds },
    }).populate('member', 'name email susuGroup').lean();
    if (!item) return res.status(404).json({ message: 'Contribution not found.' });
    return res.status(200).json({ contribution: publicContribution(item) });
  } catch (error) {
    console.error('Contribution query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load this contribution right now.' });
  }
};

export const getContributionReceipt = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Contribution ID is invalid.' });
  }

  try {
    const memberIds = await memberIdsFor(req.user);
    const item = await Contribution.findOne({
      _id: req.params.id,
      member: { $in: memberIds },
      status: 'confirmed',
    })
      .populate('member', 'name email susuGroup')
      .populate('recordedBy', 'name')
      .lean();
    if (!item) return res.status(404).json({ message: 'Received contribution receipt not found.' });

    return res.status(200).json({
      receipt: {
        receiptNumber: item.transactionReference,
        type: 'contribution',
        customer: item.member.name,
        customerEmail: item.member.email,
        group: item.member.susuGroup,
        amount: item.amount,
        currency: 'GHS',
        cycle: item.cycle,
        date: item.paidAt,
        status: item.status,
        paymentMethod: item.method,
        providerVerified: item.providerVerified,
        recordedBy: item.recordedBy?.name || 'Susu collector',
        notes: item.notes || '',
      },
    });
  } catch (error) {
    console.error('Contribution receipt query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load this receipt right now.' });
  }
};

export const createContribution = async (req, res) => {
  const requestId = req.get('Idempotency-Key')?.trim();
  const errors = validateContribution(req.body, requestId);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });
  }

  try {
    const member = await Member.findOne({
      _id: req.body.memberId,
      isActive: true,
      user: req.user._id,
    }).select('_id');
    if (!member && req.user.role !== 'admin') {
      return res.status(404).json({ message: 'Active customer not found in your account.' });
    }
    const authorizedMember = member || await Member.findOne({
      _id: req.body.memberId,
      isActive: true,
    }).select('_id');
    if (!authorizedMember) return res.status(404).json({ message: 'Active customer not found.' });

    const existingRequest = await Contribution.findOne({
      recordedBy: req.user._id,
      requestId,
    }).populate('member', 'name email susuGroup').lean();
    if (existingRequest) {
      if (!isSameContributionRequest(existingRequest, authorizedMember._id, req.body)) {
        return res.status(409).json({ message: 'This Idempotency-Key was already used for a different contribution.' });
      }
      return res.status(200).json({
        contribution: publicContribution(existingRequest),
        message: 'This contribution request was already recorded.',
        replayed: true,
      });
    }

    const schedule = await PaymentSchedule.findOne({
      member: authorizedMember._id,
      cycle: req.body.cycle,
    }).select('amountDue');
    if (!schedule) {
      return res.status(409).json({ message: 'Create a payment schedule for this customer and cycle before recording a contribution.' });
    }
    if (Math.round(schedule.amountDue * 100) !== Math.round(req.body.amount * 100)) {
      return res.status(400).json({
        message: 'Contribution amount must match the scheduled cycle amount.',
        errors: { amount: `Scheduled amount is GH₵ ${schedule.amountDue.toFixed(2)}.` },
      });
    }

    const contribution = await Contribution.create({
      member: authorizedMember._id,
      amount: Math.round(req.body.amount * 100) / 100,
      cycle: req.body.cycle,
      paidAt: req.body.paidAt ? new Date(req.body.paidAt) : new Date(),
      status: 'confirmed',
      recordedBy: req.user._id,
      requestId,
      method: 'manual',
      providerVerified: false,
      notes: req.body.notes?.trim() || undefined,
    });
    const populated = await Contribution.findById(contribution._id)
      .populate('member', 'name email susuGroup')
      .lean();

    return res.status(201).json({
      contribution: publicContribution(populated),
      message: 'Contribution recorded manually. No payment provider verified it.',
    });
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await Contribution.findOne({
        recordedBy: req.user._id,
        requestId,
      }).populate('member', 'name email susuGroup').lean();
      if (existing && isSameContributionRequest(existing, req.body.memberId, req.body)) {
        return res.status(200).json({
          contribution: publicContribution(existing),
          message: 'This contribution request was already recorded.',
          replayed: true,
        });
      }
      if (existing) {
        return res.status(409).json({ message: 'This Idempotency-Key was already used for a different contribution.' });
      }
      return res.status(409).json({ message: 'A contribution is already recorded for this customer and cycle.' });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ message: 'Contribution details are invalid.' });
    }
    console.error('Contribution recording failed:', error.message);
    return res.status(500).json({ message: 'Unable to record this contribution right now.' });
  }
};

export const updateContribution = (req, res) =>
  res.status(403).json({ message: 'Contribution records are immutable. Use an audited adjustment process to correct a record.' });

export const deleteContribution = (req, res) =>
  res.status(403).json({ message: 'Contribution records cannot be deleted.' });
