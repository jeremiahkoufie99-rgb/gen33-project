import assert from 'node:assert/strict';
import test from 'node:test';
import PaymentSchedule from '../models/PaymentSchedule.js';
import Payout from '../models/Payout.js';
import {
  buildContributionScheduleDates,
  confirmedContributionMap,
  getScheduleStatus,
} from '../utils/paymentSchedule.js';
import { reminderStageFor } from '../utils/paymentReminderService.js';

test('a schedule without payment is pending through its due calendar day', () => {
  const result = getScheduleStatus(
    { amountDue: 50, dueDate: '2026-11-04T00:00:00.000Z' },
    null,
    new Date('2026-11-04T17:00:00.000Z'),
  );
  assert.deepEqual(result, { status: 'pending', paidAmount: 0, outstandingAmount: 50 });
});

test('recurring schedule dates support every requested contribution frequency', () => {
  const startDate = new Date('2026-01-01T00:00:00.000Z');
  const expected = {
    daily: '2026-01-03T00:00:00.000Z',
    weekly: '2026-01-15T00:00:00.000Z',
    biweekly: '2026-01-29T00:00:00.000Z',
    monthly: '2026-03-01T00:00:00.000Z',
  };

  for (const [frequency, lastDueDate] of Object.entries(expected)) {
    const dates = buildContributionScheduleDates({ startDate, frequency, memberCount: 3 });
    assert.equal(dates.length, 3);
    assert.equal(dates[2].dueDate.toISOString(), lastDueDate);
    assert.equal(
      dates[2].payoutDate.toISOString(),
      new Date(new Date(lastDueDate).getTime() + 24 * 60 * 60 * 1000).toISOString(),
    );
  }
});

test('monthly contribution schedules clamp to month end without drifting later cycles', () => {
  const dates = buildContributionScheduleDates({
    startDate: new Date('2026-01-31T00:00:00.000Z'),
    frequency: 'monthly',
    memberCount: 3,
  });
  assert.deepEqual(dates.map(({ dueDate }) => dueDate.toISOString()), [
    '2026-01-31T00:00:00.000Z',
    '2026-02-28T00:00:00.000Z',
    '2026-03-31T00:00:00.000Z',
  ]);
});

test('an unpaid schedule becomes overdue after its due calendar day', () => {
  const result = getScheduleStatus(
    { amountDue: 50, dueDate: '2026-11-03T23:59:59.999Z' },
    null,
    new Date('2026-11-04T00:00:00.000Z'),
  );
  assert.deepEqual(result, { status: 'overdue', paidAmount: 0, outstandingAmount: 50 });
});

test('a late schedule after a verified payout is marked defaulted for review', () => {
  assert.deepEqual(getScheduleStatus(
    { amountDue: 50, dueDate: '2026-11-03T00:00:00.000Z' },
    null,
    new Date('2026-11-04T00:00:00.000Z'),
    true,
  ), { status: 'defaulted', paidAmount: 0, outstandingAmount: 50 });
});

test('reminder stages use UTC calendar days and only cover the three-day window', () => {
  const now = new Date('2026-11-01T22:00:00.000Z');
  assert.equal(reminderStageFor('2026-11-04T08:00:00.000Z', now), 'payment_reminder');
  assert.equal(reminderStageFor('2026-11-01T08:00:00.000Z', now), 'payment_due');
  assert.equal(reminderStageFor('2026-10-31T08:00:00.000Z', now), 'payment_overdue');
  assert.equal(reminderStageFor('2026-11-05T08:00:00.000Z', now), null);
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

test('pending and rejected contributions do not reduce scheduled balances', () => {
  for (const status of ['pending', 'rejected']) {
    assert.deepEqual(getScheduleStatus(
      { amountDue: 50, dueDate: '2026-11-04T00:00:00.000Z' },
      { amount: 50, status },
      new Date('2026-11-04T12:00:00.000Z'),
    ), { status: 'pending', paidAmount: 0, outstandingAmount: 50 });
  }
});

test('confirmed contribution totals are keyed by both member and cycle', () => {
  const totals = confirmedContributionMap([
    { _id: { member: 'member-a', cycle: 1 }, confirmedAmountCents: 16000 },
    { _id: { member: 'member-a', cycle: 2 }, confirmedAmountCents: 5000 },
    { _id: { member: 'member-b', cycle: 1 }, confirmedAmountCents: 8000 },
  ]);
  assert.deepEqual(totals.get('member-a:1'), { amount: 160, status: 'confirmed' });
  assert.deepEqual(totals.get('member-a:2'), { amount: 50, status: 'confirmed' });
  assert.deepEqual(totals.get('member-b:1'), { amount: 80, status: 'confirmed' });
  assert.equal(totals.get('member-b:2'), undefined);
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
