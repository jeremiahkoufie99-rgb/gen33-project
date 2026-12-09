import jwt from 'jsonwebtoken';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

export const validateRegistration = ({ name, email, password, role = 'collector' } = {}) => {
  const errors = {};

  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    errors.name = 'Name must be between 2 and 80 characters.';
  }

  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address.';
  }

  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  } else if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    errors.password = `Password must be no more than ${MAX_PASSWORD_BYTES} bytes.`;
  }

  if (!['collector', 'customer'].includes(role)) {
    errors.role = 'Account type must be collector or customer.';
  }

  return errors;
};

export const validateLogin = ({ email, password } = {}) => {
  const errors = {};

  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address.';
  }

  if (typeof password !== 'string' || password.length === 0) {
    errors.password = 'Password is required.';
  } else if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    errors.password = `Password must be no more than ${MAX_PASSWORD_BYTES} bytes.`;
  }

  return errors;
};

export const normalizeEmail = (email) => email.trim().toLowerCase();

export const toPublicUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role === 'member' ? 'customer' : user.role,
});

export const createAccessToken = (user, secret, expiresIn = '7d') => {
  if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 bytes.');
  }

  return jwt.sign(
    { role: user.role === 'member' ? 'customer' : user.role },
    secret,
    { subject: user._id.toString(), expiresIn },
  );
};
