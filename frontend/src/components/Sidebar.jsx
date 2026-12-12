// components/Sidebar.jsx
// Fixed left navigation panel with links to all main pages.
// Uses NavLink from react-router-dom so the active route is highlighted automatically.
import { NavLink, useNavigate } from 'react-router-dom';
import '../App.css';

const Sidebar = ({ user = {}, onLogout }) => {
  const navigate = useNavigate();
  const isCustomer = user.role === 'customer' || user.role === 'member';
  const isAdmin = user.role === 'admin';
  const navItems = isCustomer
    ? [
        { to: '/customer/dashboard', icon: '📊', label: 'My Overview' },
        { to: '/identity-verification', icon: '🛡️', label: 'Identity Verification' },
        { to: '/payment-schedules', icon: '🗓️', label: 'Payment Schedule' },
        { to: '/payouts', icon: '↗', label: 'Payouts' },
      ]
    : isAdmin
      ? [
          { to: '/admin/dashboard', icon: '📊', label: 'Admin Dashboard' },
          { to: '/admin/identity-verification', icon: '🛡️', label: 'Identity Verification' },
          { to: '/members', icon: '👥', label: 'Customers' },
          { to: '/contributions', icon: '💰', label: 'Contributions' },
          { to: '/payment-schedules', icon: '🗓️', label: 'Payment Schedules' },
          { to: '/payouts', icon: '↗', label: 'Payouts' },
        ]
      : [
          { to: '/collector/dashboard', icon: '📊', label: 'Dashboard' },
          { to: '/members', icon: '👥', label: 'Customers' },
          { to: '/contributions', icon: '💰', label: 'Contributions' },
          { to: '/payment-schedules', icon: '🗓️', label: 'Payment Schedules' },
          { to: '/payouts', icon: '↗', label: 'Payouts' },
        ];

  const handleLogout = () => {
    localStorage.removeItem('susu_token');
    localStorage.removeItem('susu_user');
    if (onLogout) onLogout();
    navigate('/login');
  };

  return (
    <aside className="sidebar">
      {/* Brand */}
      <div className="sidebar-header">
        <div className="sidebar-logo-icon">🏦</div>
        <div>
          <div className="sidebar-logo-text">SusuPro</div>
          <div className="sidebar-logo-sub">Management System</div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="sidebar-nav">
        <div className="sidebar-section-label">Main Menu</div>
        {navItems.map(({ to, icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `sidebar-link${isActive ? ' active' : ''}`
            }
          >
            <span className="sidebar-link-icon">{icon}</span>
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="sidebar-footer">
        <button className="sidebar-logout" onClick={handleLogout}>
          <span className="sidebar-link-icon">🚪</span>
          Logout
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
