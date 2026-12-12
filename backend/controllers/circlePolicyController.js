import mongoose from 'mongoose';
import CirclePolicy from '../models/CirclePolicy.js';
import Member from '../models/Member.js';

export const validateCirclePolicy = (body = {}) => {
  const errors = {};
  if (!mongoose.isValidObjectId(body.memberId)) errors.memberId = 'Select a valid member group.';
  if (typeof body.contributionAmount !== 'number' || !Number.isFinite(body.contributionAmount)
    || body.contributionAmount <= 0 || body.contributionAmount > 1_000_000_000
    || Math.round(body.contributionAmount * 100) / 100 !== body.contributionAmount) {
    errors.contributionAmount = 'Contribution amount must be positive, valid and have at most two decimals.';
  }
  if (!['weekly', 'biweekly', 'monthly'].includes(body.frequency)) {
    errors.frequency = 'Frequency must be weekly, biweekly or monthly.';
  }
  if (!Number.isInteger(body.periodCount) || body.periodCount < 1 || body.periodCount > 600) {
    errors.periodCount = 'Contribution period must be between 1 and 600 cycles.';
  }
  if (typeof body.paymentDeadline !== 'string' || !body.paymentDeadline.trim() || body.paymentDeadline.trim().length > 120) {
    errors.paymentDeadline = 'Describe payment deadlines in 1 to 120 characters.';
  }
  if (typeof body.defaultConsequences !== 'string' || !body.defaultConsequences.trim() || body.defaultConsequences.trim().length > 1000) {
    errors.defaultConsequences = 'Describe agreed default consequences in 1 to 1,000 characters.';
  }
  if (typeof body.requiresGuarantor !== 'boolean') errors.requiresGuarantor = 'Guarantor requirement must be true or false.';
  if (typeof body.securityDepositRequired !== 'boolean') errors.securityDepositRequired = 'Security deposit requirement must be true or false.';
  if (typeof body.securityDepositDeductionsAllowed !== 'boolean') {
    errors.securityDepositDeductionsAllowed = 'Security deposit deductions must be true or false.';
  }
  if (typeof body.securityDepositAmount !== 'number' || !Number.isFinite(body.securityDepositAmount)
    || body.securityDepositAmount < 0 || body.securityDepositAmount > 1_000_000_000
    || Math.round(body.securityDepositAmount * 100) / 100 !== body.securityDepositAmount) {
    errors.securityDepositAmount = 'Security deposit must be a non-negative amount with at most two decimals.';
  }
  if (body.securityDepositRequired && body.securityDepositAmount <= 0) {
    errors.securityDepositAmount = 'A positive security deposit is required when the option is enabled.';
  }
  return errors;
};

