export const getScheduleStatus = (schedule, contribution, now = new Date()) => {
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
  const status = dueDay < currentDay ? 'overdue' : 'pending';

  return { status, paidAmount, outstandingAmount };
};
