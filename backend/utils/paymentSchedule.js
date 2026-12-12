export const CONTRIBUTION_FREQUENCIES = Object.freeze([
  'daily',
  'weekly',
  'biweekly',
  'monthly',
]);

const DAY_MS = 24 * 60 * 60 * 1000;

export const addContributionInterval = (startDate, frequency, intervalIndex) => {
  const start = new Date(startDate);
  if (Number.isNaN(start.getTime())) throw new TypeError('A valid start date is required.');
  if (!CONTRIBUTION_FREQUENCIES.includes(frequency)) throw new TypeError('Contribution frequency is invalid.');
  if (!Number.isInteger(intervalIndex) || intervalIndex < 0) throw new RangeError('Interval index must be a non-negative integer.');

  if (frequency === 'monthly') {
    const monthIndex = start.getUTCFullYear() * 12 + start.getUTCMonth() + intervalIndex;
    const year = Math.floor(monthIndex / 12);
    const month = monthIndex % 12;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(
      year,
      month,
      Math.min(start.getUTCDate(), lastDay),
      start.getUTCHours(),
      start.getUTCMinutes(),
      start.getUTCSeconds(),
      start.getUTCMilliseconds(),
    ));
  }

  const daysPerInterval = frequency === 'daily' ? 1 : frequency === 'weekly' ? 7 : 14;
  return new Date(start.getTime() + daysPerInterval * intervalIndex * DAY_MS);
};

export const payoutDateAfterDeadline = (dueDate) => {
  const payoutDate = new Date(dueDate);
  if (Number.isNaN(payoutDate.getTime())) throw new TypeError('A valid contribution deadline is required.');
  payoutDate.setUTCDate(payoutDate.getUTCDate() + 1);
  return payoutDate;
};

export const buildContributionScheduleDates = ({ startDate, frequency, memberCount }) => {
  if (!Number.isInteger(memberCount) || memberCount < 1) {
    throw new RangeError('Member count must be a positive integer.');
  }

  return Array.from({ length: memberCount }, (_, index) => {
    const dueDate = addContributionInterval(startDate, frequency, index);
    return { cycle: index + 1, dueDate, payoutDate: payoutDateAfterDeadline(dueDate) };
  });
};

export const confirmedContributionMap = (totals) => new Map(
  totals.map((item) => [
    `${item._id.member}:${item._id.cycle}`,
    {
      amount: item.confirmedAmountCents / 100,
      status: 'confirmed',
    },
  ]),
);

export const getScheduleStatus = (schedule, contribution, now = new Date(), payoutReceived = false) => {
  const amountDue = Math.round(schedule.amountDue * 100) / 100;
  const paidAmount = contribution?.status === 'confirmed'
    ? Math.round(contribution.amount * 100) / 100
    : 0;
  const outstandingAmount = Math.max(0, Math.round((amountDue - paidAmount) * 100) / 100);

  if (outstandingAmount === 0) {
    return { status: 'received', paidAmount, outstandingAmount };
  }

  const dueDate = new Date(schedule.dueDate);
  const dueDay = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
  const currentDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const status = dueDay < currentDay
    ? (payoutReceived ? 'defaulted' : 'overdue')
    : 'pending';

  return { status, paidAmount, outstandingAmount };
};
