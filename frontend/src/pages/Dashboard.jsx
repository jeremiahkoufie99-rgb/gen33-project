import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import '../App.css';
import api from '../services/api';

const Dashboard = ({ role }) => {
  const [customerData, setCustomerData] = useState({ totalContributed: 0, contributions: [] });
  const [loading, setLoading] = useState(role === 'Customer');
  const [error, setError] = useState('');

  useEffect(() => {
    if (role !== 'Customer') return undefined;
    let active = true;
    Promise.all([api.get('/contributions/balance'), api.get('/contributions')])
      .then(([balance, history]) => {
        if (active) {
          setCustomerData({
            totalContributed: balance.totalContributed || 0,
            contributions: history.contributions || [],
          });
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load your Susu records.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [role]);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">{role ? `${role} Dashboard` : 'Dashboard'}</h1>
          <p className="page-subtitle">{role === 'Customer' ? 'Your personal Susu account.' : 'Your Susu group overview.'}</p>
        </div>
      </div>
      {role === 'Customer' ? (
        <>
          {error && <div className="badge badge-danger" role="alert">{error}</div>}
          {loading ? <div className="empty-state" role="status">Loading your saved account records…</div> : (
            <>
              <section className="stat-card teal" aria-label="Total confirmed contributions">
                <div className="stat-card-body"><p className="stat-card-label">Total contributions received</p><p className="stat-card-value">GH₵ {Number(customerData.totalContributed).toLocaleString()}</p><p className="page-subtitle">From saved, manually recorded contribution receipts</p></div>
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
                    {customerData.contributions.length === 0 ? <tr><td colSpan={5}><div className="empty-state"><p>No saved contributions yet.</p></div></td></tr>
                      : customerData.contributions.map((item) => (
                        <tr key={item.id}><td>{new Date(item.paidAt).toLocaleDateString()}</td><td>GH₵ {Number(item.amount).toLocaleString()}</td><td>#{item.cycle}</td><td>{item.transactionReference}</td><td><Link to={`/contribution-receipts/${item.id}`}>View receipt</Link></td></tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <div className="preview-notice" role="note">Contributions are manually entered by a collector and are not independently verified by a payment provider.</div>
            </>
          )}
        </>
      ) : (
        <div className="preview-notice" role="status">Live dashboard summary cards are not connected yet. No sample financial figures or transactions are shown.</div>
      )}
    </div>
  );
};

export default Dashboard;
