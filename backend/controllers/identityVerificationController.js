import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import IdentityVerification from '../models/IdentityVerification.js';
import Member from '../models/Member.js';
import {
  checkPhoneOtp,
  createSmileIdWebToken,
  fingerprintSensitiveValue,
  getIdentityProviderStatus,
  getIdentityRecordExpiry,
  isSmileIdCallbackIpAllowed,
  isSmileIdConfigured,
  isTwilioVerifyConfigured,
  maskPhoneNumber,
  sendPhoneOtp,
  retrieveSmileIdVerificationStatus,
  verifySmileIdWebhook,
} from '../utils/identityProviders.js';

const STATUS_VALUES = ['unverified', 'pending_verification', 'verified', 'rejected', 'requires_manual_review'];
const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

const getOrCreateRecord = (userId) => IdentityVerification.findOneAndUpdate(
  { user: userId },
  { $setOnInsert: { user: userId, expiresAt: getIdentityRecordExpiry() } },
  { new: true, upsert: true, setDefaultsOnInsert: true },
);

const addAuditEvent = (record, { action, fromStatus = record.status, nextStatus = record.status, actor = null, note = '' }) => {
  record.reviewHistory.push({
    action,
    fromStatus,
    toStatus: nextStatus,
    actor,
    ...(note ? { note } : {}),
    at: new Date(),
  });
};

const syncLinkedMembers = async (record) => Member.updateMany(
  { customerUser: record.user },
  {
    $set: {
      identityVerificationStatus: record.status,
      identityVerificationExpiresAt: record.expiresAt,
      phoneVerified: record.phoneStatus === 'verified',
      ...(record.phoneNumber ? { phone: record.phoneNumber } : {}),
    },
  },
);

const safeStatus = (record) => ({
  status: record?.expiresAt && record.expiresAt <= new Date() ? 'unverified' : record?.status || 'unverified',
  phoneStatus: record?.expiresAt && record.expiresAt <= new Date() ? 'unverified' : record?.phoneStatus || 'unverified',
  phoneNumber: record?.phoneNumber && (!record.expiresAt || record.expiresAt > new Date())
    ? maskPhoneNumber(record.phoneNumber)
    : null,
  phoneVerifiedAt: record?.phoneVerifiedAt || null,
  consentGrantedAt: record?.consent?.grantedAt || null,
  submittedAt: record?.provider?.submittedAt || null,
  completedAt: record?.provider?.completedAt || null,
  providerResult: record?.provider?.result || null,
  providerReason: record?.provider?.reason || null,
  expiresAt: record?.expiresAt || null,
  privacyPolicyUrl: process.env.SMILE_ID_PRIVACY_POLICY_URL || null,
  updatedAt: record?.updatedAt || null,
  providers: getIdentityProviderStatus(),
});

export const getMyIdentityStatus = async (req, res) => {
  try {
    const record = await IdentityVerification.findOne({ user: req.user._id })
      .select('status phoneNumber phoneStatus phoneVerifiedAt phoneConsentAt consent provider.submittedAt provider.completedAt provider.result provider.reason expiresAt updatedAt')
      .lean();
    return res.status(200).json({ verification: safeStatus(record) });
  } catch (error) {
    console.error('Identity status query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load identity verification status.' });
  }
};

