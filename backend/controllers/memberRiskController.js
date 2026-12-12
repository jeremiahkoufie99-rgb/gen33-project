import mongoose from 'mongoose';
import Member from '../models/Member.js';
import CirclePolicy from '../models/CirclePolicy.js';

const validAmount = (value) => typeof value === 'number'
  && Number.isFinite(value)
  && value > 0
  && value <= 1_000_000_000
  && Math.round(value * 100) / 100 === value;

const depositAvailable = (deposit) => Math.round(
  (deposit.amountHeld - deposit.amountRefunded - deposit.amountDeducted) * 100,
) / 100;

const updateDepositStatus = (member) => {
  const deposit = member.securityDeposit;
  const available = depositAvailable(deposit);
  if (available <= 0 && deposit.amountHeld > 0) {
    deposit.status = deposit.amountDeducted > 0 ? 'deducted' : 'refunded';
  } else if (deposit.amountRefunded > 0) {
    deposit.status = 'partially_refunded';
  } else if (deposit.amountDeducted > 0) {
    deposit.status = 'partially_deducted';
  } else if (deposit.amountHeld >= deposit.requiredAmount && deposit.requiredAmount > 0) {
    deposit.status = 'held';
  } else {
    deposit.status = 'pending';
  }
};

export const submitGuarantor = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.memberId)) {
    return res.status(400).json({ message: 'Member ID is invalid.' });
  }
  const { name, phone, email, acceptedResponsibility } = req.body || {};
  const errors = {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) errors.name = 'Enter the guarantor’s full name.';
  if (typeof phone !== 'string' || phone.trim().length < 7 || phone.trim().length > 30) errors.phone = 'Enter a valid guarantor phone number.';
  if (email !== undefined && (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
    errors.email = 'Enter a valid guarantor email address.';
  }
  if (typeof acceptedResponsibility !== 'boolean') errors.acceptedResponsibility = 'Record whether the guarantor says they accept responsibility.';
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });

  try {
    const member = await Member.findOne({ _id: req.params.memberId, customerUser: req.user._id });
    if (!member) return res.status(404).json({ message: 'Member record not found for this account.' });
    member.guarantor = {
      name: name.trim(),
      phone: phone.trim(),
      ...(email?.trim() ? { email: email.trim().toLowerCase() } : {}),
      acceptanceStatus: acceptedResponsibility ? 'reported' : 'pending',
      reportedAt: acceptedResponsibility ? new Date() : null,
      acceptedAt: null,
      applicationStatus: 'pending',
      reviewedAt: null,
      reviewedBy: null,
      reviewHistory: [],
    };
    await member.save();
    return res.status(201).json({
      guarantor: { applicationStatus: member.guarantor.applicationStatus, acceptanceStatus: member.guarantor.acceptanceStatus },
      message: 'Guarantor details submitted for administrator review. They are not yet a valid guarantee.',
    });
  } catch (error) {
    console.error('Guarantor submission failed:', error.message);
    return res.status(500).json({ message: 'Unable to submit guarantor details right now.' });
  }
};

export const reviewGuarantor = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.memberId)) {
    return res.status(400).json({ message: 'Member ID is invalid.' });
  }
  const { applicationStatus, acceptanceStatus, note } = req.body || {};
  const errors = {};
  if (!['approved', 'rejected'].includes(applicationStatus)) errors.applicationStatus = 'Choose approved or rejected.';
  if (!['accepted', 'declined'].includes(acceptanceStatus)) errors.acceptanceStatus = 'Confirm accepted or declined responsibility.';
  if (typeof note !== 'string' || !note.trim() || note.trim().length > 500) errors.note = 'A review reason of 1 to 500 characters is required.';
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });

  try {
    const member = await Member.findById(req.params.memberId);
    if (!member?.guarantor?.name) return res.status(404).json({ message: 'Guarantor application not found.' });
    const reviewedAt = new Date();
    member.guarantor.applicationStatus = applicationStatus;
    member.guarantor.acceptanceStatus = acceptanceStatus;
    member.guarantor.acceptedAt = acceptanceStatus === 'accepted' ? reviewedAt : null;
    member.guarantor.reviewedAt = reviewedAt;
    member.guarantor.reviewedBy = req.user._id;
    member.guarantor.reviewNote = note.trim();
    member.guarantor.reviewHistory.push({
      applicationStatus,
      acceptanceStatus,
      changedBy: req.user._id,
      changedAt: reviewedAt,
      note: note.trim(),
    });
    await member.save();
    return res.status(200).json({
      guarantor: { applicationStatus, acceptanceStatus, reviewedAt, reviewNote: note.trim() },
      message: applicationStatus === 'approved' && acceptanceStatus === 'accepted'
        ? 'Guarantor approved and recorded as accepting responsibility.'
        : 'Guarantor review saved; this application is not a valid guarantee.',
    });
  } catch (error) {
    console.error('Guarantor review failed:', error.message);
    return res.status(500).json({ message: 'Unable to review the guarantor right now.' });
  }
};

