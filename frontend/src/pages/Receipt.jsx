import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import '../App.css';
import api from '../services/api';
import { formatCurrency, formatDateTime } from '../utils/formatters';

const Receipt = ({ type = 'contribution' }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [receipt, setReceipt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.get(`${type === 'payout' ? '/payouts' : '/contributions'}/${id}/receipt`)
      .then((result) => {
        if (active) setReceipt(result.receipt);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load this receipt.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id, type]);

  if (loading) {
    return <main className="page-content"><div className="empty-state" role="status">Loading receipt…</div></main>;
  }
  if (error || !receipt) {
    return (
      <main className="page-content">
        <div className="page-header"><h1 className="page-title">Receipt unavailable</h1><button className="btn btn-outline" onClick={() => navigate(-1)}>Back</button></div>
        <div className="badge badge-danger" role="alert">{error || 'Receipt not found.'}</div>
      </main>
    );
  }

  const rows = [
    ['Customer', receipt.customer],
    ['Email', receipt.customerEmail],
    ['Susu group', receipt.group],
    ['Amount', formatCurrency(receipt.amount)],
    ['Cycle', `#${receipt.cycle}`],
    [receipt.type === 'payout' ? 'Date paid' : 'Date received', formatDateTime(receipt.date)],
    ['Payment method', 'Manual — recorded by collector'],
    ['Provider verified', receipt.providerVerified ? 'Yes' : 'No'],
    ['Recorded by', receipt.recordedBy],
    ...(receipt.notes ? [['Notes', receipt.notes]] : []),
  ];

  return (
    <main className="page-content">
      <div className="page-header">
        <div><h1 className="page-title">{receipt.type === 'payout' ? 'Payout receipt' : 'Contribution receipt'}</h1><p className="page-subtitle">Receipt {receipt.receiptNumber}</p></div>
        <div className="actions-cell receipt-actions">
          <button className="btn btn-outline" onClick={() => navigate(-1)}>Back</button>
          <button className="btn btn-primary" onClick={() => window.print()}>Print / Save PDF</button>
        </div>
      </div>
      <article className="receipt-document">
        <div className="receipt-summary">
          <div>
            <p className="receipt-label">Transaction reference</p>
            <p className="table-reference">{receipt.receiptNumber}</p>
          </div>
          <p className="receipt-amount">{formatCurrency(receipt.amount)}</p>
          <span className={`badge ${receipt.status === 'paid' || receipt.status === 'confirmed' ? 'badge-success' : 'badge-warning'}`}>{receipt.status}</span>
        </div>
        <div className="data-table-wrap">
          <table className="data-table receipt-table">
            <tbody>{rows.map(([label, value]) => <tr key={label}><th>{label}</th><td>{value}</td></tr>)}</tbody>
          </table>
        </div>
      </article>
      <div className="preview-notice" role="note">
        This receipt documents a manually recorded {receipt.type}. It is not independently verified by a payment provider.
      </div>
    </main>
  );
};

export default Receipt;
