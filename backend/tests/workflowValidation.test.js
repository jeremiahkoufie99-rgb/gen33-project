import assert from 'node:assert/strict';
import test from 'node:test';
import { updateMember, validateMember } from '../controllers/memberController.js';
import { validateContribution } from '../controllers/contributionController.js';
import { memberEligibilityError } from '../utils/memberEligibility.js';
import { validateCirclePolicy } from '../controllers/circlePolicyController.js';
import memberRoutes from '../routes/memberRoutes.js';
import Member from '../models/Member.js';
import IdentityVerification from '../models/IdentityVerification.js';

const memberId = '65f000000000000000000001';
const validContribution = {
  memberId,
  amount: 50,
  cycle: 1,
};

test('customer validation accepts a valid collector-entered customer', () => {
  assert.deepEqual(validateMember({
    name: 'Ama Mensah',
    email: 'ama@example.com',
    susuGroup: 'Accra Circle',
    position: 1,
    phone: '+233 20 000 0000',
  }), {});
});

test('member eligibility requires verification and approval before financial activity', () => {
  assert.match(memberEligibilityError({ isActive: true }), /verification/i);
  assert.match(memberEligibilityError({
    isActive: true,
    identityVerificationStatus: 'verified',
    phoneVerified: true,
  }), /administrator review/i);
  const approved = {
    isActive: true,
    identityVerificationStatus: 'verified',
    phoneVerified: true,
    verificationStatus: 'verified',
    approvalStatus: 'approved',
    agreement: { status: 'accepted', acceptedAt: new Date(), terms: {} },
  };
  assert.equal(memberEligibilityError(approved), null);
  assert.match(memberEligibilityError({
    ...approved,
    identityVerificationExpiresAt: new Date(Date.now() - 1000),
  }), /expired/i);
  assert.match(memberEligibilityError({ ...approved, agreement: { status: 'pending' } }), /agreement/i);
  assert.match(memberEligibilityError({
    ...approved,
    agreement: { ...approved.agreement, terms: { requiresGuarantor: true } },
  }), /guarantor/i);
  assert.match(memberEligibilityError({
    ...approved,
    agreement: { ...approved.agreement, terms: { securityDepositRequired: true, securityDepositAmount: 25 } },
  }), /deposit/i);
});

test('circle policy validation requires agreed terms and explicit safeguards', () => {
  assert.deepEqual(validateCirclePolicy({
    memberId,
    contributionAmount: 50,
    frequency: 'monthly',
    periodCount: 12,
    paymentDeadline: 'By the 5th of each month',
    defaultConsequences: 'Administrator follow-up and a repayment arrangement.',
    requiresGuarantor: false,
    securityDepositRequired: false,
    securityDepositAmount: 0,
    securityDepositDeductionsAllowed: false,
  }), {});
});

test('circle policy route is registered before the dynamic member ID route', () => {
  const routes = memberRoutes.stack
    .filter((layer) => layer.route)
    .map(({ route }) => route.path);
  assert.ok(routes.indexOf('/circle-policy') < routes.indexOf('/:id'));
});

test('customer validation rejects missing or invalid required fields', () => {
  assert.deepEqual(validateMember({}), {
    name: 'Name must be between 2 and 80 characters.',
    email: 'Enter a valid email address.',
    susuGroup: 'Susu group name must be between 1 and 80 characters.',
    position: 'Payout position must be a positive whole number.',
    phone: 'Enter a phone number between 7 and 30 characters.',
  });
});

test('changing a linked member phone resets account OTP and all linked member flags', async () => {
  const originalFindOne = Member.findOne;
  const originalFindOneAndUpdate = Member.findOneAndUpdate;
  const originalMemberUpdateMany = Member.updateMany;
  const originalIdentityFindOne = IdentityVerification.findOne;
  const customerUser = '65f000000000000000000002';
  const changedAt = new Date();
  const identityRecord = {
    status: 'verified',
    phoneNumber: '+233201234567',
    phoneStatus: 'verified',
    phoneVerifiedAt: changedAt,
    phoneConsentAt: changedAt,
    reviewHistory: [],
    save: async () => {},
  };
  const updatedMember = {
    _id: memberId,
    user: '65f000000000000000000003',
    customerUser,
    name: 'Ama Mensah',
    email: 'ama@example.com',
    phone: '+233201234568',
    susuGroup: 'Accra Circle',
    position: 1,
    isActive: true,
    identityVerificationStatus: 'verified',
    identityVerificationExpiresAt: new Date(Date.now() + 86400000),
    phoneVerified: false,
    verificationStatus: 'verified',
    approvalStatus: 'approved',
    createdAt: new Date(),
  };
  let linkedMemberUpdate;

  Member.findOne = () => ({
    select() { return this; },
    lean: async () => ({ phone: '+233201234567', customerUser }),
  });
  Member.findOneAndUpdate = () => ({ lean: async () => updatedMember });
  Member.updateMany = async (...args) => { linkedMemberUpdate = args; };
  IdentityVerification.findOne = async () => identityRecord;

  try {
    const res = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await updateMember({
      params: { id: memberId },
      user: { _id: '65f000000000000000000004', role: 'collector' },
      body: { phone: '+233201234568' },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(identityRecord.phoneNumber, '+233201234568');
    assert.equal(identityRecord.phoneStatus, 'unverified');
    assert.equal(identityRecord.phoneVerifiedAt, null);
    assert.equal(identityRecord.phoneConsentAt, null);
    assert.equal(identityRecord.reviewHistory[0].action, 'phone_number_changed');
    assert.equal(linkedMemberUpdate[0].customerUser, customerUser);
    assert.deepEqual(linkedMemberUpdate[1], { $set: { phoneVerified: false } });
  } finally {
    Member.findOne = originalFindOne;
    Member.findOneAndUpdate = originalFindOneAndUpdate;
    Member.updateMany = originalMemberUpdateMany;
    IdentityVerification.findOne = originalIdentityFindOne;
  }
});

test('contribution validation requires amount, cycle and idempotency key', () => {
  const errors = validateContribution(validContribution);
  assert.equal(errors.amount, undefined);
  assert.equal(errors.cycle, undefined);
  assert.equal(errors.requestId, 'A valid Idempotency-Key header is required.');
  assert.equal(errors.memberId, undefined);
});

test('contribution validation rejects invalid financial inputs', () => {
  assert.deepEqual(validateContribution({
    memberId: 'not-an-id',
    amount: 50.001,
    cycle: 0,
    paidAt: 'not-a-date',
    notes: 'x'.repeat(501),
  }, 'short'), {
    memberId: 'Select a valid customer.',
    amount: 'Amount must have no more than two decimal places.',
    cycle: 'Cycle must be a positive whole number.',
    requestId: 'A valid Idempotency-Key header is required.',
    paidAt: 'Contribution date must be valid and not in the future.',
    notes: 'Notes must be 500 characters or fewer.',
  });
});

test('contribution validation accepts a valid idempotent GH₵50 record', () => {
  assert.deepEqual(validateContribution(validContribution, 'valid-request-id-123'), {});
});
