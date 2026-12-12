import mongoose from 'mongoose';
import Contribution from '../models/Contribution.js';
import Member from '../models/Member.js';
import { memberEligibilityError } from '../utils/memberEligibility.js';

const isCustomer = (user) => ['customer', 'member'].includes(user.role);
const memberIdsFor = (user) => (
  user.role === 'admin'
    ? Member.find({}).distinct('_id')
    : isCustomer(user)
      ? Member.find({ customerUser: user._id }).distinct('_id')
      : Member.find({ user: user._id }).distinct('_id')
);
const validId = (id) => mongoose.isObjectIdOrHexString(id);
const actualContributionScope = (memberIds) => ({
  member: { $in: memberIds },
  isDemo: { $ne: true },
});
const normalizedStatus = (item) => {
  if (item.status === 'missed') return 'rejected';
  if (item.status === 'confirmed' && !item.paymentVerified && !item.providerVerified) return 'pending';
  return item.status;
};

export const validateContribution = (body = {}, requestId) => {
  const errors = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { contribution: 'Contribution details must be an object.' };
  }

  if (!validId(body.memberId)) errors.memberId = 'Select a valid customer.';
  if (typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount <= 0 || body.amount > 1_000_000_000) {
    errors.amount = 'Amount must be a positive number no greater than 1,000,000,000.';
  } else if (Math.round(body.amount * 100) / 100 !== body.amount) {
    errors.amount = 'Amount must have no more than two decimal places.';
  }
  if (!Number.isInteger(body.cycle) || body.cycle < 1) {
    errors.cycle = 'Cycle must be a positive whole number.';
  }
  if (body.status !== undefined && !['pending', 'rejected'].includes(body.status)) {
    errors.status = 'New contributions must be pending or rejected; use the verified confirmation action to confirm payment.';
  }
  if (body.transactionReference !== undefined && (
    typeof body.transactionReference !== 'string'
    || body.transactionReference.trim().length < 3
    || body.transactionReference.trim().length > 80
  )) {
    errors.transactionReference = 'Transaction reference must be between 3 and 80 characters.';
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

export const validateContributionUpdate = (body = {}) => {
  const errors = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { contribution: 'Contribution updates must be an object.' };
  }
  const editableFields = [
    'amount',
    'cycle',
    'paidAt',
    'transactionReference',
    'status',
    'notes',
  ];
  const unsupportedFields = Object.keys(body).filter((field) => !editableFields.includes(field));
  if (unsupportedFields.length) {
    errors.contribution = 'One or more supplied contribution fields cannot be updated.';
  }
  if (Object.hasOwn(body, 'amount') && (
    typeof body.amount !== 'number'
    || !Number.isFinite(body.amount)
    || body.amount <= 0
    || body.amount > 1_000_000_000
    || Math.round(body.amount * 100) / 100 !== body.amount
  )) {
    errors.amount = 'Amount must be positive, no greater than 1,000,000,000, and have at most two decimals.';
  }
  if (Object.hasOwn(body, 'cycle') && (!Number.isInteger(body.cycle) || body.cycle < 1)) {
    errors.cycle = 'Cycle must be a positive whole number.';
  }
  if (Object.hasOwn(body, 'paidAt') && (
    typeof body.paidAt !== 'string'
    || Number.isNaN(Date.parse(body.paidAt))
    || Date.parse(body.paidAt) > Date.now()
  )) {
    errors.paidAt = 'Contribution date must be valid and not in the future.';
  }
  if (Object.hasOwn(body, 'transactionReference') && (
    typeof body.transactionReference !== 'string'
    || body.transactionReference.trim().length < 3
    || body.transactionReference.trim().length > 80
  )) {
    errors.transactionReference = 'Transaction reference must be between 3 and 80 characters.';
  }
  if (Object.hasOwn(body, 'status') && !['pending', 'rejected'].includes(body.status)) {
    errors.status = 'Contribution updates cannot confirm payment; use the verified confirmation action.';
  }
  if (Object.hasOwn(body, 'notes') && (typeof body.notes !== 'string' || body.notes.length > 500)) {
    errors.notes = 'Notes must be 500 characters or fewer.';
  }
  if (Object.keys(body).length === 0) {
    errors.contribution = 'Provide a status or notes update.';
  }
  return errors;
};

