import { useEffect, useMemo, useState } from 'react';
import '../App.css';
import api from '../services/api';
import { formatCurrency, formatDate } from '../utils/formatters';

const EMPTY_FORM = { memberId: '', cycle: '1', amountDue: '', dueDate: '' };
const EMPTY_PLAN_FORM = {
  groupName: '',
  memberIds: [],
  payoutOrder: [],
  frequency: 'weekly',
  amountPerMember: '',
  startDate: '',
};
const STATUS_CLASS = { received: 'badge-success', pending: 'badge-warning', overdue: 'badge-danger', defaulted: 'badge-danger' };
const PaymentSchedules = () => {
  let user = {};
  try {
    user = JSON.parse(localStorage.getItem('susu_user') || '{}');
  } catch (error) {
    console.error('Unable to read the saved user profile:', error);
  }
  const isCustomer = user.role === 'customer' || user.role === 'member';
  const [schedules, setSchedules] = useState([]);
  const [members, setMembers] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [planForm, setPlanForm] = useState(EMPTY_PLAN_FORM);
  const [statusFilter, setStatusFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const groups = useMemo(() => [...new Set(members
    .filter((member) => member.isActive)
    .map((member) => member.group || member.susuGroup)
    .filter(Boolean))].sort((left, right) => left.localeCompare(right)), [members]);
  const planMembers = useMemo(() => members
    .filter((member) => member.isActive && (member.group || member.susuGroup) === planForm.groupName), [members, planForm.groupName]);
  const selectedMembers = planForm.payoutOrder
    .map((memberId) => planMembers.find((member) => member.id === memberId))
    .filter(Boolean);
  const visibleSchedules = useMemo(() => schedules.filter((schedule) => {
    if (statusFilter === 'upcoming') return schedule.status === 'pending';
    if (statusFilter === 'completed') return schedule.status === 'received';
    if (statusFilter === 'overdue') return ['overdue', 'defaulted'].includes(schedule.status);
    return true;
  }), [schedules, statusFilter]);

  const loadData = async () => {
    try {
      const [scheduleData, memberData] = await Promise.all([
        api.get('/payment-schedules'),
        isCustomer ? Promise.resolve({ members: [] }) : api.get('/members'),
      ]);
      setSchedules(scheduleData.schedules || []);
      setMembers((memberData.members || []).filter((member) => member.isActive));
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Unable to load payment schedules.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get('/payment-schedules'),
      isCustomer ? Promise.resolve({ members: [] }) : api.get('/members'),
    ])
      .then(([scheduleData, memberData]) => {
        if (active) {
          setSchedules(scheduleData.schedules || []);
          setMembers((memberData.members || []).filter((member) => member.isActive));
          setError('');
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load payment schedules.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isCustomer]);

  const handleCreate = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const result = await api.post('/payment-schedules', {
        memberId: form.memberId,
        cycle: Number(form.cycle),
        amountDue: Number(form.amountDue),
        dueDate: new Date(`${form.dueDate}T12:00:00`).toISOString(),
      });
      setSuccess(result.message);
      setShowModal(false);
      setForm(EMPTY_FORM);
      setLoading(true);
      await loadData();
    } catch (requestError) {
      setError(requestError.message || 'Unable to save this schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleGroupChange = (groupName) => {
    const groupMembers = members
      .filter((member) => member.isActive && (member.group || member.susuGroup) === groupName)
      .sort((left, right) => left.position - right.position || left.name.localeCompare(right.name));
    const memberIds = groupMembers.map((member) => member.id);
    setPlanForm((current) => ({
      ...current,
      groupName,
      memberIds,
      payoutOrder: memberIds,
    }));
  };

  const togglePlanMember = (memberId) => {
    setPlanForm((current) => {
      const selected = current.memberIds.includes(memberId);
      const memberIds = selected
        ? current.memberIds.filter((id) => id !== memberId)
        : [...current.memberIds, memberId];
      const payoutOrder = selected
        ? current.payoutOrder.filter((id) => id !== memberId)
        : [...current.payoutOrder, memberId];
      return { ...current, memberIds, payoutOrder };
    });
  };

  const movePayoutMember = (memberId, direction) => {
    setPlanForm((current) => {
      const index = current.payoutOrder.indexOf(memberId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.payoutOrder.length) return current;
      const payoutOrder = [...current.payoutOrder];
      [payoutOrder[index], payoutOrder[nextIndex]] = [payoutOrder[nextIndex], payoutOrder[index]];
      return { ...current, payoutOrder };
    });
  };

  const handleCreatePlan = async (event) => {
    event.preventDefault();
    setSavingPlan(true);
    setError('');
    setSuccess('');
    try {
      const result = await api.post('/payment-schedules/plans', {
        memberIds: planForm.memberIds,
        payoutOrder: planForm.payoutOrder,
        frequency: planForm.frequency,
        amountPerMember: Number(planForm.amountPerMember),
        startDate: planForm.startDate,
      });
      setSuccess(result.message);
      setPlanForm(EMPTY_PLAN_FORM);
      setLoading(true);
      await loadData();
    } catch (requestError) {
      setError(requestError.message || 'Unable to generate this contribution plan.');
    } finally {
      setSavingPlan(false);
    }
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">{isCustomer ? 'My Payment Schedule' : 'Payment Schedules'}</h1>
          <p className="page-subtitle">Statuses and outstanding amounts are calculated from saved contribution records and due dates.</p>
        </div>
        {!isCustomer && <button className="btn btn-primary" onClick={() => { setError(''); setShowModal(true); }}>Create schedule</button>}
      </div>
      {!isCustomer && (
        <section className="dashboard-section" aria-labelledby="contribution-plan-title">
          <div className="page-header">
            <div>
              <h2 className="page-title" id="contribution-plan-title">Generate group schedule</h2>
              <p className="page-subtitle">Create one contribution deadline per rotation cycle. Members must meet the existing eligibility requirements.</p>
            </div>
          </div>
          <form className="data-table-wrap" style={{ padding: 20 }} onSubmit={handleCreatePlan}>
            <div className="stats-grid stats-grid--four">
              <div className="form-group">
                <label className="form-label" htmlFor="plan-group">Susu group</label>
                <select className="form-input" id="plan-group" required value={planForm.groupName} onChange={(event) => handleGroupChange(event.target.value)}>
                  <option value="">Select a group</option>
                  {groups.map((group) => <option value={group} key={group}>{group}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="plan-frequency">Contribution frequency</label>
                <select className="form-input" id="plan-frequency" value={planForm.frequency} onChange={(event) => setPlanForm((current) => ({ ...current, frequency: event.target.value }))}>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Biweekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="plan-amount">Contribution per member (GH₵)</label>
                <input className="form-input" id="plan-amount" type="number" min="0.01" max="1000000000" step="0.01" required value={planForm.amountPerMember} onChange={(event) => setPlanForm((current) => ({ ...current, amountPerMember: event.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="plan-start-date">First contribution deadline</label>
                <input className="form-input" id="plan-start-date" type="date" required value={planForm.startDate} onChange={(event) => setPlanForm((current) => ({ ...current, startDate: event.target.value }))} />
              </div>
            </div>

            {planForm.groupName && (
              <div className="dashboard-section">
                <div className="page-header">
                  <div><h3 className="page-title" style={{ fontSize: '1.05rem' }}>Members and payout order</h3><p className="page-subtitle">{planForm.memberIds.length} selected member{planForm.memberIds.length === 1 ? '' : 's'} · {planForm.memberIds.length} rotation cycle{planForm.memberIds.length === 1 ? '' : 's'}</p></div>
                </div>
                {planMembers.map((member) => (
                  <label key={member.id} className="form-group" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <input type="checkbox" checked={planForm.memberIds.includes(member.id)} onChange={() => togglePlanMember(member.id)} />
                    <span>{member.name} <span className="page-subtitle">({member.email})</span></span>
                  </label>
                ))}
                {selectedMembers.length > 0 && (
                  <ol aria-label="Payout order" style={{ margin: '16px 0', paddingLeft: 24 }}>
                    {selectedMembers.map((member, index) => (
                      <li key={member.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
                        <span style={{ flex: 1 }}>{member.name}</span>
                        <button className="icon-btn" type="button" aria-label={`Move ${member.name} earlier in payout order`} disabled={index === 0} onClick={() => movePayoutMember(member.id, -1)}>↑</button>
                        <button className="icon-btn" type="button" aria-label={`Move ${member.name} later in payout order`} disabled={index === selectedMembers.length - 1} onClick={() => movePayoutMember(member.id, 1)}>↓</button>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}

            {planMembers.length === 0 && planForm.groupName && <p className="form-error">No active members are available in this group.</p>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="submit" className="btn btn-primary" disabled={savingPlan || planForm.memberIds.length === 0 || !planForm.startDate || !planForm.amountPerMember}>
                {savingPlan ? 'Generating schedules…' : 'Generate contribution schedules'}
              </button>
            </div>
          </form>
        </section>
      )}
      {error && <div className="page-alert" role="alert"><span>{error}</span><button className="btn btn-outline btn-sm" type="button" onClick={() => { setLoading(true); loadData(); }}>Retry</button></div>}
      {success && <div className="page-alert page-alert--success" role="status"><span>{success}</span></div>}
      <div className="page-toolbar">
        <label className="form-label" htmlFor="schedule-status-filter">Show schedules</label>
        <select className="form-input" id="schedule-status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="all">All statuses</option>
          <option value="upcoming">Upcoming</option>
          <option value="completed">Completed</option>
          <option value="overdue">Overdue</option>
        </select>
      </div>
      <div className="data-table-wrap">
        <table className="data-table">
          <thead><tr><th>Customer</th><th>Susu group</th><th>Cycle</th><th>Frequency</th><th>Due date</th><th>Amount due</th><th>Amount paid</th><th>Outstanding balance</th><th>Payout date</th><th>Payout recipient</th><th>Payment status</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={11}><div className="empty-state" role="status">Loading payment schedules…</div></td></tr>
              : error ? <tr><td colSpan={11}><div className="empty-state">Payment schedules are unavailable until the database request succeeds.</div></td></tr>
                : visibleSchedules.length === 0 ? <tr><td colSpan={11}><div className="empty-state"><p>No schedules match this status.</p></div></td></tr>
                : visibleSchedules.map((schedule) => (
                  <tr key={schedule.id}>
                    <td><span className="table-primary">{schedule.member?.name || 'Customer'}</span></td>
                    <td>{schedule.member?.susuGroup || '—'}</td>
                    <td>#{schedule.cycle}</td>
                    <td>{schedule.frequency || '—'}</td>
                    <td>{formatDate(schedule.dueDate)}</td>
                    <td className="financial-amount">{formatCurrency(schedule.amountDue)}</td>
                    <td className="financial-amount">{formatCurrency(schedule.paidAmount)}</td>
                    <td className="financial-amount">{formatCurrency(schedule.outstandingAmount)}</td>
                    <td>{schedule.payoutDate ? formatDate(schedule.payoutDate) : '—'}</td>
                    <td>{schedule.payoutRecipient?.name || '—'}</td>
                    <td><span className={`badge ${STATUS_CLASS[schedule.status]}`}>{schedule.status}</span></td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {showModal && !isCustomer && (
        <div className="modal-overlay" onClick={() => !saving && setShowModal(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="schedule-modal-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title" id="schedule-modal-title">Create payment schedule</h2><button className="icon-btn" type="button" aria-label="Close dialog" disabled={saving} onClick={() => setShowModal(false)}>×</button></div>
            <form onSubmit={handleCreate}>
              <div className="form-group">
                <label className="form-label" htmlFor="schedule-member">Customer</label>
                <select className="form-input" id="schedule-member" required value={form.memberId} onChange={(event) => setForm((value) => ({ ...value, memberId: event.target.value }))}>
                  <option value="">Select a customer</option>
                  {members.map((member) => <option value={member.id} key={member.id}>{member.name} — {member.group}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label" htmlFor="schedule-cycle">Cycle</label><input className="form-input" id="schedule-cycle" type="number" min="1" step="1" required value={form.cycle} onChange={(event) => setForm((value) => ({ ...value, cycle: event.target.value }))} /></div>
              <div className="form-group"><label className="form-label" htmlFor="schedule-amount">Amount due (GH₵)</label><input className="form-input" id="schedule-amount" type="number" min="0.01" step="0.01" required value={form.amountDue} onChange={(event) => setForm((value) => ({ ...value, amountDue: event.target.value }))} /></div>
              <div className="form-group"><label className="form-label" htmlFor="schedule-due-date">Due date</label><input className="form-input" id="schedule-due-date" type="date" required value={form.dueDate} onChange={(event) => setForm((value) => ({ ...value, dueDate: event.target.value }))} /></div>
              {members.length === 0 && <p className="form-error" role="status">Add an active customer before creating a schedule.</p>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}><button type="button" className="btn btn-outline" disabled={saving} onClick={() => setShowModal(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving || members.length === 0}>{saving ? 'Saving…' : 'Save schedule'}</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentSchedules;
