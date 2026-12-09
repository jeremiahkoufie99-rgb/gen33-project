import mongoose from 'mongoose';
import Member from '../models/Member.js';
import Payout from '../models/Payout.js';

const ownMembers = (user) => (user.role === 'admin' ? {} : { user: user._id });
const memberIdsFor = (user) => ['customer', 'member'].includes(user.role)
  ? Member.find({ customerUser: user._id }).distinct('_id')
  : Member.find(ownMembers(user)).distinct('_id');

export const getPayouts = async (req, res) => {
  try {
    const memberIds = await memberIdsFor(req.user);
    const query = { member: { $in: memberIds } };
    if (req.query.memberId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.memberId)) {
        return res.status(400).json({ message: 'Customer ID is invalid.' });
      }
      query.member = { $in: memberIds, $eq: req.query.memberId };
    }
    const payouts = await Payout.find(query)
      .populate('member', 'name email susuGroup')
      .sort({ paidAt: -1, _id: -1 })
      .lean();
    return res.status(200).json({ payouts });
  } catch (error) {
    console.error('Payout query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load payout history right now.' });
  }
};

export const createPayout = async (req, res) => {
  const { memberId, amount, cycle, paidAt, notes } = req.body || {};
  const status = req.body?.status ?? 'paid';
  const errors = {};

  if (!mongoose.isValidObjectId(memberId)) errors.memberId = 'Select a valid customer.';
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    errors.amount = 'Payout amount must be a positive number no greater than 1,000,000,000.';
  } else if (Math.round(amount * 100) !== amount * 100) {
    errors.amount = 'Payout amount must have no more than two decimal places.';
  }
  if (!Number.isInteger(cycle) || cycle < 1) errors.cycle = 'Cycle must be a positive whole number.';
  if (!['pending', 'paid'].includes(status)) errors.status = 'Payout status must be pending or paid.';
  if (paidAt !== undefined && (
    typeof paidAt !== 'string'
    || Number.isNaN(Date.parse(paidAt))
    || Date.parse(paidAt) > Date.now()
  )) {
    errors.paidAt = 'Payout date must be valid and not in the future.';
  }
  if (status === 'pending' && paidAt !== undefined) {
    errors.paidAt = 'A pending payout cannot have a paid date.';
  }
  if (notes !== undefined && (typeof notes !== 'string' || notes.length > 500)) {
    errors.notes = 'Notes must be 500 characters or fewer.';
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

    const payout = await Payout.create({
      member: member._id,
      amount: Math.round(amount * 100) / 100,
      cycle,
      paidAt: status === 'paid' ? (paidAt ? new Date(paidAt) : new Date()) : null,
      notes: notes?.trim() || undefined,
      recordedBy: req.user._id,
      method: 'manual',
      providerVerified: false,
      status,
      statusHistory: [{ status, changedBy: req.user._id }],
    });
    const populated = await Payout.findById(payout._id)
      .populate('member', 'name email susuGroup')
      .lean();
    return res.status(201).json({
      payout: populated,
      message: 'Payout recorded manually. No payment provider verified it.',
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'A payout is already recorded for this customer and cycle.' });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ message: 'Payout details are invalid.' });
    }
    console.error('Payout recording failed:', error.message);
    return res.status(500).json({ message: 'Unable to record the payout right now.' });
  }
};

export const markPayoutPaid = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Payout ID is invalid.' });
  }

  try {
    const memberIds = await memberIdsFor(req.user);
    const payout = await Payout.findOneAndUpdate(
      { _id: req.params.id, member: { $in: memberIds }, status: 'pending' },
      {
        $set: { status: 'paid', paidAt: new Date() },
        $push: { statusHistory: { status: 'paid', changedBy: req.user._id } },
      },
      { new: true, runValidators: true },
    ).populate('member', 'name email susuGroup');
    if (payout) {
      return res.status(200).json({ payout, message: 'Payout marked as paid and the status change was recorded.' });
    }

    const alreadyPaid = await Payout.exists({
      _id: req.params.id,
      member: { $in: memberIds },
      status: 'paid',
    });
    if (alreadyPaid) return res.status(409).json({ message: 'This payout is already marked as paid.' });
    return res.status(404).json({ message: 'Payout not found.' });
  } catch (error) {
    console.error('Payout status update failed:', error.message);
    return res.status(500).json({ message: 'Unable to update the payout status right now.' });
  }
};

export const getPayoutReceipt = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Payout ID is invalid.' });
  }

  try {
    const memberIds = await memberIdsFor(req.user);
    const payout = await Payout.findOne({
      _id: req.params.id,
      member: { $in: memberIds },
      status: 'paid',
    })
      .populate('member', 'name email susuGroup')
      .populate('recordedBy', 'name')
      .lean();
    if (!payout) return res.status(404).json({ message: 'Paid payout receipt not found.' });

    return res.status(200).json({
      receipt: {
        receiptNumber: payout.payoutReference,
        type: 'payout',
        customer: payout.member.name,
        customerEmail: payout.member.email,
        group: payout.member.susuGroup,
        amount: payout.amount,
        currency: 'GHS',
        cycle: payout.cycle,
        date: payout.paidAt,
        status: payout.status,
        paymentMethod: payout.method,
        providerVerified: payout.providerVerified,
        recordedBy: payout.recordedBy?.name || 'Susu collector',
        notes: payout.notes || '',
      },
    });
  } catch (error) {
    console.error('Payout receipt query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load this payout receipt right now.' });
  }
};

export const updatePayout = (req, res) =>
  res.status(403).json({ message: 'Payout records are immutable. Use an audited adjustment process to correct a record.' });

export const deletePayout = (req, res) =>
  res.status(403).json({ message: 'Payout records cannot be deleted.' });