export const recordSecurityDeposit = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.memberId)) {
    return res.status(400).json({ message: 'Member ID is invalid.' });
  }
  const { amount, evidenceReference } = req.body || {};
  const errors = {};
  if (!validAmount(amount)) errors.amount = 'Deposit amount must be positive and have at most two decimals.';
  if (typeof evidenceReference !== 'string' || evidenceReference.trim().length < 3 || evidenceReference.trim().length > 100) {
    errors.evidenceReference = 'Verified payment reference must be 3 to 100 characters.';
  }
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });

  try {
    const member = await Member.findById(req.params.memberId);
    if (!member) return res.status(404).json({ message: 'Member not found.' });
    if (member.agreement?.status !== 'accepted' || !member.agreement.terms?.securityDepositRequired) {
      return res.status(409).json({ message: 'The member has not accepted an agreement requiring a security deposit.' });
    }
    const deposit = member.securityDeposit;
    deposit.requiredAmount = member.agreement.terms.securityDepositAmount;
    deposit.amountHeld = Math.round((deposit.amountHeld + amount) * 100) / 100;
    deposit.events.push({
      action: 'received', amount,
      evidenceReference: evidenceReference.trim(),
      reason: 'Administrator verified deposit receipt.',
      authorizedBy: req.user._id,
      changedAt: new Date(),
    });
    updateDepositStatus(member);
    await member.save();
    return res.status(201).json({
      securityDeposit: { ...member.securityDeposit.toObject(), availableAmount: depositAvailable(deposit) },
      message: 'Security deposit receipt recorded separately from contributions.',
    });
  } catch (error) {
    console.error('Security deposit record failed:', error.message);
    return res.status(500).json({ message: 'Unable to record the security deposit right now.' });
  }
};

export const applySecurityDepositAction = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.memberId)) {
    return res.status(400).json({ message: 'Member ID is invalid.' });
  }
  const { action, amount, reason } = req.body || {};
  const errors = {};
  if (!['refund', 'deduction'].includes(action)) errors.action = 'Choose refund or deduction.';
  if (!validAmount(amount)) errors.amount = 'Amount must be positive and have at most two decimals.';
  if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 500) errors.reason = 'A documented reason of 1 to 500 characters is required.';
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });

  try {
    const member = await Member.findById(req.params.memberId);
    if (!member) return res.status(404).json({ message: 'Member not found.' });
    const deposit = member.securityDeposit;
    if (amount > depositAvailable(deposit)) return res.status(409).json({ message: 'Action exceeds the available held security deposit.' });
    if (action === 'deduction' && !member.agreement?.terms?.securityDepositDeductionsAllowed) {
      return res.status(409).json({ message: 'The accepted agreement does not permit security deposit deductions.' });
    }
    if (action === 'refund') deposit.amountRefunded += amount;
    else deposit.amountDeducted += amount;
    deposit.events.push({ action, amount, reason: reason.trim(), authorizedBy: req.user._id, changedAt: new Date() });
    updateDepositStatus(member);
    await member.save();
    return res.status(200).json({
      securityDeposit: { ...deposit.toObject(), availableAmount: depositAvailable(deposit) },
      message: `Security deposit ${action} recorded with administrator authorization.`,
    });
  } catch (error) {
    console.error('Security deposit action failed:', error.message);
    return res.status(500).json({ message: 'Unable to update the security deposit right now.' });
  }
};