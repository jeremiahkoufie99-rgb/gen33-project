import bcrypt from 'bcryptjs';
import Member from '../models/Member.js';
import User from '../models/User.js';
import {
  createAccessToken,
  normalizeEmail,
  toPublicUser,
  validateLogin,
  validateRegistration,
} from '../utils/auth.js';

const TOKEN_EXPIRY = process.env.JWT_EXPIRES_IN || '7d';
const PASSWORD_ROUNDS = 12;

const sendValidationError = (res, errors) =>
  res.status(400).json({ message: 'Please correct the highlighted fields.', errors });

const sendAuthResponse = (res, user, status = 200) => {
  const token = createAccessToken(user, process.env.JWT_SECRET, TOKEN_EXPIRY);
  return res.status(status).json({ token, user: toPublicUser(user) });
};

export const registerUser = async (req, res) => {
  const errors = validateRegistration(req.body);
  if (Object.keys(errors).length) return sendValidationError(res, errors);

  const email = normalizeEmail(req.body.email);

  try {
    const existingUser = await User.findOne({ email }).select('_id');
    if (existingUser) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const password = await bcrypt.hash(req.body.password, PASSWORD_ROUNDS);
    const role = req.body.role || 'collector';
    const user = await User.create({
      name: req.body.name.trim(),
      email,
      password,
      role,
    });

    try {
      if (role === 'customer') {
        await Member.updateMany(
          { email, customerUser: null },
          { $set: { customerUser: user._id } },
        );
      }
      return sendAuthResponse(res, user, 201);
    } catch (error) {
      await User.deleteOne({ _id: user._id });
      throw error;
    }
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }
    console.error('Account registration failed:', error.message);
    return res.status(500).json({ message: 'Unable to create the account right now.' });
  }
};

export const loginUser = async (req, res) => {
  const errors = validateLogin(req.body);
  if (Object.keys(errors).length) return sendValidationError(res, errors);

  try {
    const user = await User.findOne({ email: normalizeEmail(req.body.email) }).select('+password');
    const passwordMatches = user && await bcrypt.compare(req.body.password, user.password);

    if (!passwordMatches) {
      return res.status(401).json({ message: 'Email or password is incorrect.' });
    }

    return sendAuthResponse(res, user);
  } catch (error) {
    console.error('Login failed:', error.message);
    return res.status(500).json({ message: 'Unable to sign in right now.' });
  }
};

export const getMe = (req, res) =>
  res.status(200).json({ user: toPublicUser(req.user) });
