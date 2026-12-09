import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { authorizeRoles } from '../middleware/authMiddleware.js';
import {
  createAccessToken,
  normalizeEmail,
  toPublicUser,
  validateLogin,
  validateRegistration,
} from '../utils/auth.js';

test('registration validation rejects invalid fields and short passwords', () => {
  const errors = validateRegistration({
    name: ' ',
    email: 'not-an-email',
    password: 'short',
  });

  assert.deepEqual(Object.keys(errors).sort(), ['email', 'name', 'password']);
});

test('registration validation limits bcrypt passwords by UTF-8 byte length', () => {
  const password = 'é'.repeat(37);
  assert.match(validateRegistration({
    name: 'Collector Name',
    email: 'collector@example.com',
    password,
  }).password, /72 bytes/);
});

test('login validation requires a valid email and a password', () => {
  assert.deepEqual(validateLogin({ email: 'bad', password: '' }), {
    email: 'Enter a valid email address.',
    password: 'Password is required.',
  });
});

test('login validation rejects passwords that exceed bcrypt input limits', () => {
  assert.match(validateLogin({
    email: 'collector@example.com',
    password: 'é'.repeat(37),
  }).password, /72 bytes/);
});

test('email normalization is case-insensitive', () => {
  assert.equal(normalizeEmail('  Collector@Example.COM '), 'collector@example.com');
});

test('access tokens contain the subject and normalized role and expire', () => {
  const now = Math.floor(Date.now() / 1000);
  const secret = 'a-test-secret-that-is-at-least-32-bytes';
  const token = createAccessToken({ _id: 'user-id', role: 'member' }, secret, '1h');
  const decoded = jwt.verify(token, secret);

  assert.equal(decoded.sub, 'user-id');
  assert.equal(decoded.role, 'customer');
  assert.equal(decoded.exp - decoded.iat, 3600);
  assert.ok(decoded.iat >= now - 1);
});

test('access token creation rejects missing signing secrets', () => {
  assert.throws(
    () => createAccessToken({ _id: 'user-id', role: 'collector' }, 'too-short'),
    /at least 32 bytes/,
  );
});

test('public user objects never expose password values', () => {
  const user = toPublicUser({
    _id: { toString: () => 'user-id' },
    name: 'Collector',
    email: 'collector@example.com',
    role: 'collector',
    password: 'hashed-password',
  });

  assert.deepEqual(user, {
    id: 'user-id',
    name: 'Collector',
    email: 'collector@example.com',
    role: 'collector',
  });
});

test('legacy member users are exposed as customers', () => {
  const user = toPublicUser({
    _id: { toString: () => 'user-id' },
    name: 'Customer',
    email: 'customer@example.com',
    role: 'member',
  });

  assert.equal(user.role, 'customer');
});

test('role authorization permits assigned roles and denies other roles', () => {
  let calledNext = false;
  const middleware = authorizeRoles('collector', 'admin');
  const response = {
    statusCode: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  middleware({ user: { role: 'collector' } }, response, () => { calledNext = true; });
  assert.equal(calledNext, true);

  calledNext = false;
  middleware({ user: { role: 'customer' } }, response, () => { calledNext = true; });
  assert.equal(calledNext, false);
  assert.equal(response.statusCode, 403);
});

test('user schema accepts MVP roles and preserves legacy member roles', () => {
  for (const role of ['admin', 'collector', 'customer', 'member']) {
    const user = new User({
      name: 'Test User',
      email: `test-${role}@example.com`,
      password: 'hashed-password',
      role,
    });
    assert.equal(user.validateSync(), undefined);
  }
});
