import { useEffect, useMemo, useState } from 'react';
import '../App.css';
import api from '../services/api';

const EMPTY_FORM = { name: '', email: '', phone: '', susuGroup: '', position: '' };
const initials = (name = '') => name.split(' ').map((part) => part[0]).join('').toUpperCase().slice(0, 2);

const Members = () => {
  const [members, setMembers] = useState([]);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editMember, setEditMember] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadMembers = async () => {
    try {
      const data = await api.get('/members');
      setMembers(data.members || []);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    api.get('/members')
      .then((data) => {
        if (active) {
          setMembers(data.members || []);
          setError('');
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load customers.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return members.filter((member) => (
      !term || [member.name, member.email, member.group || member.susuGroup]
        .some((value) => value?.toLowerCase().includes(term))
    ));
  }, [members, search]);

  const openAdd = () => {
    setEditMember(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setError('');
    setShowModal(true);
  };

  const openEdit = (member) => {
    setEditMember(member);
    setForm({
      name: member.name,
      email: member.email,
      phone: member.phone || '',
      susuGroup: member.susuGroup || member.group || '',
      position: String(member.position),
    });
    setFieldErrors({});
    setError('');
    setShowModal(true);
  };

  const handleDelete = async (member) => {
    if (!window.confirm(`Deactivate ${member.name}? Their financial history will be retained.`)) return;
    setError('');
    setSuccess('');
    try {
      const result = await api.delete(`/members/${member.id}`);
      setMembers((current) => current.map((item) => item.id === member.id ? result.member : item));
      setSuccess(result.message);
    } catch (requestError) {
      setError(requestError.message || 'Unable to deactivate this customer.');
    }
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    setFieldErrors({});
    try {
      const payload = {
        name: form.name.trim(),
        ...(editMember ? {} : { email: form.email.trim() }),
        phone: form.phone.trim(),
        susuGroup: form.susuGroup.trim(),
        position: Number(form.position),
      };
      const result = editMember
        ? await api.put(`/members/${editMember.id}`, payload)
        : await api.post('/members', payload);
      setMembers((current) => editMember
        ? current.map((member) => member.id === editMember.id ? result.member : member)
        : [...current, result.member].sort((a, b) => a.name.localeCompare(b.name)));
      setSuccess(result.message);
      setShowModal(false);
      setForm(EMPTY_FORM);
      setEditMember(null);
    } catch (requestError) {
      setError(requestError.message || 'Unable to save customer details.');
      setFieldErrors(requestError.validationErrors || {});
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Customers</h1>
          <p className="page-subtitle">{members.length} saved customers</p>
        </div>
        <button id="add-member-btn" className="btn btn-primary" type="button" onClick={openAdd}>
          Add customer
        </button>
      </div>
      {error && <div className="page-alert" role="alert"><span>{error}</span><button className="btn btn-outline btn-sm" type="button" onClick={() => { setLoading(true); loadMembers(); }}>Retry</button></div>}
      {success && <div className="page-alert page-alert--success" role="status"><span>{success}</span></div>}

      <div className="page-toolbar">
        <div className="search-bar">
        <span className="search-icon" aria-hidden="true">⌕</span>
        <input
          id="member-search"
          type="search"
          aria-label="Search customers"
          placeholder="Search by name, email or group"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        </div>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead><tr><th>Customer</th><th>Phone</th><th>Group</th><th>Position</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={6}><div className="empty-state" role="status">Loading customers…</div></td></tr>
              : error ? <tr><td colSpan={6}><div className="empty-state">Customer records are unavailable until the database request succeeds.</div></td></tr>
                : filtered.length === 0 ? <tr><td colSpan={6}><div className="empty-state"><span className="empty-icon" aria-hidden="true">◎</span><p>{search ? 'No customers match your search.' : 'No customers have been added yet.'}</p></div></td></tr>
                : filtered.map((member) => (
                  <tr key={member.id}>
                    <td><div className="member-cell"><div className="member-avatar">{initials(member.name)}</div><div><div className="member-name">{member.name}</div><div className="member-group">{member.email}</div></div></div></td>
                    <td>{member.phone || '—'}</td>
                    <td>{member.group || member.susuGroup}</td>
                    <td>#{member.position}</td>
                    <td><span className={`badge ${member.isActive ? 'badge-success' : 'badge-danger'}`}>{member.isActive ? 'Active' : 'Inactive'}</span></td>
                    <td><div className="actions-cell">
                      <button className="icon-btn" type="button" aria-label={`Edit ${member.name}`} disabled={!member.isActive} onClick={() => openEdit(member)}>Edit</button>
                      <button className="icon-btn danger" type="button" aria-label={`Deactivate ${member.name}`} disabled={!member.isActive} onClick={() => handleDelete(member)}>Deactivate</button>
                    </div></td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => !saving && setShowModal(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="customer-modal-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title" id="customer-modal-title">{editMember ? 'Edit customer' : 'Add customer'}</h2>
              <button className="icon-btn" type="button" aria-label="Close dialog" disabled={saving} onClick={() => setShowModal(false)}>×</button>
            </div>
            {error && <div className="badge badge-danger" role="alert">{error}</div>}
            <form onSubmit={handleSave}>
              {[
                { name: 'name', label: 'Full name', type: 'text', placeholder: 'Customer name' },
                ...(!editMember ? [{ name: 'email', label: 'Email address', type: 'email', placeholder: 'customer@example.com' }] : []),
                { name: 'phone', label: 'Phone', type: 'tel', placeholder: '+233…', optional: true },
                { name: 'susuGroup', label: 'Susu group', type: 'text', placeholder: 'Group name' },
                ...(!editMember ? [{ name: 'position', label: 'Payout position', type: 'number', placeholder: '1' }] : []),
              ].map(({ name, label, type, placeholder, optional }) => (
                <div key={name} className="form-group">
                  <label className="form-label" htmlFor={`customer-${name}`}>{label}</label>
                  <input
                    id={`customer-${name}`}
                    className={`form-input${fieldErrors[name] ? ' error' : ''}`}
                    type={type}
                    min={type === 'number' ? '1' : undefined}
                    step={type === 'number' ? '1' : undefined}
                    placeholder={placeholder}
                    value={form[name]}
                    required={!optional}
                    onChange={(event) => setForm((current) => ({ ...current, [name]: event.target.value }))}
                  />
                  {fieldErrors[name] && <span className="form-error">{fieldErrors[name]}</span>}
                </div>
              ))}
              <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-outline" disabled={saving} onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : editMember ? 'Save changes' : 'Add customer'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Members;
