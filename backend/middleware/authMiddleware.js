import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const unauthorized = (res, message = 'Not authorized.') =>
  res.status(401).json({ message });

export const protect = async (req, res, next) => {
  const [scheme, token, extra] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token || extra) {
    return unauthorized(res, 'A valid Bearer token is required.');
  }

  if (typeof process.env.JWT_SECRET !== 'string' || Buffer.byteLength(process.env.JWT_SECRET, 'utf8') < 32) {
    return next(new Error('JWT_SECRET must be configured with at least 32 bytes.'));
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return unauthorized(res, 'Your session is invalid or has expired. Please sign in again.');
  }

  try {
    const user = await User.findById(decoded.sub).select('_id name email role');
    if (!user) return unauthorized(res, 'The account for this session no longer exists.');

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

export const authorizeRoles = (...allowedRoles) => (req, res, next) => {
  if (!req.user) return unauthorized(res);

  const role = req.user.role === 'member' ? 'customer' : req.user.role;
  if (!allowedRoles.includes(role)) {
    return res.status(403).json({ message: 'You do not have permission to access this resource.' });
  }

  return next();
};

export const adminOnly = authorizeRoles('admin');
