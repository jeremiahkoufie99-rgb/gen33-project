import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import Contribution from '../models/Contribution.js';
import {
  deleteContribution,
  getContributionById,
  updateContribution,
  validateContribution,
  validateContributionUpdate,
} from '../controllers/contributionController.js';

const memberId = '65f000000000000000000001';
const validContribution = { memberId, amount: 50, cycle: 1 };

test('contribution creation validates status and transaction reference', () => {
  assert.deepEqual(validateContribution({
    ...validContribution,
    status: 'pending',
    transactionReference: 'cash-001',
  }, 'valid-request-id-123'), {});
  assert.deepEqual(validateContribution({ ...validContribution, amount: 1.15 }, 'valid-request-id-123'), {});
  assert.deepEqual(validateContribution({
    ...validContribution,
    amount: 50.001,
    status: 'confirmed',
    transactionReference: ' ',
  }, 'valid-request-id-123'), {
    amount: 'Amount must have no more than two decimal places.',
    status: 'New contributions must be pending or rejected; use the verified confirmation action to confirm payment.',
    transactionReference: 'Transaction reference must be between 3 and 80 characters.',
  });
});

test('contribution updates validate editable fields and reject immutable identities', () => {
  assert.deepEqual(validateContributionUpdate({ status: 'rejected', amount: 51.25 }), {});
  assert.deepEqual(validateContributionUpdate({ status: 'confirmed' }), {
    status: 'Contribution updates cannot confirm payment; use the verified confirmation action.',
  });
  assert.deepEqual(validateContributionUpdate({ notes: 'Corrected after review.' }), {});
  assert.deepEqual(validateContributionUpdate({ status: 'provider-paid' }), {
    status: 'Contribution updates cannot confirm payment; use the verified confirmation action.',
  });
  assert.deepEqual(validateContributionUpdate({}), {
    contribution: 'Provide a status or notes update.',
  });
  assert.deepEqual(validateContributionUpdate({ memberId }), {
    contribution: 'One or more supplied contribution fields cannot be updated.',
  });
  assert.deepEqual(validateContributionUpdate(null), {
    contribution: 'Contribution updates must be an object.',
  });
});

test('contribution records require registered customers and preserve actual-record uniqueness', () => {
  assert.ok(Contribution.schema.indexes().some(([keys, options]) =>
    keys.transactionReference === 1 && options.unique === true));
  assert.ok(Contribution.schema.indexes().some(([keys, options]) =>
    keys.member === 1
      && keys.cycle === 1
      && options.unique === true
      && options.partialFilterExpression?.isDemo === false
      && options.partialFilterExpression?.voidedAt === null));
  for (const field of ['member', 'isDemo', 'recordedBy', 'method', 'providerVerified']) {
    assert.equal(Contribution.schema.path(field).options.immutable, true, `${field} is immutable`);
  }
  for (const field of ['amount', 'cycle', 'transactionReference', 'paidAt', 'status']) {
    assert.notEqual(Contribution.schema.path(field).options.immutable, true, `${field} can be corrected`);
  }
  assert.equal(Contribution.schema.path('transactionReference').options.uppercase, true);
  assert.ok(Contribution.schema.path('statusHistory'));
  assert.ok(Contribution.schema.path('voidedAt'));
  assert.ok(Contribution.schema.path('voidedBy'));

  const actual = new Contribution({
    member: new mongoose.Types.ObjectId(),
    amount: 50,
    cycle: 1,
    recordedBy: new mongoose.Types.ObjectId(),
    requestId: 'actual-request-12345',
  });
  assert.equal(actual.validateSync(), undefined);
  assert.equal(actual.isDemo, false);

  const missingMember = new Contribution({
    amount: 50,
    cycle: 1,
    recordedBy: new mongoose.Types.ObjectId(),
    requestId: 'missing-member-12345',
  });
  assert.ok(missingMember.validateSync().errors.member);

  const unsupportedDemo = new Contribution({
    member: new mongoose.Types.ObjectId(),
    isDemo: true,
    amount: 50,
    cycle: 1,
    recordedBy: new mongoose.Types.ObjectId(),
    requestId: 'unsupported-demo-12345',
  });
  assert.ok(unsupportedDemo.validateSync().errors.isDemo);
});

test('record lookup and mutations reject non-ObjectId values with 400 before querying MongoDB', async () => {
  const response = () => ({
    statusCode: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  });

  for (const handler of [getContributionById, updateContribution, deleteContribution]) {
    const res = response();
    await handler({ params: { id: 'SUSU-REF-123' }, body: {}, user: { role: 'admin' } }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /24-character MongoDB ObjectId/);
  }
});

test('strict contribution ID validation accepts only MongoDB ObjectId strings', () => {
  assert.equal(mongoose.isObjectIdOrHexString('65f000000000000000000001'), true);
  assert.equal(mongoose.isObjectIdOrHexString('SUSU-REF-123'), false);
  assert.equal(mongoose.isObjectIdOrHexString('123456789012'), false);
});