export const startPhoneVerification = async (req, res) => {
  const phoneNumber = typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim() : '';
  if (!E164_PATTERN.test(phoneNumber)) {
    return res.status(400).json({ message: 'Enter a phone number in international format, such as +233XXXXXXXXX.' });
  }
  if (req.body?.consent !== true) {
    return res.status(400).json({ message: 'Consent to phone verification is required.' });
  }
  if (!isTwilioVerifyConfigured()) {
    return res.status(503).json({
      code: 'PHONE_PROVIDER_UNAVAILABLE',
      message: 'Phone verification is unavailable until an authorized OTP provider is configured.',
      providers: getIdentityProviderStatus(),
    });
  }

  try {
    await sendPhoneOtp(phoneNumber);
    const record = await getOrCreateRecord(req.user._id);
    record.phoneNumber = phoneNumber;
    record.phoneStatus = 'pending';
    record.phoneConsentAt = new Date();
    record.phoneVerifiedAt = null;
    record.expiresAt = getIdentityRecordExpiry();
    addAuditEvent(record, { action: 'phone_otp_requested', actor: req.user._id });
    await record.save();
    await syncLinkedMembers(record);
    return res.status(202).json({
      phoneStatus: record.phoneStatus,
      phoneNumber: maskPhoneNumber(phoneNumber),
      message: 'A verification code was requested from the phone provider.',
    });
  } catch (error) {
    if (error.code === 'PHONE_PROVIDER_UNAVAILABLE') {
      return res.status(503).json({ code: error.code, message: error.message });
    }
    console.error('Phone verification request failed:', error.message);
    return res.status(502).json({ message: 'The phone provider could not send a verification code.' });
  }
};

export const checkPhoneVerification = async (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!/^\d{4,10}$/.test(code)) {
    return res.status(400).json({ message: 'Enter the verification code sent to your phone.' });
  }

  try {
    const record = await IdentityVerification.findOne({ user: req.user._id });
    if (!record?.phoneNumber || record.phoneStatus !== 'pending') {
      return res.status(409).json({ message: 'Request a phone verification code before submitting it.' });
    }
    const approved = await checkPhoneOtp(record.phoneNumber, code);
    if (!approved) return res.status(400).json({ message: 'The phone verification code was not accepted.' });

    record.phoneStatus = 'verified';
    record.phoneVerifiedAt = new Date();
    addAuditEvent(record, { action: 'phone_verified', actor: req.user._id });
    await record.save();
    await syncLinkedMembers(record);
    return res.status(200).json({
      phoneStatus: record.phoneStatus,
      phoneVerifiedAt: record.phoneVerifiedAt,
      message: 'Phone number verified.',
    });
  } catch (error) {
    if (error.code === 'PHONE_PROVIDER_UNAVAILABLE') {
      return res.status(503).json({ code: error.code, message: error.message });
    }
    console.error('Phone verification check failed:', error.message);
    return res.status(502).json({ message: 'The phone provider could not verify this code.' });
  }
};

