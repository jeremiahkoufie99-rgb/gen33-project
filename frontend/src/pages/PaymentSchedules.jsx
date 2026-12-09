import { useEffect, useState } from 'react';
import '../App.css';
import api from '../services/api';

const EMPTY_FORM = { memberId: '', cycle: '1', amountDue: '', dueDate: '' };
const STATUS_CLASS = { received: 'badge-success', pending: 'badge-warning', overdue: 'badge-danger' };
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
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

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

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">{isCustomer ? 'My Payment Schedule' : 'Payment Schedules'}</h1>
          <p className="page-subtitle">Statuses and outstanding amounts are calculated from saved contribution records and due dates.</p>
        </div>
        {!isCustomer && <button className="btn btn-primary" onClick={() => { setError(''); setShowModal(true); }}>Create schedule</button>}
      </div>
      {error && <div className="badge badge-danger" role="alert">{error}<button className="icon-btn" type="button" onClick={() => { setLoading(true); loadData(); }}>Retry</button></div>}
      {success && <div className="badge badge-success" role="status">{success}</div>}
      <div className="data-table-wrap">
        <table className="data-table">
          <thead><tr><th>Customer</th><th>Cycle</th><th>Due</th><th>Due (GH₵)</th><th>Paid (GH₵)</th><th>Outstanding (GH₵)</th><th>Status</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={7}><div className="empty-state" role="status">Loading payment schedules…</div></td></tr>
              : schedules.length === 0 ? <tr><td colSpan={7}><div className="empty-state"><p>No saved payment schedules yet.</p></div></td></tr>
                : schedules.map((schedule) => (
                  <tr key={schedule.id}>
                    <td>{schedule.member?.name || 'Customer'}</td>
                    <td>#{schedule.cycle}</td>
                    <td>{new Date(schedule.dueDate).toLocaleDateString()}</td>
                    <td>GH₵ {Number(schedule.amountDue).toLocaleString()}</td>
                    <td>GH₵ {Number(schedule.paidAmount).toLocaleString()}</td>
                    <td>GH₵ {Number(schedule.outstandingAmount).toLocaleString()}</td>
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