const publicContribution = (item) => ({
  id: String(item._id),
  transactionReference: item.transactionReference,
  member: item.member,
  amount: item.amount,
  cycle: item.cycle,
  paidAt: item.paidAt,
  status: normalizedStatus(item),
  method: item.method,
  providerVerified: item.providerVerified,
  paymentVerified: item.paymentVerified || item.providerVerified,
  notes: item.notes || '',
});

const isSameContributionRequest = (existing, memberId, body) => (
  existing.member?._id?.toString() === memberId.toString()
  && existing.amount === body.amount
  && existing.cycle === body.cycle
  && (!body.transactionReference || existing.transactionReference === body.transactionReference.trim().toUpperCase())
);

export const getContributions = async (req, res) => {
  try {
    const memberIds = await memberIdsFor(req.user);
    const query = { ...actualContributionScope(memberIds), voidedAt: null };

    if (req.query.memberId !== undefined) {
      if (!validId(req.query.memberId)) {
        return res.status(400).json({ message: 'Customer ID is invalid.' });
      }
      query.member = { $in: memberIds, $eq: new mongoose.Types.ObjectId(req.query.memberId) };
    }
    if (req.query.cycle !== undefined) {
      const cycle = Number(req.query.cycle);
      if (!Number.isInteger(cycle) || cycle < 1) {
        return res.status(400).json({ message: 'Cycle must be a positive whole number.' });
      }
      query.cycle = cycle;
    }
    if (req.query.status !== undefined) {
      if (!['pending', 'confirmed', 'rejected'].includes(req.query.status)) {
        return res.status(400).json({ message: 'Contribution status is invalid.' });
      }
      query.status = req.query.status === 'rejected' ? { $in: ['rejected', 'missed'] } : req.query.status;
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
      if (!validId(req.query.memberId)) {
        return res.status(400).json({ message: 'Customer ID is invalid.' });
      }
      scopedIds = memberIds.filter((id) => id.toString() === req.query.memberId);
    }

    const [totals, members] = await Promise.all([
      Contribution.aggregate([
        { $match: { member: { $in: scopedIds }, isDemo: { $ne: true }, voidedAt: null } },
        {
          $group: {
            _id: '$member',
            confirmedAmountCents: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$status', 'confirmed'] }, { $or: [{ $eq: ['$paymentVerified', true] }, { $eq: ['$providerVerified', true] }] }] },
                  { $round: [{ $multiply: ['$amount', 100] }, 0] },
                  0,
                ],
              },
            },
            count: {
              $sum: { $cond: [{ $and: [{ $eq: ['$status', 'confirmed'] }, { $or: [{ $eq: ['$paymentVerified', true] }, { $eq: ['$providerVerified', true] }] }] }, 1, 0] },
            },
            recordCount: { $sum: 1 },
          },
        },
        {
          $project: {
            total: { $divide: ['$confirmedAmountCents', 100] },
            count: 1,
            recordCount: 1,
          },
        },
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
      contributionRecordCount: totalByMember.get(member._id.toString())?.recordCount || 0,
    }));

    return res.status(200).json({
      balances,
      totalContributed: balances.reduce(
        (sum, item) => sum + Math.round(item.totalContributed * 100),
        0,
      ) / 100,
      totalContributionRecords: balances.reduce((sum, item) => sum + item.contributionRecordCount, 0),
      confirmedContributionCount: balances.reduce((sum, item) => sum + item.confirmedContributionCount, 0),
      currency: 'GHS',
    });
  } catch (error) {
    console.error('Contribution balance query failed:', error.message);
    return res.status(500).json({ message: 'Unable to calculate contribution balances right now.' });
  }
};