export const createIdentityVerificationSession = async (req, res) => {
  if (req.body?.consent !== true) {
    return res.status(400).json({ message: 'Explicit consent to identity verification is required.' });
  }
  if (!isSmileIdConfigured()) {
    return res.status(503).json({
      code: 'IDENTITY_PROVIDER_UNAVAILABLE',
      message: 'Identity verification is unavailable until an authorized provider and secure callback are configured.',
      providers: getIdentityProviderStatus(),
    });
  }

  try {
    const record = await getOrCreateRecord(req.user._id);
    if (record.phoneStatus !== 'verified') {
      return res.status(409).json({ message: 'Verify your phone number before starting identity verification.' });
    }
    if (record.status === 'verified') {
      if (!record.expiresAt || record.expiresAt > new Date()) {
        return res.status(409).json({ message: 'Your identity is already verified.' });
      }
      record.status = 'unverified';
      record.identityFingerprint = undefined;
      record.possibleDuplicateOf = null;
    }

    const token = await createSmileIdWebToken();
    const now = new Date();
    const sessionReference = randomBytes(32).toString('hex');
    const [givenNames, ...lastNameParts] = req.user.name.trim().split(/\s+/);
    const lastName = lastNameParts.length ? lastNameParts.pop() : givenNames;
    const middleNames = lastNameParts.join(' ');
    const previousStatus = record.status;
    record.status = 'pending_verification';
    record.expiresAt = getIdentityRecordExpiry(now);
    record.consent = {
      grantedAt: now,
      privacyPolicyVersion: process.env.PRIVACY_POLICY_VERSION || 'v1',
      privacyPolicyUrl: process.env.SMILE_ID_PRIVACY_POLICY_URL,
    };
    record.provider = {
      name: 'smile_id',
      sessionReference,
      jobId: undefined,
      userId: undefined,
      result: null,
      reason: undefined,
      submittedAt: now,
      completedAt: null,
    };
    addAuditEvent(record, {
      action: 'identity_verification_started',
      fromStatus: previousStatus,
      nextStatus: 'pending_verification',
      actor: req.user._id,
    });
    await record.save();

    return res.status(200).json({
      verification: {
        token,
        product: 'document_verification',
        environment: process.env.SMILE_ID_ENV === 'production' ? 'production' : 'sandbox',
        callbackUrl: process.env.SMILE_ID_CALLBACK_URL,
        partnerDetails: {
          partner_id: process.env.SMILE_ID_PARTNER_ID,
          name: process.env.SMILE_ID_PARTNER_NAME,
          logo_url: process.env.SMILE_ID_LOGO_URL,
          policy_url: process.env.SMILE_ID_PRIVACY_POLICY_URL,
          theme_color: process.env.SMILE_ID_THEME_COLOR || '#18764a',
        },
        consentInformation: {
          granted: true,
          granted_at: now.toISOString(),
          notice_language: 'en',
          notice_privacy_policy_url: process.env.SMILE_ID_PRIVACY_POLICY_URL,
        },
        userDetails: {
          given_names: [givenNames, middleNames].filter(Boolean).join(' '),
          last_name: lastName,
          email: req.user.email,
          phone_number: record.phoneNumber,
        },
        idSelection: { GH: ['IDENTITY_CARD'] },
        partnerParams: { identity_session_ref: sessionReference },
      },
      message: 'Verification session ready. The provider result is not final until its signed webhook arrives.',
    });
  } catch (error) {
    if (error.code === 'IDENTITY_PROVIDER_UNAVAILABLE') {
      return res.status(503).json({ code: error.code, message: error.message });
    }
    console.error('Identity verification session failed:', error.message);
    return res.status(502).json({ message: 'The identity provider could not start a verification session.' });
  }
};

