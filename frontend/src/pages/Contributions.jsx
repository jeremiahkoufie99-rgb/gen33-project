import { useCallback, useEffect, useMemo, useState } from 'react';
import '../App.css';
import StatCard from '../components/StatCard';
import api from '../services/api';
import { formatCurrency, formatDate } from '../utils/formatters';

const EMPTY_FORM = {
  memberId: '',
  group: '',
  amount: '',
  cycle: '1',
  paidAt: new Date().toISOString().slice(0, 10),
  transactionReference: '',
  status: 'pending',
  notes: '',
};
const STATUS_CLASS = {
  confirmed: 'badge-success',
  pending: 'badge-warning',
  rejected: 'badge-danger',
  missed: 'badge-danger',
};
const MAX_PAID_DATE = new Date().toISOString().slice(0, 10);
const isMongoId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
const normalizeRecordId = (record) => {
  const rawId = record.id ?? record._id?.$oid ?? record._id;
  return typeof rawId === 'string' ? rawId : '';
};

const Contributions = () => {
  let user = {};
  try {
    user = JSON.parse(localStorage.getItem('susu_user') || '{}');
  } catch (error) {
    console.error('Unable to read the saved user profile:', error);
  }
  const role = user.role === 'member' ? 'customer' : user.role;
  const isAdmin = role === 'admin';
  const [contributions, setContributions] = useState([]);
  const [members, setMembers] = useState([]);
  const [statistics, setStatistics] = useState(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState('add');
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [requestId, setRequestId] = useState('');
  const [busyId, setBusyId] = useState('');

  const fetchData = useCallback(async () => {
    const [contributionResult, statisticsResult, memberResult] = await Promise.allSettled([
      api.getContributions(),
      api.get('/contributions/statistics'),
      api.get('/members'),
    ]);
    if (contributionResult.status === 'rejected') throw contributionResult.reason;
    const errorMessage = (reason, fallback) => reason instanceof Error ? reason.message : String(reason || fallback);
    const ancillaryErrors = [
      statisticsResult.status === 'rejected'
        ? `Contribution statistics: ${errorMessage(statisticsResult.reason, 'Unable to load statistics.')}`
        : '',
      memberResult.status === 'rejected'
        ? `Customers: ${errorMessage(memberResult.reason, 'Unable to load customers.')}`
        : '',
    ].filter(Boolean);

    return {
      contributions: (contributionResult.value.contributions || []).map((item) => ({
        ...item,
        id: normalizeRecordId(item),
      })),
      statistics: statisticsResult.status === 'fulfilled'
        ? statisticsResult.value
        : null,
      members: memberResult.status === 'fulfilled'
        ? (memberResult.value.members || []).filter((member) => member.isActive)
        : [],
      ancillaryError: ancillaryErrors.join(' '),
    };
  }, []);

  const applyData = useCallback((data) => {
    setContributions(data.contributions);
    setStatistics(data.statistics);
    setMembers(data.members);
    setError(data.ancillaryError);
  }, []);

  const refreshData = async () => {
    setLoading(true);
    try {
      applyData(await fetchData());
    } catch (requestError) {
      setError(requestError.message || 'Unable to load contributions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchData()
      .then((data) => {
        if (active) {
          applyData(data);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load contributions.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [applyData, fetchData]);

  const groups = useMemo(
    () => [...new Set(members.map((member) => member.group || member.susuGroup).filter(Boolean))].sort(),
    [members],
  );
  const groupMembers = useMemo(
    () => members.filter((member) => (member.group || member.susuGroup) === form.group),
    [form.group, members],
  );
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return contributions.filter((item) => {
      const name = item.member?.name || '';
      const group = item.member?.susuGroup || '';
      const matchesSearch = !term
        || `${name} ${group} ${item.transactionReference}`.toLowerCase().includes(term);
      const matchesStatus = filterStatus === 'all'
        || item.status === filterStatus
        || (filterStatus === 'rejected' && item.status === 'missed');
      return matchesSearch && matchesStatus;
    });
  }, [contributions, filterStatus, search]);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditing(null);
    setRequestId('');
    setFieldErrors({});
    setFormError('');
  };

  const openAdd = () => {
    resetForm();
    setModalMode('add');
    setError('');
    setSuccess('');
    setShowModal(true);
  };

  const openEdit = (record) => {
    if (!isMongoId(record.id)) {
      setError('This contribution does not have a valid MongoDB record ID. Refresh the list and try again.');
      return;
    }
    setEditing(record);
    setModalMode('edit');
    setForm({
      ...EMPTY_FORM,
      memberId: record.member?._id || record.member?.id || '',
      group: record.member?.susuGroup || '',
      amount: String(record.amount),
      cycle: String(record.cycle),
      paidAt: new Date(record.paidAt).toISOString().slice(0, 10),
      transactionReference: record.transactionReference,
      status: record.status === 'missed' ? 'rejected' : record.status,
      notes: record.notes || '',
    });
    setFieldErrors({});
    setFormError('');
    setError('');
    setShowModal(true);
  };

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setRequestId('');
    setFieldErrors((current) => ({ ...current, [field]: '' }));
    setFormError('');
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const member = groupMembers.find((item) => item.id === form.memberId);
    if (modalMode === 'add' && !member) {
      setFormError('Select a registered customer from the selected Susu group.');
      return;
    }
    if (form.status === 'confirmed' && (modalMode === 'add' || form.status !== editing?.status)
      && !window.confirm('Mark this manually recorded contribution as confirmed? No payment provider verifies it.')) return;

    setSaving(true);
    setError('');
    setSuccess('');
    setFormError('');
    setFieldErrors({});
    try {
      const payload = {
        amount: Number(form.amount),
        cycle: Number(form.cycle),
        paidAt: new Date(`${form.paidAt}T12:00:00`).toISOString(),
        status: form.status,
        notes: form.notes.trim(),
        ...(form.transactionReference.trim()
          ? { transactionReference: form.transactionReference.trim() }
          : {}),
      };

      let result;
      if (modalMode === 'add') {
        const stableRequestId = requestId || crypto.randomUUID();
        setRequestId(stableRequestId);
        result = await api.post('/contributions', {
          ...payload,
          memberId: form.memberId,
        }, { headers: { 'Idempotency-Key': stableRequestId } });
      } else {
        if (!isMongoId(editing?.id)) {
          setFormError('This contribution does not have a valid MongoDB record ID. Refresh and try again.');
          return;
        }
        result = await api.patch(`/contributions/${editing.id}`, payload);
      }

      setSuccess(result.message);
      setShowModal(false);
      resetForm();
      await refreshData();
    } catch (requestError) {
      setFormError(requestError.message || 'Unable to save this contribution.');
      setFieldErrors(requestError.validationErrors || {});
    } finally {
      setSaving(false);
    }
  };

  const handleView = async (record) => {
    if (!isMongoId(record.id)) {
      setError('This contribution does not have a valid MongoDB record ID. Refresh the list and try again.');
      return;
    }
    setBusyId(record.id);
    setError('');
    try {
      const result = await api.get(`/contributions/${record.id}`);
      setViewing(result.contribution);
    } catch (requestError) {
      setError(requestError.message || 'Unable to load this contribution.');
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (record) => {
    if (!isMongoId(record.id)) {
      setError('This contribution does not have a valid MongoDB record ID. Refresh the list and try again.');
      return;
    }
    const prompt = `Remove contribution ${record.transactionReference} from active records? Its audit history will be retained.`;
    if (!window.confirm(prompt)) return;

    setBusyId(record.id);
    setError('');
    setSuccess('');
    try {
      const result = await api.delete(`/contributions/${record.id}`);
      setSuccess(result.message);
      await refreshData();
    } catch (requestError) {
      setError(requestError.message || 'Unable to delete this contribution.');
    } finally {
      setBusyId('');
    }
  };

  const fieldError = (field) => fieldErrors[field] && <span className="form-error">{fieldErrors[field]}</span>;

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Contributions</h1>
          <p className="page-subtitle">Track saved customer contributions and their payment status.</p>
        </div>
        <button id="record-contribution-btn" className="btn btn-primary" type="button" onClick={openAdd}>
          Record contribution
        </button>
      </div>

      <div className="stats-grid stats-grid--two" aria-label="Contribution statistics">
        <StatCard label="Total confirmed contributions" value={statistics ? formatCurrency(statistics.totalConfirmedContributions) : '—'} icon="₵" color="teal" />
        <StatCard label="Total contribution records" value={statistics ? Number(statistics.totalContributionRecords).toLocaleString() : '—'} icon="▤" color="purple" />
      </div>
      <div className="preview-notice" role="note">Contributions are manually recorded and are not independently verified by a payment provider.</div>
      {error && <div className="page-alert" role="alert"><span>{error}</span><button className="btn btn-outline btn-sm" type="button" onClick={refreshData}>Retry</button></div>}
      {success && <div className="page-alert page-alert--success" role="status"><span>{success}</span></div>}

      <div className="page-toolbar">
        <div className="search-bar">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input type="search" aria-label="Search contributions" placeholder="Search customer, group or reference" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <select className="form-input" aria-label="Filter by payment status" value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead><tr><th>Customer</th><th>Group</th><th>Amount (GH₵)</th><th>Cycle</th><th>Date</th><th>Payment status</th><th>Reference</th><th>Actions</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={8}><div className="empty-state" role="status">Loading contributions…</div></td></tr>
              : filtered.length === 0 ? <tr><td colSpan={8}><div className="empty-state"><span className="empty-icon" aria-hidden="true">◎</span><p>{search || filterStatus !== 'all' ? 'No contributions match these filters.' : 'No saved contributions yet.'}</p></div></td></tr>
                : filtered.map((item) => (
                  <tr key={item.id}>
                    <td><span className="table-primary">{item.member?.name || 'Customer'}</span></td>
                    <td>{item.member?.susuGroup || '—'}</td>
                    <td className="financial-amount">{formatCurrency(item.amount)}</td>
                    <td>#{item.cycle}</td>
                    <td>{formatDate(item.paidAt)}</td>
                    <td><span className={`badge ${STATUS_CLASS[item.status] || 'badge-warning'}`}>{item.status === 'missed' ? 'Rejected' : item.status}</span></td>
                    <td className="table-reference">{item.transactionReference}</td>
                    <td>
                      <div className="actions-cell">
                        <button className="btn btn-outline btn-sm" type="button" disabled={busyId === item.id || !isMongoId(item.id)} onClick={() => handleView(item)}>View</button>
                        <button className="btn btn-outline btn-sm" type="button" disabled={busyId === item.id || !isMongoId(item.id)} onClick={() => openEdit(item)}>Edit</button>
                        {isAdmin && <button className="btn btn-outline btn-sm" type="button" disabled={busyId === item.id || !isMongoId(item.id)} onClick={() => handleDelete(item)}>{busyId === item.id ? 'Working…' : 'Delete'}</button>}
                      </div>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => !saving && setShowModal(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="contribution-modal-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title" id="contribution-modal-title">
                {modalMode === 'add' ? 'Record customer contribution' : 'Edit contribution'}
              </h2>
              <button className="icon-btn" type="button" aria-label="Close dialog" disabled={saving} onClick={() => setShowModal(false)}>×</button>
            </div>
            {formError && <div className="badge badge-danger" role="alert">{formError}</div>}
            <form onSubmit={handleSave}>
              {modalMode === 'add' ? (
                <>
                  <div className="form-group">
                    <label className="form-label" htmlFor="contribution-group">Susu group</label>
                    <select id="contribution-group" className="form-input" required value={form.group} onChange={(event) => { setForm((current) => ({ ...current, group: event.target.value, memberId: '' })); setFormError(''); }}>
                      <option value="">Select a Susu group</option>
                      {groups.map((group) => <option value={group} key={group}>{group}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="contribution-member">Registered customer</label>
                    <select id="contribution-member" className={`form-input${fieldErrors.memberId ? ' error' : ''}`} required disabled={!form.group} value={form.memberId} onChange={(event) => updateForm('memberId', event.target.value)}>
                      <option value="">Select a customer</option>
                      {groupMembers.map((member) => <option value={member.id} key={member.id}>{member.name}</option>)}
                    </select>
                    {members.length === 0 && <span className="form-error" role="status">Add an active customer before recording a real contribution.</span>}
                    {fieldError('memberId')}
                  </div>
                </>
              ) : (
                <div className="preview-notice" role="note">Customer and group are linked to the registered customer and cannot be changed here.</div>
              )}
              <div className="form-group"><label className="form-label" htmlFor="contribution-amount">Amount (GH₵)</label><input id="contribution-amount" className={`form-input${fieldErrors.amount ? ' error' : ''}`} type="number" min="0.01" max="1000000000" step="0.01" required value={form.amount} onChange={(event) => updateForm('amount', event.target.value)} />{fieldError('amount')}</div>
              <div className="form-group"><label className="form-label" htmlFor="contribution-cycle">Contribution cycle</label><input id="contribution-cycle" className={`form-input${fieldErrors.cycle ? ' error' : ''}`} type="number" min="1" step="1" required value={form.cycle} onChange={(event) => updateForm('cycle', event.target.value)} />{fieldError('cycle')}</div>
              <div className="form-group"><label className="form-label" htmlFor="contribution-date">Contribution date</label><input id="contribution-date" className={`form-input${fieldErrors.paidAt ? ' error' : ''}`} type="date" max={MAX_PAID_DATE} required value={form.paidAt} onChange={(event) => updateForm('paidAt', event.target.value)} />{fieldError('paidAt')}</div>
              <div className="form-group"><label className="form-label" htmlFor="contribution-reference">Transaction reference</label><input id="contribution-reference" className={`form-input${fieldErrors.transactionReference ? ' error' : ''}`} type="text" minLength="3" maxLength="80" placeholder="Leave blank to generate one" required={modalMode === 'edit'} value={form.transactionReference} onChange={(event) => updateForm('transactionReference', event.target.value)} />{fieldError('transactionReference')}</div>
              <div className="form-group"><label className="form-label" htmlFor="contribution-status">Payment status</label><select id="contribution-status" className={`form-input${fieldErrors.status ? ' error' : ''}`} required value={form.status} onChange={(event) => updateForm('status', event.target.value)}><option value="pending">Pending</option><option value="confirmed">Confirmed (manual)</option><option value="rejected">Rejected</option></select>{fieldError('status')}</div>
              <div className="form-group"><label className="form-label" htmlFor="contribution-notes">Notes (optional)</label><textarea id="contribution-notes" className="form-input" maxLength="500" value={form.notes} onChange={(event) => updateForm('notes', event.target.value)} /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}><button type="button" className="btn btn-outline" disabled={saving} onClick={() => setShowModal(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving || (modalMode === 'add' && members.length === 0)}>{saving ? 'Saving…' : modalMode === 'add' ? 'Save actual contribution' : 'Save changes'}</button></div>
            </form>
          </div>
        </div>
      )}

      {viewing && (
        <div className="modal-overlay" onClick={() => setViewing(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="contribution-view-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title" id="contribution-view-title">Contribution details</h2><button className="icon-btn" type="button" aria-label="Close dialog" onClick={() => setViewing(null)}>×</button></div>
            <dl>
              <dt>Customer</dt><dd>{viewing.member?.name}</dd>
              <dt>Group</dt><dd>{viewing.member?.susuGroup || viewing.susuGroup}</dd>
              <dt>Amount</dt><dd>GH₵ {Number(viewing.amount).toLocaleString()}</dd>
              <dt>Cycle</dt><dd>#{viewing.cycle}</dd>
              <dt>Date</dt><dd>{new Date(viewing.paidAt).toLocaleDateString()}</dd>
              <dt>Status</dt><dd>{viewing.status === 'missed' ? 'Rejected' : viewing.status}</dd>
              <dt>Reference</dt><dd>{viewing.transactionReference}</dd>
              <dt>Provider verified</dt><dd>{viewing.providerVerified ? 'Yes' : 'No — manually recorded'}</dd>
              <dt>Notes</dt><dd>{viewing.notes || '—'}</dd>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
};

export default Contributions;
