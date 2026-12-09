// pages/Register.jsx
// Registration form with name, email, password, and confirm-password fields.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import '../App.css';
import api from '../services/api';
import { dashboardPathFor, saveAuthSession } from '../services/auth';

const Register = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '', role: 'collector' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState('');

  const validate = () => {
    const e = {};
    if (!form.name.trim())        e.name = 'Full name is required';
    if (!form.email.trim())       e.email = 'Email is required';
    else if (!/\S+@\S+\.\S+/.test(form.email.trim())) e.email = 'Enter a valid email';
    if (!form.password)           e.password = 'Password is required';
    else if (form.password.length < 8) e.password = 'Password must be at least 8 characters';
    else if (new TextEncoder().encode(form.password).length > 72) e.password = 'Password must be no more than 72 bytes';
    if (form.password !== form.confirmPassword) e.confirmPassword = 'Passwords do not match';
    return e;
  };

  const handleChange = (e) => {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
    setErrors(prev => ({ ...prev, [e.target.name]: '' }));
    setServerError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors);
      return;
    }

    setLoading(true);
    try {
      const account = { name: form.name.trim(), email: form.email.trim(), password: form.password, role: form.role };
      const data = await api.post('/auth/register', account);
      const user = saveAuthSession(data);
      navigate(dashboardPathFor(user), { replace: true });
    } catch (err) {
      if (err.validationErrors) setErrors(err.validationErrors);
      setServerError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const fields = [
    { id: 'reg-name',     name: 'name',            label: 'Full name',       type: 'text',     placeholder: 'Kofi Mensah',         autoComplete: 'name' },
    { id: 'reg-email',    name: 'email',           label: 'Email address',   type: 'email',    placeholder: 'you@example.com',     autoComplete: 'email' },
    { id: 'reg-password', name: 'password',        label: 'Password',        type: 'password', placeholder: '••••••••',            autoComplete: 'new-password' },
    { id: 'reg-confirm',  name: 'confirmPassword', label: 'Confirm password',type: 'password', placeholder: '••••••••',            autoComplete: 'new-password' },
  ];

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <div className="auth-logo-icon">🏦</div>
          <span className="auth-logo-text">SusuPro</span>
        </div>

        <h1 className="auth-title">Create an account</h1>
        <p className="auth-subtitle">Create a collector or customer account</p>

        {serverError && (
          <div className="badge badge-danger" style={{ marginBottom: '20px', display: 'flex', borderRadius: '8px', padding: '12px 16px' }}>
            ⚠️ {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-role">Account type</label>
            <select
              id="reg-role"
              className="form-input"
              name="role"
              value={form.role}
              onChange={handleChange}
            >
              <option value="collector">Susu collector</option>
              <option value="customer">Customer</option>
            </select>
          </div>
          {fields.map(({ id, name, label, type, placeholder, autoComplete }) => (
            <div key={name} className="form-group">
              <label className="form-label" htmlFor={id}>{label}</label>
              <input
                id={id}
                className={`form-input${errors[name] ? ' error' : ''}`}
                type={type}
                name={name}
                placeholder={placeholder}
                value={form[name]}
                onChange={handleChange}
                autoComplete={autoComplete}
              />
              {errors[name] && <span className="form-error">{errors[name]}</span>}
            </div>
          ))}

          <button
            id="register-submit"
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center', marginTop: '8px' }}
            disabled={loading}
          >
            {loading ? '⏳ Creating account…' : 'Create Account →'}
          </button>
        </form>

        <p className="auth-footer-link">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
};

export default Register;