export const upsertCirclePolicy = async (req, res) => {
  const errors = validateCirclePolicy(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });
  }

  try {
    const member = await Member.findById(req.body.memberId).select('user susuGroup');
    if (!member) return res.status(404).json({ message: 'Member group not found.' });
    const currentPolicy = await CirclePolicy.findOne({ owner: member.user, groupName: member.susuGroup }).select('version').lean();
    const nextVersion = currentPolicy ? currentPolicy.version + 1 : 1;
    const policy = await CirclePolicy.findOneAndUpdate(
      { owner: member.user, groupName: member.susuGroup },
      {
        $set: {
          contributionAmount: req.body.contributionAmount,
          frequency: req.body.frequency,
          periodCount: req.body.periodCount,
          paymentDeadline: req.body.paymentDeadline.trim(),
          defaultConsequences: req.body.defaultConsequences.trim(),
          requiresGuarantor: req.body.requiresGuarantor,
          securityDepositRequired: req.body.securityDepositRequired,
          securityDepositAmount: req.body.securityDepositRequired ? req.body.securityDepositAmount : 0,
          securityDepositDeductionsAllowed: req.body.securityDepositRequired && req.body.securityDepositDeductionsAllowed,
          updatedBy: req.user._id,
          version: nextVersion,
        },
        $setOnInsert: { owner: member.user, groupName: member.susuGroup },
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    if (currentPolicy) {
      await Member.updateMany(
        { user: member.user, susuGroup: member.susuGroup, 'agreement.status': 'accepted' },
        { $set: { 'agreement.status': 'pending' } },
      );
    }
    return res.status(200).json({ policy, message: 'Circle agreement terms saved as version ' + policy.version + '.' });
  } catch (error) {
    console.error('Circle policy update failed:', error.message);
    return res.status(500).json({ message: 'Unable to save circle terms right now.' });
  }
};

export const getMemberAgreement = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.memberId)) {
    return res.status(400).json({ message: 'Member ID is invalid.' });
  }
  try {
    const member = await Member.findById(req.params.memberId).select('user customerUser name susuGroup position agreement');
    if (!member) return res.status(404).json({ message: 'Member not found.' });
    const isCustomer = ['customer', 'member'].includes(req.user.role);
    if (isCustomer ? member.customerUser?.toString() !== req.user._id.toString() : member.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(404).json({ message: 'Member not found.' });
    }
    const policy = await CirclePolicy.findOne({ owner: member.user, groupName: member.susuGroup }).lean();
    if (!policy) return res.status(404).json({ message: 'Circle terms have not been configured yet.' });
    return res.status(200).json({
      agreement: {
        memberId: member._id.toString(),
        memberName: member.name,
        payoutPosition: member.position,
        status: member.agreement?.status || 'pending',
        acceptedAt: member.agreement?.acceptedAt || null,
        acceptedPolicyVersion: member.agreement?.policyVersion || null,
        currentPolicyVersion: policy.version,
        terms: {
          contributionAmount: policy.contributionAmount,
          frequency: policy.frequency,
          periodCount: policy.periodCount,
          payoutPosition: member.position,
          paymentDeadline: policy.paymentDeadline,
          defaultConsequences: policy.defaultConsequences,
          requiresGuarantor: policy.requiresGuarantor,
          securityDepositRequired: policy.securityDepositRequired,
          securityDepositAmount: policy.securityDepositAmount,
          securityDepositDeductionsAllowed: policy.securityDepositDeductionsAllowed,
        },
      },
    });
  } catch (error) {
    console.error('Member agreement query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load circle terms right now.' });
  }
};

export const acceptMemberAgreement = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.memberId)) {
    return res.status(400).json({ message: 'Member ID is invalid.' });
  }
  if (req.body?.accept !== true) {
    return res.status(400).json({ message: 'Explicit agreement acceptance is required.' });
  }
  try {
    const member = await Member.findOne({ _id: req.params.memberId, customerUser: req.user._id });
    if (!member) return res.status(404).json({ message: 'Member record not found for this account.' });
    if (member.identityVerificationStatus !== 'verified'
      || (member.identityVerificationExpiresAt && member.identityVerificationExpiresAt <= new Date())
      || member.phoneVerified !== true) {
      return res.status(403).json({ message: 'Complete identity and phone verification before joining this circle.' });
    }
    if (member.approvalStatus !== 'approved') {
      return res.status(403).json({ message: 'Administrator approval is required before joining this circle.' });
    }
    const policy = await CirclePolicy.findOne({ owner: member.user, groupName: member.susuGroup }).lean();
    if (!policy) return res.status(409).json({ message: 'Circle terms have not been configured yet.' });
    member.agreement = {
      status: 'accepted',
      acceptedAt: new Date(),
      acceptedBy: req.user._id,
      policyVersion: policy.version,
      terms: {
        contributionAmount: policy.contributionAmount,
        frequency: policy.frequency,
        periodCount: policy.periodCount,
        payoutPosition: member.position,
        paymentDeadline: policy.paymentDeadline,
        defaultConsequences: policy.defaultConsequences,
        requiresGuarantor: policy.requiresGuarantor,
        securityDepositRequired: policy.securityDepositRequired,
        securityDepositAmount: policy.securityDepositAmount,
        securityDepositDeductionsAllowed: policy.securityDepositDeductionsAllowed,
      },
    };
    await member.save();
    return res.status(200).json({
      status: member.agreement.status,
      acceptedAt: member.agreement.acceptedAt,
      policyVersion: member.agreement.policyVersion,
      message: 'Agreement acceptance recorded.',
    });
  } catch (error) {
    console.error('Member agreement acceptance failed:', error.message);
    return res.status(500).json({ message: 'Unable to record agreement acceptance right now.' });
  }
};