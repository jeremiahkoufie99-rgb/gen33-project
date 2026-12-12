import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPaymentSchedule,
  validateContributionPlan,
} from '../controllers/paymentScheduleController.js';
import { createPayout } from '../controllers/payoutController.js';

const responseRecorder = () => ({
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

test('contribution plan validation requires every selected member exactly once in payout order', () => {
  const memberIds = [
    '507f1f77bcf86cd799439011',
    '507f1f77bcf86cd799439012',
  ];
  const validPlan = {
    memberIds,
    payoutOrder: [...memberIds].reverse(),
    frequency: 'monthly',
    amountPerMember: 50,
    startDate: '2026-12-11',
  };

  assert.deepEqual(validateContributionPlan(validPlan), {});
  assert.equal(validateContributionPlan({
    ...validPlan,
    payoutOrder: [memberIds[0], memberIds[0]],
  }).payoutOrder, 'Payout order must include each selected member exactly once.');
  assert.equal(validateContributionPlan({
    ...validPlan,
    frequency: 'yearly',
  }).frequency, 'Frequency must be daily, weekly, biweekly, or monthly.');
  assert.equal(validateContributionPlan({
    ...validPlan,
    startDate: '2026-02-30',
  }).startDate, 'Enter a valid start date.');
});

test('payment schedule creation rejects invalid input before database access', async () => {
  const response = responseRecorder();
  await createPaymentSchedule({
    body: { memberId: 'bad-id', cycle: 0, amountDue: 0, dueDate: 'invalid' },
  }, response);

  assert.equal(response.statusCode, 400);
  assert.deepEqual(Object.keys(response.body.errors).sort(), ['amountDue', 'cycle', 'dueDate', 'memberId']);
});

test('pending payout rejects a paid date before database access', async () => {
  const response = responseRecorder();
  await createPayout({
    body: {
      memberId: '507f1f77bcf86cd799439011',
      amount: 50,
      cycle: 1,
      status: 'pending',
      paidAt: new Date().toISOString(),
    },
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.errors.paidAt, /pending payout cannot have a paid date/i);
});

test('payout creation rejects unsupported statuses before database access', async () => {
  const response = responseRecorder();
  await createPayout({
    body: {
      memberId: '507f1f77bcf86cd799439011',
      amount: 50,
      cycle: 1,
      status: 'cancelled',
    },
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.errors.status, /must be pending/i);
});

test('payout creation rejects paid status without a verified confirmation workflow', async () => {
  const response = responseRecorder();
  await createPayout({
    body: {
      memberId: '507f1f77bcf86cd799439011',
      amount: 50,
      cycle: 1,
      status: 'paid',
    },
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.errors.status, /must be pending/i);
});
