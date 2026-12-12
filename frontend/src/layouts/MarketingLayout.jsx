import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';

const links = [
  { to: '/', label: 'Home', end: true },
  { to: '/about', label: 'About' },
  { to: '/features', label: 'Features' },
  { to: '/contact', label: 'Contact' },
];

const MarketingLayout = () => {
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="marketing-shell">
      <header className="site-header">
        <div className="site-header-inner mx-auto w-full max-w-7xl px-6">
          <Link className="site-brand" to="/" aria-label="SusuPro home" onClick={closeMenu}>
            <img className="site-brand-mark" src="/susupro.jpeg" alt="" aria-hidden="true" />
            <span>SusuPro</span>
          </Link>
          <button
            className="site-menu-toggle"
            type="button"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="public-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span>
          </button>
          <div className={`site-menu${menuOpen ? ' is-open' : ''}`} id="public-navigation">
            <nav className="site-nav" aria-label="Main navigation">
              {links.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={closeMenu}
                  className={({ isActive }) => `site-nav-link${isActive ? ' active' : ''}`}
                >
                  {label}
                </NavLink>
              ))}
            </nav>
            <div className="site-header-actions">
              <Link className="site-login-link" to="/login" onClick={closeMenu}>Log in</Link>
              <Link className="btn btn-primary site-cta" to="/register" onClick={closeMenu}>Get started</Link>
            </div>
          </div>
        </div>
      </header>

      <main className="marketing-main">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner mx-auto w-full max-w-7xl px-6">
          <span>© 2026 SusuPro · Built for saving together.</span>
          <nav className="footer-links" aria-label="Footer navigation">
            <Link to="/" onClick={closeMenu}>Home</Link>
            <Link to="/about" onClick={closeMenu}>About</Link>
            <Link to="/features" onClick={closeMenu}>Features</Link>
            <Link to="/contact" onClick={closeMenu}>Contact</Link>
            <Link to="/login" onClick={closeMenu}>Sign in</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
};

export default MarketingLayout;
