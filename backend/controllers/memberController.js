import mongoose from 'mongoose';
import Member from '../models/Member.js';
import User from '../models/User.js';
import { normalizeEmail } from '../utils/auth.js';

const isCustomer = (user) => ['customer', 'member'].includes(user.role);
const memberScope = (user) => (user.role === 'admin'
  ? {}
  : isCustomer(user)
    ? { customerUser: user._id }
    : { user: user._id });

const validateMember = (body = {}, { requireAll = true } = {}) => {
  const errors = {};
  const required = (key) => requireAll || Object.hasOwn(body, key);

  if (required('name') && (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 80)) {
    errors.name = 'Name must be between 2 and 80 characters.';
  }
  if (required('email') && (
    typeof body.email !== 'string'
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
    || body.email.trim().length > 254
  )) {
    errors.email = 'Enter a valid email address.';
  }
  if (required('susuGroup') && (
    typeof body.susuGroup !== 'string'
    || body.susuGroup.trim().length < 1
    || body.susuGroup.trim().length > 80
  )) {
    errors.susuGroup = 'Susu group name must be between 1 and 80 characters.';
  }
  if (required('position') && (!Number.isInteger(body.position) || body.position < 1)) {
    errors.position = 'Payout position must be a positive whole number.';
  }
  if (Object.hasOwn(body, 'phone') && (
    typeof body.phone !== 'string' || body.phone.trim().length > 30
  )) {
    errors.phone = 'Phone number must be 30 characters or fewer.';
  }
  if (Object.hasOwn(body, 'isActive') && typeof body.isActive !== 'boolean') {
    errors.isActive = 'Active status must be true or false.';
  }

  return errors;
};

const publicMember = (member) => ({
  id: member._id.toString(),
  name: member.name,
  email: member.email,
  phone: member.phone || '',
  group: member.susuGroup,
  susuGroup: member.susuGroup,
  position: member.position,
  isActive: member.isActive,
  createdAt: member.createdAt,
});

export const getMembers = async (req, res) => {
  try {
    const query = { ...memberScope(req.user) };
    if (req.query.search) {
      const search = String(req.query.search).trim().slice(0, 80);
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } },
        { susuGroup: { $regex: escaped, $options: 'i' } },
      ];
    }

    const members = await Member.find(query).sort({ name: 1, _id: 1 }).lean();
    return res.status(200).json({ members: members.map(publicMember) });
  } catch (error) {
    console.error('Customer list query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load customers right now.' });
  }
};

export const getMemberById = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Customer ID is invalid.' });
  }

  try {
    const member = await Member.findOne({
      _id: req.params.id,
      ...memberScope(req.user),
    }).lean();
    if (!member) return res.status(404).json({ message: 'Customer not found.' });
    return res.status(200).json({ member: publicMember(member) });
  } catch (error) {
    console.error('Customer query failed:', error.message);
    return res.status(500).json({ message: 'Unable to load this customer right now.' });
  }
};

export const createMember = async (req, res) => {
  const errors = validateMember(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });
  }

  const email = normalizeEmail(req.body.email);

  try {
    const existingAccount = await User.findOne({ email }).select('_id role');
    if (existingAccount && !['customer', 'member'].includes(existingAccount.role)) {
      return res.status(409).json({ message: 'This email belongs to an account that cannot be linked as a customer.' });
    }

    const member = await Member.create({
      user: req.user._id,
      customerUser: existingAccount?._id || null,
      name: req.body.name.trim(),
      email,
      phone: req.body.phone?.trim() || '',
      susuGroup: req.body.susuGroup.trim(),
      position: req.body.position,
    });

    return res.status(201).json({
      member: publicMember(member),
      message: existingAccount
        ? 'Customer saved and linked to their existing account.'
        : 'Customer saved. They can register with this email to access their own records.',
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'A customer with this email already exists in your group.' });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ message: 'Customer details are invalid.' });
    }
    console.error('Customer creation failed:', error.message);
    return res.status(500).json({ message: 'Unable to save this customer right now.' });
  }
};

export const updateMember = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Customer ID is invalid.' });
  }
  const errors = validateMember(req.body, { requireAll: false });
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });
  }

  const updates = {};
  for (const field of ['name', 'susuGroup', 'position', 'phone', 'isActive']) {
    if (Object.hasOwn(req.body, field)) {
      updates[field] = typeof req.body[field] === 'string' ? req.body[field].trim() : req.body[field];
    }
  }
  if (Object.hasOwn(req.body, 'email')) {
    return res.status(400).json({ message: 'Customer email cannot be changed through this endpoint.' });
  }
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ message: 'Provide at least one editable customer field.' });
  }

  try {
    const member = await Member.findOneAndUpdate(
      { _id: req.params.id, ...memberScope(req.user) },
      { $set: updates },
      { new: true, runValidators: true },
    ).lean();
    if (!member) return res.status(404).json({ message: 'Customer not found.' });
    return res.status(200).json({ member: publicMember(member), message: 'Customer details updated.' });
  } catch (error) {
    console.error('Customer update failed:', error.message);
    return res.status(500).json({ message: 'Unable to update this customer right now.' });
  }
};

export const deleteMember = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Customer ID is invalid.' });
  }

  try {
    const member = await Member.findOneAndUpdate(
      { _id: req.params.id, ...memberScope(req.user) },
      { $set: { isActive: false } },
      { new: true },
    ).lean();
    if (!member) return res.status(404).json({ message: 'Customer not found.' });
    return res.status(200).json({ member: publicMember(member), message: 'Customer deactivated; financial history was retained.' });
  } catch (error) {
    console.error('Customer deactivation failed:', error.message);
    return res.status(500).json({ message: 'Unable to deactivate this customer right now.' });
  }
};

export { validateMember };
