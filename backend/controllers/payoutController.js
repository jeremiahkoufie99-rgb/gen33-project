import mongoose from 'mongoose';
import Member from '../models/Member.js';
import Payout from '../models/Payout.js';
import { memberEligibilityError } from '../utils/memberEligibility.js';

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
    return res.status(200).json({
      payouts: payouts.map((payout) => (
        payout.status === 'paid' && !payout.paymentVerified && !payout.providerVerified
          ? { ...payout, status: 'pending', paidAt: null }
          : payout
      )),
    });
  } catch (error) {
    console.error('Payout query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load payout history right now.' });
  }
};

export const createPayout = async (req, res) => {
  const { memberId, amount, cycle, paidAt, notes } = req.body || {};
  const status = req.body?.status ?? 'pending';
  const errors = {};

  if (!mongoose.isValidObjectId(memberId)) errors.memberId = 'Select a valid customer.';
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    errors.amount = 'Payout amount must be a positive number no greater than 1,000,000,000.';
  } else if (Math.round(amount * 100) !== amount * 100) {
    errors.amount = 'Payout amount must have no more than two decimal places.';
  }
  if (!Number.isInteger(cycle) || cycle < 1) errors.cycle = 'Cycle must be a positive whole number.';
  if (status !== 'pending') errors.status = 'New payouts must be pending; use the verified confirmation action to mark one paid.';
  if (paidAt !== undefined && (
    typeof paidAt !== 'string'
    || Number.isNaN(Date.parse(paidAt))
    || Date.parse(paidAt) > Date.now()
  )) {
    errors.paidAt = 'Payout date must be valid and not in the future.';
  }
  if (paidAt !== undefined) {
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
    }).select('_id isActive verificationStatus approvalStatus identityVerificationStatus identityVerificationExpiresAt phoneVerified agreement guarantor securityDeposit');
    if (!member) return res.status(404).json({ message: 'Active customer not found in your account.' });
    const eligibilityError = memberEligibilityError(member);
    if (eligibilityError) return res.status(409).json({ message: eligibilityError });

    const payout = await Payout.create({
      member: member._id,
      amount: Math.round(amount * 100) / 100,
      cycle,
      paidAt: null,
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

  const { verificationReference, verificationMethod } = req.body || {};
  if (typeof verificationReference !== 'string' || verificationReference.trim().length < 3 || verificationReference.trim().length > 100) {
    return res.status(400).json({ message: 'Provide a verified payment reference between 3 and 100 characters.' });
  }
  if (!['bank_statement', 'manual_receipt'].includes(verificationMethod)) {
    return res.status(400).json({ message: 'Verification method must be bank statement or manual receipt review.' });
  }

  try {
    const memberIds = await memberIdsFor(req.user);
    const payout = await Payout.findOne({ _id: req.params.id, member: { $in: memberIds } });
    if (!payout) return res.status(404).json({ message: 'Payout not found.' });
    if (payout.paymentVerified || payout.providerVerified || payout.status === 'paid') {
      return res.status(409).json({ message: 'This payout already has verified payment confirmation.' });
    }
    const member = await Member.findById(payout.member)
      .select('_id isActive verificationStatus approvalStatus identityVerificationStatus identityVerificationExpiresAt phoneVerified agreement guarantor securityDeposit');
    const eligibilityError = memberEligibilityError(member);
    if (eligibilityError) return res.status(409).json({ message: eligibilityError });
    const verifiedAt = new Date();
    payout.status = 'paid';
    payout.paidAt = verifiedAt;
    payout.paymentVerified = true;
    payout.verifiedAt = verifiedAt;
    payout.verifiedBy = req.user._id;
    payout.verificationReference = verificationReference.trim();
    payout.verificationMethod = verificationMethod;
    payout.statusHistory.push({
      status: 'paid',
      changedBy: req.user._id,
      changedAt: verifiedAt,
      verificationReference: verificationReference.trim(),
      verificationMethod,
    });
    await payout.save();
    await payout.populate('member', 'name email susuGroup');
    return res.status(200).json({ payout, message: 'Payout marked paid with administrator-verified evidence.' });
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
      $or: [{ paymentVerified: true }, { providerVerified: true }],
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
