import { useEffect, useMemo, useState } from 'react';
import '../App.css';
import api from '../services/api';

const EMPTY_FORM = { memberId: '', amount: '', cycle: '1', paidAt: '', notes: '' };
const STATUS_CLASS = { confirmed: 'badge-success', pending: 'badge-warning', missed: 'badge-danger' };
const MAX_PAID_DATE = new Date().toISOString().slice(0, 10);

const Contributions = () => {
  const [contributions, setContributions] = useState([]);
  const [members, setMembers] = useState([]);
  const [totalContributed, setTotalContributed] = useState(0);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [requestId, setRequestId] = useState('');

  const loadData = async () => {
    try {
      const [contributionData, balanceData, memberData] = await Promise.all([
        api.get('/contributions'),
        api.get('/contributions/balance'),
        api.get('/members'),
      ]);
      setContributions(contributionData.contributions || []);
      setTotalContributed(balanceData.totalContributed || 0);
      setMembers((memberData.members || []).filter((member) => member.isActive));
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Unable to load contributions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get('/contributions'),
      api.get('/contributions/balance'),
      api.get('/members'),
    ])
      .then(([contributionData, balanceData, memberData]) => {
        if (active) {
          setContributions(contributionData.contributions || []);
          setTotalContributed(balanceData.totalContributed || 0);
          setMembers((memberData.members || []).filter((member) => member.isActive));
          setError('');
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load contributions.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => contributions.filter((item) => {
    const name = item.member?.name || '';
    const group = item.member?.susuGroup || '';
    const matchSearch = `${name} ${group} ${item.transactionReference}`.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'all' || item.status === filterStatus;
    return matchSearch && matchStatus;
  }), [contributions, filterStatus, search]);

  const handleAdd = async (event) => {
    event.preventDefault();
    const confirmed = window.confirm(
      `Record GH₵${Number(form.amount).toFixed(2)} as manually received from ${members.find((member) => member.id === form.memberId)?.name || 'this customer'} for cycle ${form.cycle}?`,
    );
    if (!confirmed) return;

    const stableRequestId = requestId || crypto.randomUUID();
    setRequestId(stableRequestId);
    setSaving(true);
    setError('');
    setSuccess('');
    setFieldErrors({});
    try {
      const result = await api.post('/contributions', {
        memberId: form.memberId,
        amount: Number(form.amount),
        cycle: Number(form.cycle),
        ...(form.paidAt ? { paidAt: new Date(`${form.paidAt}T12:00:00`).toISOString() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      }, { headers: { 'Idempotency-Key': stableRequestId } });
      setSuccess(`${result.message} Reference: ${result.contribution.transactionReference}`);
      setShowModal(false);
      setForm(EMPTY_FORM);
      setRequestId('');
      setLoading(true);
      await loadData();
    } catch (requestError) {
      setError(requestError.message || 'Unable to record this contribution.');
      setFieldErrors(requestError.validationErrors || {});
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Contributions</h1>
          <p className="page-subtitle">Confirmed manually recorded total: GH₵ {Number(totalContributed).toLocaleString()}</p>
        </div>
        <button id="record-contribution-btn" className="btn btn-primary" type="button" onClick={() => { setError(''); setShowModal(true); }}>
          Record contribution
        </button>
      </div>
      <div className="preview-notice" role="note">Manual contributions are collector-entered records; they are not independently verified by a payment provider.</div>
      {error && <div className="badge badge-danger" role="alert">{error}<button className="icon-btn" type="button" onClick={() => { setLoading(true); loadData(); }}>Retry</button></div>}
      {success && <div className="badge badge-success" role="status">{success}</div>}

      <div style={{ display: 'flex', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
        <div className="search-bar" style={{ flex: 1, minWidth: 220, maxWidth: 360 }}>
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input id="contribution-search" type="search" aria-label="Search contributions" placeholder="Search customer or reference" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <select id="status-filter" className="form-input" aria-label="Filter by status" style={{ maxWidth: 180 }} value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
          <option value="all">All statuses</option>
          <option value="confirmed">Received</option>
          <option value="pending">Pending</option>
          <option value="missed">Missed</option>
        </select>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead><tr><th>Customer</th><th>Group</th><th>Amount (GH₵)</th><th>Cycle</th><th>Status</th><th>Reference</th><th>Date</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={7}><div className="empty-state" role="status">Loading contributions…</div></td></tr>
              : filtered.length === 0 ? <tr><td colSpan={7}><div className="empty-state"><span className="empty-icon" aria-hidden="true">◎</span><p>{search || filterStatus !== 'all' ? 'No contributions match these filters.' : 'No saved contributions yet.'}</p></div></td></tr>
                : filtered.map((item) => (
                  <tr key={item.id}>
                    <td>{item.member?.name || 'Customer'}</td>
                    <td>{item.member?.susuGroup || '—'}</td>
                    <td>GH₵ {Number(item.amount).toLocaleString()}</td>
                    <td>#{item.cycle}</td>
                    <td><span className={`badge ${STATUS_CLASS[item.status]}`}>{item.status === 'confirmed' ? 'Received (manual)' : item.status}</span></td>
                    <td>{item.transactionReference}</td>
                    <td>{new Date(item.paidAt).toLocaleDateString()}</td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => !saving && setShowModal(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="contribution-modal-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title" id="contribution-modal-title">Record a contribution</h2><button className="icon-btn" type="button" aria-label="Close dialog" disabled={saving} onClick={() => setShowModal(false)}>×</button></div>
            {error && <div className="badge badge-danger" role="alert">{error}</div>}
            <form onSubmit={handleAdd}>
              <div className="form-group">
                <label className="form-label" htmlFor="contribution-member">Customer</label>
                <select id="contribution-member" className="form-input" required value={form.memberId} onChange={(event) => setForm((value) => ({ ...value, memberId: event.target.value }))}>
                  <option value="">Select a customer</option>
                  {members.map((member) => <option value={member.id} key={member.id}>{member.name} — {member.group || member.susuGroup}</option>)}
                </select>
                {members.length === 0 && <span className="form-error">Add an active customer before recording a contribution.</span>}
              </div>
              <div className="form-group"><label className="form-label" htmlFor="contribution-amount">Amount (GH₵)</label><input id="contribution-amount" className={`form-input${fieldErrors.amount ? ' error' : ''}`} type="number" min="0.01" step="0.01" required value={form.amount} onChange={(event) => setForm((value) => ({ ...value, amount: event.target.value }))} />{fieldErrors.amount && <span className="form-error">{fieldErrors.amount}</span>}</div>
              <div className="form-group"><label className="form-label" htmlFor="contribution-cycle">Scheduled cycle</label><input id="contribution-cycle" className="form-input" type="number" min="1" step="1" required value={form.cycle} onChange={(event) => setForm((value) => ({ ...value, cycle: event.target.value }))} /></div>
              <div className="form-group"><label className="form-label" htmlFor="contribution-date">Date received</label><input id="contribution-date" className="form-input" type="date" max={MAX_PAID_DATE} value={form.paidAt} onChange={(event) => setForm((value) => ({ ...value, paidAt: event.target.value }))} /></div>
              <div className="form-group"><label className="form-label" htmlFor="contribution-notes">Notes (optional)</label><textarea id="contribution-notes" className="form-input" maxLength="500" value={form.notes} onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))} /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                <button type="button" className="btn btn-outline" disabled={saving} onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving || members.length === 0}>{saving ? 'Saving…' : 'Confirm contribution'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Contributions;