export const receiveSmileIdWebhook = async (req, res) => {
  if (!verifySmileIdWebhook(req.headers)) {
    return res.status(401).json({ message: 'Identity provider callback signature is invalid or expired.' });
  }
  if (!isSmileIdCallbackIpAllowed(req.ip)) {
    return res.status(403).json({ message: 'Identity provider callback source is not allowlisted.' });
  }
  const payload = req.body || {};
  if (payload.product !== 'document_verification' || !['clear', 'attention', 'block', 'error'].includes(payload.status)) {
    return res.status(400).json({ message: 'Identity provider callback payload is not supported.' });
  }
  const sessionReference = payload.partner_params?.identity_session_ref;
  if (typeof sessionReference !== 'string' || sessionReference.length !== 64) {
    return res.status(400).json({ message: 'Identity provider callback is missing its session reference.' });
  }

  let processingRecord;
  let candidateFingerprint;
  let previousStatus;
  try {
    const record = await IdentityVerification.findOne({ 'provider.sessionReference': sessionReference });
    if (!record) return res.status(404).json({ message: 'Identity verification session was not found.' });
    processingRecord = record;
    const jobId = req.get('smileid-job-id') || payload.job_id || payload.partner_params?.job_id;
    if (typeof jobId !== 'string' || !jobId.trim()) {
      return res.status(400).json({ message: 'Identity provider callback is missing its job reference.' });
    }
    let providerStatus;
    try {
      providerStatus = await retrieveSmileIdVerificationStatus(jobId);
    } catch (error) {
      console.error('Identity provider status cross-check failed:', error.code || 'provider_error');
      return res.status(503).json({ message: 'The identity provider result could not be independently confirmed.' });
    }
    const callbackUserId = req.get('user-id');
    if (providerStatus.job_id !== jobId
      || providerStatus.status !== payload.status
      || !callbackUserId
      || providerStatus.user_id !== callbackUserId) {
      return res.status(409).json({ message: 'Identity provider callback did not match its authoritative job status.' });
    }
    if (record.provider.completedAt && record.provider.jobId === jobId) {
      await syncLinkedMembers(record);
      return res.status(200).json({ received: true });
    }

    let nextStatus = payload.status === 'clear'
      ? 'verified'
      : payload.status === 'block'
        ? 'rejected'
        : 'requires_manual_review';
    const fraudDetected = payload.antifraud?.summary?.fraud_detected === true
      || payload.antifraud?.smile_secure?.status === 'attention'
      || (payload.antifraud?.smile_secure?.suspect_users?.length || 0) > 0;
    const idNumber = payload.id_fields?.id_number;
    let identityFingerprint;
    let duplicateRecord;

    if (idNumber && ['clear', 'attention'].includes(payload.status)) {
      identityFingerprint = fingerprintSensitiveValue(`GH|IDENTITY_CARD|${idNumber}`);
      candidateFingerprint = identityFingerprint;
      duplicateRecord = await IdentityVerification.findOne({
        identityFingerprint,
        user: { $ne: record.user },
        expiresAt: { $gt: new Date() },
      }).select('_id').lean();
      if (duplicateRecord) nextStatus = 'requires_manual_review';
    } else if (payload.status === 'clear') {
      nextStatus = 'requires_manual_review';
    }
    if (fraudDetected && nextStatus === 'verified') nextStatus = 'requires_manual_review';

    previousStatus = record.status;
    record.status = nextStatus;
    record.expiresAt = getIdentityRecordExpiry(new Date());
    record.provider.jobId = jobId;
    record.provider.userId = providerStatus.user_id;
    record.provider.result = payload.status;
    record.provider.reason = typeof payload.reason === 'string' ? payload.reason.slice(0, 120) : undefined;
    record.provider.completedAt = payload.completed_at ? new Date(payload.completed_at) : new Date();
    record.identityFingerprint = duplicateRecord ? undefined : identityFingerprint;
    record.possibleDuplicateOf = duplicateRecord?._id || null;
    addAuditEvent(record, {
      action: duplicateRecord ? 'duplicate_identity_detected' : 'provider_result_received',
      fromStatus: previousStatus,
      nextStatus,
      note: duplicateRecord ? 'Provider result matched an existing verified identity.' : `Smile ID result: ${payload.status}.`,
    });
    await record.save();
    await syncLinkedMembers(record);
    return res.status(200).json({ received: true, status: record.status, previousStatus });
  } catch (error) {
    if (error?.code === 11000 && error.keyPattern?.identityFingerprint && processingRecord && candidateFingerprint) {
      try {
        const duplicate = await IdentityVerification.findOne({
          identityFingerprint: candidateFingerprint,
          user: { $ne: processingRecord.user },
          expiresAt: { $gt: new Date() },
        }).select('_id').lean();
        processingRecord.status = 'requires_manual_review';
        processingRecord.identityFingerprint = undefined;
        processingRecord.possibleDuplicateOf = duplicate?._id || null;
        addAuditEvent(processingRecord, {
          action: 'duplicate_identity_detected',
          fromStatus: previousStatus || processingRecord.status,
          nextStatus: 'requires_manual_review',
          note: 'Concurrent provider results matched an existing verified identity.',
        });
        await processingRecord.save();
        await syncLinkedMembers(processingRecord);
        return res.status(200).json({ received: true, status: 'requires_manual_review' });
      } catch {
        return res.status(202).json({ received: true, status: 'requires_manual_review' });
      }
    }
    console.error('Identity provider callback processing failed:', error.message);
    return res.status(500).json({ message: 'Unable to process identity provider callback.' });
  }
};

