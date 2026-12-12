import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import '../App.css';
import api from '../services/api';
import { formatCurrency, formatDate } from '../utils/formatters';

const EMPTY_FORM = { memberId: '', amount: '', cycle: '1', paidAt: '', notes: '', status: 'paid' };
const MAX_PAYMENT_DATE = new Date().toISOString().slice(0, 10);

const Payouts = () => {
  const navigate = useNavigate();
  let user = {};
  try {
    user = JSON.parse(localStorage.getItem('susu_user') || '{}');
  } catch (error) {
    console.error('Unable to read the saved user profile:', error);
  }
  const isCustomer = user.role === 'customer' || user.role === 'member';
  const [payouts, setPayouts] = useState([]);
  const [members, setMembers] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadData = async () => {
    try {
      const [payoutData, memberData] = await Promise.all([
        api.get('/payouts'),
        isCustomer ? Promise.resolve({ members: [] }) : api.get('/members'),
      ]);
      setPayouts(payoutData.payouts || []);
      setMembers((memberData.members || []).filter((member) => member.isActive));
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Unable to load payout history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/payouts'), isCustomer ? Promise.resolve({ members: [] }) : api.get('/members')])
      .then(([payoutData, memberData]) => {
        if (active) {
          setPayouts(payoutData.payouts || []);
          setMembers((memberData.members || []).filter((member) => member.isActive));
          setError('');
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load payout history.');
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
      const result = await api.post('/payouts', {
        memberId: form.memberId,
        cycle: Number(form.cycle),
        amount: Number(form.amount),
        status: form.status,
        ...(form.paidAt ? { paidAt: new Date(`${form.paidAt}T12:00:00`).toISOString() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      });
      setSuccess(`${result.message} Reference: ${result.payout.payoutReference}`);
      setShowModal(false);
      setForm(EMPTY_FORM);
      setLoading(true);
      await loadData();
    } catch (requestError) {
      setError(requestError.message || 'Unable to record this payout.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (payout) => {
    if (!window.confirm(`Mark payout ${payout.payoutReference} as paid?`)) return;
    setError('');
    setSuccess('');
    try {
      const result = await api.patch(`/payouts/${payout._id}/mark-paid`);
      setSuccess(result.message);
      setLoading(true);
      await loadData();
    } catch (requestError) {
      setError(requestError.message || 'Unable to update this payout.');
    }
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div><h1 className="page-title">{isCustomer ? 'My Payouts' : 'Payouts'}</h1><p className="page-subtitle">Payouts are collector-entered records and are not independently verified by a provider.</p></div>
        {!isCustomer && <button className="btn btn-primary" type="button" onClick={() => { setError(''); setShowModal(true); }}>Record payout</button>}
      </div>
      {error && <div className="page-alert" role="alert"><span>{error}</span><button className="btn btn-outline btn-sm" type="button" onClick={() => { setLoading(true); loadData(); }}>Retry</button></div>}
      {success && <div className="page-alert page-alert--success" role="status"><span>{success}</span></div>}
      <div className="data-table-wrap">
        <table className="data-table">
          <thead><tr><th>Customer</th><th>Susu group</th><th>Cycle</th><th>Payout amount</th><th>Payment status</th><th>Reference</th><th>Date paid</th><th>Receipt / action</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={8}><div className="empty-state" role="status">Loading payouts…</div></td></tr>
              : error ? <tr><td colSpan={8}><div className="empty-state">Payout records are unavailable until the database request succeeds.</div></td></tr>
                : payouts.length === 0 ? <tr><td colSpan={8}><div className="empty-state"><p>No saved payouts yet.</p></div></td></tr>
                : payouts.map((payout) => (
                  <tr key={payout._id}>
                    <td><span className="table-primary">{payout.member?.name || 'Customer'}</span></td>
                    <td>{payout.member?.susuGroup || '—'}</td>
                    <td>#{payout.cycle}</td>
                    <td className="financial-amount">{formatCurrency(payout.amount)}</td>
                    <td><span className={`badge ${payout.status === 'paid' ? 'badge-success' : 'badge-warning'}`}>{payout.status === 'paid' ? 'Paid' : 'Pending'}</span></td>
                    <td className="table-reference">{payout.payoutReference}</td>
                    <td>{formatDate(payout.paidAt)}</td>
                    <td><div className="actions-cell">
                      {payout.status === 'pending' && !isCustomer && <button className="btn btn-outline" type="button" onClick={() => handleMarkPaid(payout)}>Mark paid</button>}
                      {payout.status === 'paid' && <button className="btn btn-outline" type="button" onClick={() => navigate(`/payout-receipts/${payout._id}`)}>Receipt</button>}
                    </div></td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {showModal && !isCustomer && (
        <div className="modal-overlay" onClick={() => !saving && setShowModal(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="payout-modal-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title" id="payout-modal-title">Record a payout</h2><button className="icon-btn" type="button" aria-label="Close dialog" disabled={saving} onClick={() => setShowModal(false)}>×</button></div>
            <form onSubmit={handleCreate}>
              <div className="form-group"><label className="form-label" htmlFor="payout-member">Customer</label><select className="form-input" id="payout-member" required value={form.memberId} onChange={(event) => setForm((value) => ({ ...value, memberId: event.target.value }))}><option value="">Select a customer</option>{members.map((member) => <option value={member.id} key={member.id}>{member.name} — {member.group}</option>)}</select></div>
              <div className="form-group"><label className="form-label" htmlFor="payout-cycle">Cycle</label><input className="form-input" id="payout-cycle" type="number" min="1" step="1" required value={form.cycle} onChange={(event) => setForm((value) => ({ ...value, cycle: event.target.value }))} /></div>
              <div className="form-group"><label className="form-label" htmlFor="payout-amount">Amount (GH₵)</label><input className="form-input" id="payout-amount" type="number" min="0.01" step="0.01" required value={form.amount} onChange={(event) => setForm((value) => ({ ...value, amount: event.target.value }))} /></div>
              <div className="form-group"><label className="form-label" htmlFor="payout-status">Payout status</label><select className="form-input" id="payout-status" value={form.status} onChange={(event) => setForm((value) => ({ ...value, status: event.target.value, paidAt: event.target.value === 'pending' ? '' : value.paidAt }))}><option value="paid">Paid now</option><option value="pending">Pending</option></select></div>
              {form.status === 'paid' && <div className="form-group"><label className="form-label" htmlFor="payout-date">Date paid</label><input className="form-input" id="payout-date" type="date" max={MAX_PAYMENT_DATE} value={form.paidAt} onChange={(event) => setForm((value) => ({ ...value, paidAt: event.target.value }))} /></div>}
              <div className="form-group"><label className="form-label" htmlFor="payout-notes">Notes (optional)</label><textarea className="form-input" id="payout-notes" maxLength={500} value={form.notes} onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))} /></div>
              {members.length === 0 && <p className="form-error" role="status">Add an active customer before recording a payout.</p>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}><button type="button" className="btn btn-outline" disabled={saving} onClick={() => setShowModal(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving || members.length === 0}>{saving ? 'Saving…' : 'Save payout'}</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Payouts;
