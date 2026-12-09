import assert from 'node:assert/strict';
import test from 'node:test';
import { validateMember } from '../controllers/memberController.js';
import { validateContribution } from '../controllers/contributionController.js';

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

test('customer validation rejects missing or invalid required fields', () => {
  assert.deepEqual(validateMember({}), {
    name: 'Name must be between 2 and 80 characters.',
    email: 'Enter a valid email address.',
    susuGroup: 'Susu group name must be between 1 and 80 characters.',
    position: 'Payout position must be a positive whole number.',
  });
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
