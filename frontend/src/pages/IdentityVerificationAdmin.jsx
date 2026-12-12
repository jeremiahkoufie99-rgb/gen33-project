import { useEffect, useMemo, useState } from 'react';
import '../App.css';
import api from '../services/api';

const STATUS_LABELS = {
  unverified: 'Unverified',
  pending_verification: 'Pending verification',
  verified: 'Verified',
  rejected: 'Rejected',
  requires_manual_review: 'Manual review',
};

const STATUS_CLASS = {
  unverified: 'badge-neutral',
  pending_verification: 'badge-warning',
  verified: 'badge-success',
  rejected: 'badge-danger',
  requires_manual_review: 'badge-info',
};

const EMPTY_COUNTS = Object.fromEntries(Object.keys(STATUS_LABELS).map((status) => [status, 0]));

const IdentityVerificationAdmin = () => {
  const [summary, setSummary] = useState(null);
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState(null);
  const [reviewStatus, setReviewStatus] = useState('requires_manual_review');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadSummary = async () => {
    setError('');
    try {
      const data = await api.get('/identity-verification/admin/summary');
      setSummary(data.summary);
    } catch (requestError) {
      setError(requestError.message || 'Unable to load identity verification applications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  const applications = useMemo(() => (summary?.applications || []).filter((application) => (
    filter === 'all' || application.status === filter || (filter === 'duplicates' && application.possibleDuplicate)
  )), [summary, filter]);

  const openReview = (application) => {
    setSelected(application);
    setReviewStatus(application.status === 'requires_manual_review' ? 'requires_manual_review' : 'rejected');
    setNote('');
    setMessage('');
    setError('');
  };

  const submitReview = async (event) => {
    event.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await api.patch(`/identity-verification/admin/users/${selected.userId}/review`, {
        status: reviewStatus,
        note: note.trim(),
      });
      setMessage(result.message);
      setSelected(null);
      await loadSummary();
    } catch (requestError) {
      setError(requestError.message || 'Unable to save this review.');
    } finally {
      setSaving(false);
    }
  };

  const counts = summary?.counts || EMPTY_COUNTS;
  const canApprove = selected
    && selected.status === 'requires_manual_review'
    && ['clear', 'attention'].includes(selected.providerResult)
    && !selected.possibleDuplicate;

  return (
    <div className="page-content identity-admin-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Identity Verification Management</h1>
          <p className="page-subtitle">Review provider results and suspicious duplicate applications.</p>
        </div>
        <button className="btn btn-outline" type="button" onClick={loadSummary} disabled={loading}>Refresh</button>
      </div>

      {error && <div className="page-alert" role="alert">{error}</div>}
      {message && <div className="page-alert page-alert--success" role="status">{message}</div>}

      {summary && (
        <>
          <div className="stats-grid stats-grid--four identity-count-grid" aria-label="Identity verification counts">
            <div className="stat-card amber"><div className="stat-card-body"><p className="stat-card-label">Pending applications</p><p className="stat-card-value">{counts.pending_verification || 0}</p></div></div>
            <div className="stat-card teal"><div className="stat-card-body"><p className="stat-card-label">Verified members</p><p className="stat-card-value">{counts.verified || 0}</p></div></div>
            <div className="stat-card rose"><div className="stat-card-body"><p className="stat-card-label">Rejected applications</p><p className="stat-card-value">{counts.rejected || 0}</p></div></div>
            <div className="stat-card purple"><div className="stat-card-body"><p className="stat-card-label">Manual review / duplicates</p><p className="stat-card-value">{(counts.requires_manual_review || 0) + (summary.suspiciousDuplicates || 0)}</p></div></div>
          </div>

          <div className="identity-admin-toolbar">
            <label className="form-label" htmlFor="identity-status-filter">Applications</label>
            <select id="identity-status-filter" className="form-input" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All statuses</option>
              <option value="pending_verification">Pending verification</option>
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
              <option value="requires_manual_review">Manual review</option>
              <option value="duplicates">Suspicious duplicates</option>
            </select>
            <span className="page-subtitle">{applications.length} shown · phone numbers are masked · identity documents and numbers are not stored here</span>
          </div>

          <div className="data-table-wrap">
            <table className="data-table identity-admin-table">
              <thead><tr><th>Member</th><th>Status</th><th>Phone</th><th>Provider result</th><th>Submitted</th><th>Review</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={6}><div className="empty-state" role="status">Loading applications...</div></td></tr>
                  : applications.length === 0 ? <tr><td colSpan={6}><div className="empty-state">No identity verification applications in this view.</div></td></tr>
                    : applications.map((application) => (
                      <tr key={application.id}>
                        <td><span className="table-primary">{application.name}</span><span className="table-secondary">{application.email}</span></td>
                        <td>
                          <span className={`badge ${STATUS_CLASS[application.status] || 'badge-warning'}`}>{STATUS_LABELS[application.status] || application.status}</span>
                          {application.possibleDuplicate && <span className="identity-duplicate-flag">Possible duplicate</span>}
                        </td>
                        <td>{application.phoneNumber || 'Not verified'}</td>
                        <td>{application.providerResult ? `${application.providerResult}${application.providerReason ? ` · ${application.providerReason.replaceAll('_', ' ')}` : ''}` : 'No result yet'}</td>
                        <td>{application.submittedAt ? new Date(application.submittedAt).toLocaleDateString() : '—'}</td>
                        <td><button className="btn btn-outline btn-sm" type="button" onClick={() => openReview(application)}>Review</button></td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {selected && (
        <div className="modal-overlay" onClick={() => !saving && setSelected(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="identity-review-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title" id="identity-review-title">Review identity result</h2>
              <button className="icon-btn" type="button" aria-label="Close review" disabled={saving} onClick={() => setSelected(null)}>×</button>
            </div>
            <div className="identity-review-summary">
              <p><strong>{selected.name}</strong> · {selected.email}</p>
              <p>Current status: {STATUS_LABELS[selected.status] || selected.status}</p>
              <p>Provider result: {selected.providerResult || 'Not available'}{selected.providerReason ? ` (${selected.providerReason})` : ''}</p>
              {selected.possibleDuplicate && <p className="identity-review-warning">A duplicate identity match requires investigation; it cannot be approved here.</p>}
            </div>
            <form onSubmit={submitReview}>
              <div className="form-group">
                <label className="form-label" htmlFor="identity-review-status">Decision</label>
                <select id="identity-review-status" className="form-input" value={reviewStatus} onChange={(event) => setReviewStatus(event.target.value)}>
                  {canApprove && <option value="verified">Approve verification</option>}
                  <option value="requires_manual_review">Keep in manual review</option>
                  <option value="rejected">Reject application</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="identity-review-note">Review note</label>
                <textarea id="identity-review-note" className="form-input" rows="4" minLength="8" maxLength="500" required value={note} onChange={(event) => setNote(event.target.value)} placeholder="Record the decision basis and follow-up." />
              </div>
              <div className="actions-cell">
                <button className="btn btn-outline" type="button" disabled={saving} onClick={() => setSelected(null)}>Cancel</button>
                <button className="btn btn-primary" type="submit" disabled={saving || note.trim().length < 8}>{saving ? 'Saving...' : 'Save review'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default IdentityVerificationAdmin;