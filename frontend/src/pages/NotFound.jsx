// pages/NotFound.jsx
// 404 catch-all page — shown when no route matches.
import { Link } from 'react-router-dom';
import '../App.css';

const NotFound = () => (
  <div className="not-found">
    <div className="not-found-code">404</div>
    <h1 className="not-found-title">Page not found</h1>
    <p className="not-found-sub">
      The page you&apos;re looking for doesn&apos;t exist or has been moved.
    </p>
    <Link to="/" className="btn btn-primary">
      ← Back to Home
    </Link>
  </div>
);

export default NotFound;
