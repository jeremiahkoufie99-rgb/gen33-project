// components/ProtectedRoute.jsx
// Wraps any route that requires authentication.
// If no token is found in localStorage the user is redirected to /login.
// Once real auth is wired up, replace the token check with an auth context check.
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { dashboardPathFor } from '../services/auth';

const ProtectedRoute = () => {
  const token = localStorage.getItem('susu_token');
  const location = useLocation();

  if (!token || token === 'mock_jwt_token') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <Outlet />;
};

export const RoleProtectedRoute = ({ allowedRoles }) => {
  let user = {};
  try {
    user = JSON.parse(localStorage.getItem('susu_user') || '{}');
  } catch (error) {
    console.error('Unable to read the saved user profile:', error);
  }

  const role = user.role === 'member' ? 'customer' : user.role;
  if (!role) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(role)) {
    return <Navigate to={dashboardPathFor(user)} replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