export const getContributionStatistics = async (req, res) => {
  try {
    const memberIds = await memberIdsFor(req.user);
    const [result] = await Contribution.aggregate([
      { $match: { ...actualContributionScope(memberIds), voidedAt: null } },
      {
        $group: {
          _id: null,
          totalContributionRecords: { $sum: 1 },
          confirmedAmountCents: {
            $sum: {
              $cond: [{ $and: [{ $eq: ['$status', 'confirmed'] }, { $or: [{ $eq: ['$paymentVerified', true] }, { $eq: ['$providerVerified', true] }] }] },
                { $round: [{ $multiply: ['$amount', 100] }, 0] },
                0,
              ],
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          totalContributionRecords: 1,
          totalConfirmedContributions: { $divide: ['$confirmedAmountCents', 100] },
        },
      },
    ]);

    return res.status(200).json({
      totalContributionRecords: result?.totalContributionRecords || 0,
      totalConfirmedContributions: result?.totalConfirmedContributions || 0,
      currency: 'GHS',
    });
  } catch (error) {
    console.error('Contribution statistics query failed:', error.message);
    return res.status(500).json({ message: 'Unable to calculate contribution statistics right now.' });
  }
};

export const getContributionById = async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: 'Contribution ID must be a 24-character MongoDB ObjectId.' });
  }

  try {
    const memberIds = await memberIdsFor(req.user);
    const item = await Contribution.findOne({
      _id: req.params.id,
      ...actualContributionScope(memberIds),
      voidedAt: null,
    }).populate('member', 'name email susuGroup').lean();
    if (!item) return res.status(404).json({ message: 'Contribution not found.' });
    return res.status(200).json({ contribution: publicContribution(item) });
  } catch (error) {
    console.error('Contribution query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load this contribution right now.' });
  }
};

