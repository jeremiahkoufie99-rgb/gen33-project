// components/Navbar.jsx
// Top navigation bar shown on all authenticated pages.
// Displays the current page title and the logged-in user's avatar/name.
import '../App.css';

const Navbar = ({ user }) => {
  const initials = user?.name
    ? user.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : 'SU';

  return (
    <header className="navbar">
      <div className="navbar-left">
        <span className="navbar-brand">Susu Management System</span>
      </div>
      <div className="navbar-right">
        <div className="navbar-user">
          <div className="navbar-avatar">{initials}</div>
          <span className="navbar-username">{user?.name || 'Admin'}</span>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
