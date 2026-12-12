import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDashboardSummary,
  dashboardMemberQuery,
} from '../controllers/dashboardController.js';

test('collector dashboard data is scoped to the logged-in collector', () => {
  const collectorId = '65f000000000000000000001';
  assert.deepEqual(dashboardMemberQuery({ role: 'collector', _id: collectorId }), {
    user: collectorId,
  });
  assert.deepEqual(dashboardMemberQuery({ role: 'admin', _id: collectorId }), {});
});

test('dashboard figures use confirmed contributions and saved schedule and payout records', () => {
  const now = new Date('2026-12-09T12:00:00.000Z');
  const member = { _id: 'member-1', name: 'Ama Mensah', susuGroup: 'Accra Circle' };
  const summary = buildDashboardSummary({
    now,
    members: [
      { ...member, isActive: true },
      { _id: 'member-2', name: 'Inactive', isActive: false },
    ],
    contributionCycles: [
      { _id: { member: 'member-1', cycle: 1 }, recordCount: 2, confirmedAmountCents: 5000 },
      { _id: { member: 'member-1', cycle: 2 }, recordCount: 1, confirmedAmountCents: 2000 },
    ],
    schedules: [
      {
        _id: 'schedule-today',
        member,
        cycle: 1,
        amountDue: 60,
        dueDate: new Date('2026-12-09T00:00:00.000Z'),
      },
      {
        _id: 'schedule-next',
        member,
        cycle: 2,
        amountDue: 50,
        dueDate: new Date('2026-12-12T00:00:00.000Z'),
      },
      {
        _id: 'schedule-past',
        member,
        cycle: 3,
        amountDue: 30,
        dueDate: new Date('2026-12-01T00:00:00.000Z'),
      },
    ],
    payouts: [{
      _id: 'payout-1',
      member,
      cycle: 1,
      amount: 40,
      status: 'paid',
      payoutReference: 'PAYOUT-1',
      paidAt: new Date('2026-12-08T12:00:00.000Z'),
    }],
  });

  assert.equal(summary.totalCustomers, 1);
  assert.equal(summary.totalContributionRecords, 3);
  assert.equal(summary.totalConfirmedContributions, 70);
  assert.equal(summary.outstandingBalance, 70);
  assert.deepEqual(summary.upcomingSchedules.map(({ id }) => id), ['schedule-today', 'schedule-next']);
  assert.equal(summary.upcomingSchedules[0].outstandingAmount, 10);
  assert.equal(summary.recentPayouts[0].payoutReference, 'PAYOUT-1');
  assert.equal(summary.recentPayouts[0].customer, 'Ama Mensah');
});

test('dashboard summary returns zero figures and empty transactions without records', () => {
  assert.deepEqual(buildDashboardSummary({
    members: [],
    contributionCycles: [],
    schedules: [],
    payouts: [],
    now: new Date('2026-12-09T12:00:00.000Z'),
  }), {
    totalCustomers: 0,
    totalContributionRecords: 0,
    totalConfirmedContributions: 0,
    outstandingBalance: 0,
    upcomingSchedules: [],
    recentPayouts: [],
    currency: 'GHS',
  });
});