export const getContributionReceipt = async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: 'Contribution ID must be a 24-character MongoDB ObjectId.' });
  }

  try {
    const memberIds = await memberIdsFor(req.user);
    const item = await Contribution.findOne({
      _id: req.params.id,
      member: { $in: memberIds },
      isDemo: { $ne: true },
      status: 'confirmed',
      $or: [{ paymentVerified: true }, { providerVerified: true }],
      voidedAt: null,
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
    }).select('_id isActive verificationStatus approvalStatus identityVerificationStatus identityVerificationExpiresAt phoneVerified agreement guarantor securityDeposit');
    if (!member && req.user.role !== 'admin') {
      return res.status(404).json({ message: 'Active customer not found in your account.' });
    }
    const authorizedMember = member || await Member.findOne({
      _id: req.body.memberId,
      isActive: true,
    }).select('_id isActive verificationStatus approvalStatus identityVerificationStatus identityVerificationExpiresAt phoneVerified agreement guarantor securityDeposit');
    if (!authorizedMember) return res.status(404).json({ message: 'Active customer not found.' });
    const eligibilityError = memberEligibilityError(authorizedMember);
    if (eligibilityError) return res.status(409).json({ message: eligibilityError });

    const existingRequest = await Contribution.findOne({
      recordedBy: req.user._id,
      requestId,
      isDemo: { $ne: true },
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

    const contribution = await Contribution.create({
      member: authorizedMember._id,
      isDemo: false,
      amount: Math.round(req.body.amount * 100) / 100,
      cycle: req.body.cycle,
      paidAt: req.body.paidAt ? new Date(req.body.paidAt) : new Date(),
      status: req.body.status || 'pending',
      ...(req.body.transactionReference
        ? { transactionReference: req.body.transactionReference.trim().toUpperCase() }
        : {}),
      recordedBy: req.user._id,
      requestId,
      method: 'manual',
      providerVerified: false,
      statusHistory: [{ status: req.body.status || 'pending', changedBy: req.user._id }],
      notes: req.body.notes?.trim() || undefined,
    });
    const populated = await Contribution.findById(contribution._id)
      .populate('member', 'name email susuGroup')
      .lean();

    return res.status(201).json({
      contribution: publicContribution(populated),
      message: `Contribution recorded manually as ${populated.status}. No payment provider verified it.`,
    });
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await Contribution.findOne({
        recordedBy: req.user._id,
        requestId,
        isDemo: { $ne: true },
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
      if (error.keyPattern?.transactionReference || error.keyValue?.transactionReference) {
        return res.status(409).json({ message: 'This transaction reference is already in use.' });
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

export const confirmContribution = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Contribution ID is invalid.' });
  const { verificationReference, verificationMethod } = req.body || {};
  const errors = {};
  if (typeof verificationReference !== 'string' || verificationReference.trim().length < 3 || verificationReference.trim().length > 100) {
    errors.verificationReference = 'Provide a verified payment reference between 3 and 100 characters.';
  }
  if (!['bank_statement', 'manual_receipt'].includes(verificationMethod)) {
    errors.verificationMethod = 'Verification method must be bank statement or manual receipt review.';
  }
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });

  try {
    const contribution = await Contribution.findOne({ _id: req.params.id, voidedAt: null });
    if (!contribution) return res.status(404).json({ message: 'Contribution not found.' });
    if (contribution.paymentVerified || contribution.providerVerified) {
      return res.status(409).json({ message: 'This contribution already has verified payment confirmation.' });
    }
    const verifiedAt = new Date();
    contribution.status = 'confirmed';
    contribution.paymentVerified = true;
    contribution.verifiedAt = verifiedAt;
    contribution.verifiedBy = req.user._id;
    contribution.verificationReference = verificationReference.trim();
    contribution.verificationMethod = verificationMethod;
    contribution.paidAt = verifiedAt;
    contribution.statusHistory.push({
      status: 'confirmed',
      changedBy: req.user._id,
      changedAt: verifiedAt,
      verificationReference: verificationReference.trim(),
      verificationMethod,
    });
    await contribution.save();
    const populated = await Contribution.findById(contribution._id).populate('member', 'name email susuGroup').lean();
    return res.status(200).json({ contribution: publicContribution(populated), message: 'Payment confirmation evidence recorded and contribution confirmed.' });
  } catch (error) {
    console.error('Contribution confirmation failed:', error.message);
    return res.status(500).json({ message: 'Unable to confirm this contribution right now.' });
  }
};

export const updateContribution = async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: 'Contribution ID must be a 24-character MongoDB ObjectId.' });
  }
  const errors = validateContributionUpdate(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });
  }

  try {
    const memberIds = await memberIdsFor(req.user);
    const contribution = await Contribution.findOne({
      _id: req.params.id,
      ...actualContributionScope(memberIds),
      voidedAt: null,
    });
    if (!contribution) return res.status(404).json({ message: 'Contribution not found.' });
    if ((contribution.paymentVerified || contribution.providerVerified)
      && ['amount', 'cycle', 'paidAt', 'transactionReference', 'status'].some((field) => Object.hasOwn(req.body, field))) {
      return res.status(409).json({ message: 'Verified contribution records are immutable; create an audited correction instead.' });
    }
    if (contribution.status === 'confirmed' && !contribution.paymentVerified && !contribution.providerVerified) {
      contribution.status = 'pending';
      contribution.statusHistory.push({ status: 'pending', changedBy: req.user._id });
    }

    for (const field of ['amount', 'cycle', 'paidAt', 'transactionReference']) {
      if (Object.hasOwn(req.body, field)) {
        contribution[field] = field === 'transactionReference'
          ? req.body[field].trim().toUpperCase()
          : req.body[field];
      }
    }
    if (Object.hasOwn(req.body, 'status') && req.body.status !== contribution.status) {
      contribution.status = req.body.status;
      contribution.statusHistory.push({ status: req.body.status, changedBy: req.user._id });
    }
    if (Object.hasOwn(req.body, 'notes')) contribution.notes = req.body.notes.trim();

    await contribution.save();

    const populated = await Contribution.findById(contribution._id)
      .populate('member', 'name email susuGroup')
      .lean();
    return res.status(200).json({
      contribution: publicContribution(populated),
      message: 'Contribution record updated. No payment provider verified it.',
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'This transaction reference is already in use.' });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ message: 'Contribution details are invalid.' });
    }
    console.error('Contribution update failed:', error.message);
    return res.status(500).json({ message: 'Unable to update this contribution right now.' });
  }
};

export const deleteContribution = async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: 'Contribution ID must be a 24-character MongoDB ObjectId.' });
  }

  try {
    const memberIds = await memberIdsFor(req.user);
    const contribution = await Contribution.findOneAndUpdate(
      { _id: req.params.id, ...actualContributionScope(memberIds), voidedAt: null },
      { $set: { voidedAt: new Date(), voidedBy: req.user._id } },
      { new: true },
    );
    if (!contribution) {
      const alreadyVoided = await Contribution.exists({
        _id: req.params.id,
        ...actualContributionScope(memberIds),
      });
      if (alreadyVoided) return res.status(409).json({ message: 'This contribution has already been removed.' });
      return res.status(404).json({ message: 'Contribution not found.' });
    }
    return res.status(200).json({ message: 'Contribution removed from active records; its audit history was retained.' });
  } catch (error) {
    console.error('Contribution removal failed:', error.message);
    return res.status(500).json({ message: 'Unable to remove this contribution right now.' });
  }
};
