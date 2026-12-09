import assert from 'node:assert/strict';
import test from 'node:test';
import PaymentSchedule from '../models/PaymentSchedule.js';
import Payout from '../models/Payout.js';
import { getScheduleStatus } from '../utils/paymentSchedule.js';

test('a schedule without payment is pending through its due calendar day', () => {
  const result = getScheduleStatus(
    { amountDue: 50, dueDate: '2026-11-04T00:00:00.000Z' },
    null,
    new Date('2026-11-04T17:00:00.000Z'),
  );
  assert.deepEqual(result, { status: 'pending', paidAmount: 0, outstandingAmount: 50 });
});

test('an unpaid schedule becomes overdue after its due calendar day', () => {
  const result = getScheduleStatus(
    { amountDue: 50, dueDate: '2026-11-03T23:59:59.999Z' },
    null,
    new Date('2026-11-04T00:00:00.000Z'),
  );
  assert.deepEqual(result, { status: 'overdue', paidAmount: 0, outstandingAmount: 50 });
});

test('a partial confirmed contribution reduces the overdue balance but does not mark it received', () => {
  const result = getScheduleStatus(
    { amountDue: 50, dueDate: '2026-11-03T00:00:00.000Z' },
    { amount: 20, status: 'confirmed' },
    new Date('2026-11-04T00:00:00.000Z'),
  );
  assert.deepEqual(result, { status: 'overdue', paidAmount: 20, outstandingAmount: 30 });
});

test('a contribution meeting the scheduled amount marks the schedule received', () => {
  const result = getScheduleStatus(
    { amountDue: 50, dueDate: '2026-11-03T00:00:00.000Z' },
    { amount: 50, status: 'confirmed' },
    new Date('2026-11-04T00:00:00.000Z'),
  );
  assert.deepEqual(result, { status: 'received', paidAmount: 50, outstandingAmount: 0 });
});

test('payment schedules and payouts reject duplicate member-cycle records', () => {
  assert.ok(PaymentSchedule.schema.indexes().some(([keys, options]) =>
    keys.member === 1 && keys.cycle === 1 && options.unique === true));
  assert.ok(Payout.schema.indexes().some(([keys, options]) =>
    keys.member === 1 && keys.cycle === 1 && options.unique === true));
});

test('payout amount, identity, and provider-verification state are immutable', () => {
  for (const field of ['member', 'cycle', 'amount', 'payoutReference', 'recordedBy', 'method', 'providerVerified']) {
    assert.equal(Payout.schema.path(field).options.immutable, true, `${field} is immutable`);
  }
  assert.ok(Payout.schema.path('statusHistory').schema.path('changedBy'));
});