const adminApplication = (record) => ({
  id: record._id.toString(),
  userId: record.user?._id?.toString() || record.user?.toString(),
  name: record.user?.name || 'Unknown member',
  email: record.user?.email || '',
  status: record.status,
  phoneStatus: record.phoneStatus,
  phoneNumber: maskPhoneNumber(record.phoneNumber),
  providerResult: record.provider?.result || null,
  providerReason: record.provider?.reason || null,
  submittedAt: record.provider?.submittedAt || null,
  completedAt: record.provider?.completedAt || null,
  expiresAt: record.expiresAt || null,
  possibleDuplicate: Boolean(record.possibleDuplicateOf),
  reviewHistory: (record.reviewHistory || []).map(({ action, fromStatus, toStatus, note, at, actor }) => ({
    action,
    fromStatus,
    toStatus,
    note,
    at,
    actor: actor?.name || null,
  })),
  createdAt: record.createdAt,
});

export const getIdentityAdminSummary = async (req, res) => {
  try {
    const activeRecordFilter = { expiresAt: { $gt: new Date() } };
    const records = await IdentityVerification.find(activeRecordFilter)
      .populate('user', 'name email')
      .populate('reviewHistory.actor', 'name')
      .sort({ updatedAt: -1 })
      .limit(500)
      .lean();
    const counts = Object.fromEntries(await Promise.all(STATUS_VALUES.map(async (status) => [
      status,
      await IdentityVerification.countDocuments({ ...activeRecordFilter, status }),
    ])));
    const suspiciousDuplicates = await IdentityVerification.countDocuments({
      ...activeRecordFilter,
      possibleDuplicateOf: { $ne: null },
    });
    return res.status(200).json({
      summary: {
        counts,
        suspiciousDuplicates,
        providers: getIdentityProviderStatus(),
        applications: records.map(adminApplication),
      },
    });
  } catch (error) {
    console.error('Identity verification admin summary failed:', error.message);
    return res.status(500).json({ message: 'Unable to load identity verification applications.' });
  }
};

export const reviewIdentityApplication = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.userId)) {
    return res.status(400).json({ message: 'Account ID is invalid.' });
  }
  const { status, note } = req.body || {};
  if (!['verified', 'rejected', 'requires_manual_review'].includes(status)) {
    return res.status(400).json({ message: 'Choose verified, rejected or requires_manual_review.' });
  }
  if (typeof note !== 'string' || note.trim().length < 8 || note.trim().length > 500) {
    return res.status(400).json({ message: 'A review note between 8 and 500 characters is required.' });
  }

  try {
    const record = await IdentityVerification.findOne({ user: req.params.userId }).select('+identityFingerprint');
    if (!record) return res.status(404).json({ message: 'Identity verification application not found.' });
    if (record.expiresAt && record.expiresAt <= new Date()) {
      return res.status(409).json({ message: 'This identity application has expired and cannot be reviewed.' });
    }
    if (status === 'verified' && (
      record.status !== 'requires_manual_review'
      || !['clear', 'attention'].includes(record.provider?.result)
      || !record.identityFingerprint
      || record.possibleDuplicateOf
    )) {
      return res.status(409).json({ message: 'This application has no eligible provider result for manual approval.' });
    }

    const oldStatus = record.status;
    record.status = status;
    record.reviewedAt = new Date();
    record.reviewedBy = req.user._id;
    addAuditEvent(record, {
      action: 'administrator_review',
      fromStatus: oldStatus,
      nextStatus: status,
      actor: req.user._id,
      note: note.trim(),
    });
    await record.save();
    await syncLinkedMembers(record);
    return res.status(200).json({
      status: record.status,
      message: `Identity application moved from ${oldStatus} to ${record.status}.`,
    });
  } catch (error) {
    console.error('Identity verification review failed:', error.message);
    return res.status(500).json({ message: 'Unable to save the identity verification review.' });
  }
};