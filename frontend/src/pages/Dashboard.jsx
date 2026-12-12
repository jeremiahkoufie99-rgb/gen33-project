import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import '../App.css';
import StatCard from '../components/StatCard';
import api from '../services/api';
import { formatCurrency, formatDate } from '../utils/formatters';

const EMPTY_DASHBOARD = {
  totalCustomers: 0,
  totalContributionRecords: 0,
  totalConfirmedContributions: 0,
  outstandingBalance: 0,
  upcomingSchedules: [],
  recentPayouts: [],
};
const STATUS_CLASS = {
  received: 'badge-success',
  paid: 'badge-success',
  pending: 'badge-warning',
  overdue: 'badge-danger',
};
const Dashboard = ({ role }) => {
  const isCustomer = role === 'Customer';
  const isAdmin = role === 'Admin';
  const [customerData, setCustomerData] = useState({ totalContributed: 0, contributions: [] });
  const [dashboard, setDashboard] = useState(EMPTY_DASHBOARD);
  const [identitySummary, setIdentitySummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    if (isCustomer) {
      const [balance, history] = await Promise.all([
        api.get('/contributions/balance'),
        api.getContributions(),
      ]);
      return {
        customerData: {
          totalContributed: balance.totalContributed || 0,
          contributions: history.contributions || [],
        },
      };
    }

    if (isAdmin) {
      const [result, identityResult] = await Promise.all([
        api.get('/dashboard/summary'),
        api.get('/identity-verification/admin/summary'),
      ]);
      return { dashboard: result.dashboard, identitySummary: identityResult.summary };
    }

    const result = await api.get('/dashboard/summary');
    return { dashboard: result.dashboard };
  }, [isAdmin, isCustomer]);

  const refresh = async () => {
    setLoading(true);
    try {
      const data = await loadData();
      if (data.customerData) setCustomerData(data.customerData);
      if (data.dashboard) setDashboard(data.dashboard);
      if (data.identitySummary) setIdentitySummary(data.identitySummary);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadData()
      .then((data) => {
        if (!active) return;
        if (data.customerData) setCustomerData(data.customerData);
        if (data.dashboard) setDashboard(data.dashboard);
        if (data.identitySummary) setIdentitySummary(data.identitySummary);
        setError('');
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load dashboard data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadData]);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">{role ? `${role} Dashboard` : 'Dashboard'}</h1>
          <p className="page-subtitle">{isCustomer ? 'Your personal Susu account.' : 'Your Susu group overview.'}</p>
        </div>
      </div>
      {error && <div className="badge badge-danger" role="alert">{error}<button className="icon-btn" type="button" onClick={refresh}>Retry</button></div>}
      {loading ? <div className="empty-state" role="status">Loading saved dashboard data…</div> : error ? (
        <div className="empty-state">
          <p>Dashboard figures are unavailable until the database request succeeds.</p>
          <button className="btn btn-outline" type="button" onClick={refresh}>Retry</button>
        </div>
      ) : isCustomer ? (
        <>
          <section className="stat-card teal" aria-label="Total confirmed contributions">
            <div className="stat-card-body"><p className="stat-card-label">Total contributions received</p><p className="stat-card-value">{formatCurrency(customerData.totalContributed)}</p><p className="page-subtitle">From saved, manually recorded contribution receipts</p></div>
            <div className="stat-card-icon" aria-hidden="true">₵</div>
          </section>
          <div className="page-header" style={{ marginTop: 32 }}>
            <div><h2 className="page-title" style={{ fontSize: '1.25rem' }}>My contribution history</h2><p className="page-subtitle">Only records linked to your customer account are shown.</p></div>
            <div className="actions-cell"><Link className="btn btn-outline" to="/payment-schedules">My schedule</Link><Link className="btn btn-outline" to="/payouts">My payouts</Link></div>
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead><tr><th>Date received</th><th>Amount</th><th>Cycle</th><th>Reference</th><th>Receipt</th></tr></thead>
              <tbody>
                {customerData.contributions.length === 0 ? <tr><td colSpan={5}><div className="empty-state"><p>No contributions yet.</p></div></td></tr>
                  : customerData.contributions.map((item) => (
                    <tr key={item.id}><td>{formatDate(item.paidAt)}</td><td className="financial-amount">{formatCurrency(item.amount)}</td><td>#{item.cycle}</td><td className="table-reference">{item.transactionReference}</td><td><Link to={`/contribution-receipts/${item.id}`}>View receipt</Link></td></tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="preview-notice" role="note">Contributions are manually entered by a collector and are not independently verified by a payment provider.</div>
        </>
      ) : (
        <>
          <div className="stats-grid stats-grid--four" aria-label="Collector group financial summary">
            <StatCard label="Total customers" value={dashboard.totalCustomers.toLocaleString()} icon="♙" color="purple" />
            <StatCard label="Confirmed contributions" value={formatCurrency(dashboard.totalConfirmedContributions)} icon="₵" color="teal" />
            <StatCard label="Contribution records" value={dashboard.totalContributionRecords.toLocaleString()} icon="▤" color="amber" />
            <StatCard label="Outstanding balances" value={formatCurrency(dashboard.outstandingBalance)} icon="◷" color="rose" />
          </div>
          <p className="page-subtitle">Figures are calculated from saved records for your group. Outstanding balance is based on saved payment schedules less confirmed contributions.</p>

          {isAdmin && identitySummary && (
            <section className="dashboard-section">
              <div className="page-header">
                <div><h2 className="page-title" style={{ fontSize: '1.25rem' }}>Identity Verification Management</h2><p className="page-subtitle">Review applications, provider results, and possible duplicate identities.</p></div>
                <Link className="btn btn-outline" to="/admin/identity-verification">Open review queue</Link>
              </div>
              <div className="stats-grid stats-grid--four">
                <StatCard label="Pending applications" value={(identitySummary.counts.pending_verification || 0).toLocaleString()} icon="◷" color="amber" />
                <StatCard label="Verified members" value={(identitySummary.counts.verified || 0).toLocaleString()} icon="✓" color="teal" />
                <StatCard label="Manual review" value={(identitySummary.counts.requires_manual_review || 0).toLocaleString()} icon="!" color="rose" />
                <StatCard label="Possible duplicates" value={(identitySummary.suspiciousDuplicates || 0).toLocaleString()} icon="⌕" color="purple" />
              </div>
              {!identitySummary.providers.identity.available && (
                <div className="identity-provider-unavailable" role="status">Identity verification is unavailable until the provider, callback, privacy policy, hash key, and retention policy are configured.</div>
              )}
            </section>
          )}

          <section className="dashboard-section">
            <div className="page-header">
              <div><h2 className="page-title" style={{ fontSize: '1.25rem' }}>Upcoming payment schedules</h2><p className="page-subtitle">The next scheduled payments with outstanding amounts.</p></div>
              <Link className="btn btn-outline" to="/payment-schedules">View schedules</Link>
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead><tr><th>Customer</th><th>Group</th><th>Cycle</th><th>Amount due</th><th>Outstanding</th><th>Due date</th><th>Status</th></tr></thead>
                <tbody>
                  {dashboard.upcomingSchedules.length === 0 ? <tr><td colSpan={7}><div className="empty-state"><p>No upcoming payment schedules.</p></div></td></tr>
                    : dashboard.upcomingSchedules.map((schedule) => (
                      <tr key={schedule.id}>
                        <td>{schedule.customer}</td><td>{schedule.group || '—'}</td><td>#{schedule.cycle}</td>
                        <td className="financial-amount">{formatCurrency(schedule.amountDue)}</td><td className="financial-amount">{formatCurrency(schedule.outstandingAmount)}</td>
                        <td>{formatDate(schedule.dueDate)}</td>
                        <td><span className={`badge ${STATUS_CLASS[schedule.status] || 'badge-warning'}`}>{schedule.status}</span></td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="dashboard-section">
            <div className="page-header">
              <div><h2 className="page-title" style={{ fontSize: '1.25rem' }}>Recent payouts</h2><p className="page-subtitle">Latest payout records saved for your group.</p></div>
              <Link className="btn btn-outline" to="/payouts">View payouts</Link>
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead><tr><th>Customer</th><th>Group</th><th>Cycle</th><th>Amount</th><th>Status</th><th>Date</th><th>Reference</th></tr></thead>
                <tbody>
                  {dashboard.recentPayouts.length === 0 ? <tr><td colSpan={7}><div className="empty-state"><p>No payouts yet.</p></div></td></tr>
                    : dashboard.recentPayouts.map((payout) => (
                      <tr key={payout.id}>
                        <td>{payout.customer}</td><td>{payout.group || '—'}</td><td>#{payout.cycle}</td>
                        <td className="financial-amount">{formatCurrency(payout.amount)}</td>
                        <td><span className={`badge ${STATUS_CLASS[payout.status] || 'badge-warning'}`}>{payout.status}</span></td>
                        <td>{formatDate(payout.date)}</td><td className="table-reference">{payout.payoutReference}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};

export default Dashboard;
