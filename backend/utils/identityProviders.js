import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

const smileEnvironment = (env) => env.SMILE_ID_ENV === 'production' ? 'production' : 'sandbox';
const smileBaseUrl = (env) => smileEnvironment(env) === 'production'
  ? 'https://api.smileidentity.com'
  : 'https://testapi.smileidentity.com';
const retentionDays = (env) => Number(env.IDENTITY_RETENTION_DAYS);
const isRetentionConfigured = (env) => Number.isInteger(retentionDays(env))
  && retentionDays(env) >= 1
  && retentionDays(env) <= 36500;
const callbackIps = (env) => (env.SMILE_ID_CALLBACK_IPS || '')
  .split(',')
  .map((ip) => ip.trim())
  .filter((ip) => isIP(ip));
const normalizeIp = (ip) => typeof ip === 'string' && ip.startsWith('::ffff:') ? ip.slice(7) : ip;

const isHttpsUrl = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

export const isSmileIdConfigured = (env = process.env) => Boolean(
  env.SMILE_ID_PARTNER_ID
  && /^[1-9]\d*$/.test(env.SMILE_ID_PARTNER_ID)
  && (!env.SMILE_ID_ENV || ['sandbox', 'production'].includes(env.SMILE_ID_ENV))
  && env.SMILE_ID_API_KEY
  && env.IDENTITY_HASH_SECRET?.length >= 32
  && isRetentionConfigured(env)
  && callbackIps(env).length > 0
  && isHttpsUrl(env.SMILE_ID_CALLBACK_URL)
  && isHttpsUrl(env.SMILE_ID_PRIVACY_POLICY_URL)
  && isHttpsUrl(env.SMILE_ID_LOGO_URL)
  && env.SMILE_ID_PARTNER_NAME,
);

export const isTwilioVerifyConfigured = (env = process.env) => Boolean(
  env.TWILIO_ACCOUNT_SID
  && env.TWILIO_AUTH_TOKEN
  && env.TWILIO_VERIFY_SERVICE_SID
  && isRetentionConfigured(env),
);

export const getIdentityRecordExpiry = (now = new Date(), env = process.env) => {
  if (!isRetentionConfigured(env)) return null;
  return new Date(now.getTime() + retentionDays(env) * 24 * 60 * 60 * 1000);
};

export const isSmileIdCallbackIpAllowed = (ip, env = process.env) => {
  const normalizedIp = normalizeIp(ip);
  return callbackIps(env).includes(normalizedIp);
};

export const getIdentityProviderStatus = (env = process.env) => ({
  identity: {
    provider: 'Smile ID',
    available: isSmileIdConfigured(env),
    environment: smileEnvironment(env),
  },
  phone: {
    provider: 'Twilio Verify',
    available: isTwilioVerifyConfigured(env),
  },
  retentionConfigured: isRetentionConfigured(env),
  retentionDays: isRetentionConfigured(env) ? retentionDays(env) : null,
});

export const createSmileIdWebToken = async (env = process.env) => {
  if (!isSmileIdConfigured(env)) {
    const error = new Error('Identity verification is unavailable until Smile ID and the identity hash key are configured.');
    error.code = 'IDENTITY_PROVIDER_UNAVAILABLE';
    throw error;
  }

  const form = new FormData();
  form.set('product', 'document_verification');
  const response = await fetch(`${smileBaseUrl(env)}/v3/token`, {
    method: 'POST',
    headers: {
      'SmileID-Partner-ID': env.SMILE_ID_PARTNER_ID,
      'SmileID-API-Key': env.SMILE_ID_API_KEY,
    },
    body: form,
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || typeof result.token !== 'string') {
    const error = new Error('The identity provider could not start a verification session.');
    error.code = 'IDENTITY_PROVIDER_REQUEST_FAILED';
    throw error;
  }
  return result.token;
};

export const retrieveSmileIdVerificationStatus = async (jobId, env = process.env) => {
  if (!/^job_[0-9a-hjkmnp-tv-z]{26}$/.test(jobId || '')) {
    const error = new Error('The identity provider job reference is invalid.');
    error.code = 'IDENTITY_PROVIDER_JOB_INVALID';
    throw error;
  }

  const token = await createSmileIdWebToken(env);
  const response = await fetch(`${smileBaseUrl(env)}/v3/status/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    headers: {
      'SmileID-Partner-ID': env.SMILE_ID_PARTNER_ID,
      'SmileID-Token': token,
    },
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.job_id !== jobId || !['clear', 'attention', 'block', 'error'].includes(result.status)) {
    const error = new Error('The identity provider result is not ready for confirmation.');
    error.code = 'IDENTITY_PROVIDER_STATUS_UNAVAILABLE';
    throw error;
  }
  return result;
};

export const sendPhoneOtp = async (phoneNumber, env = process.env) => {
  if (!isTwilioVerifyConfigured(env)) {
    const error = new Error('Phone verification is unavailable until Twilio Verify is configured.');
    error.code = 'PHONE_PROVIDER_UNAVAILABLE';
    throw error;
  }

  const endpoint = `https://verify.twilio.com/v2/Services/${encodeURIComponent(env.TWILIO_VERIFY_SERVICE_SID)}/Verifications`;
  const body = new URLSearchParams({ To: phoneNumber, Channel: 'sms' });
  const authorization = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authorization}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.status !== 'pending') {
    const error = new Error('The phone verification provider could not send a code.');
    error.code = 'PHONE_PROVIDER_REQUEST_FAILED';
    throw error;
  }
};

export const checkPhoneOtp = async (phoneNumber, code, env = process.env) => {
  if (!isTwilioVerifyConfigured(env)) {
    const error = new Error('Phone verification is unavailable until Twilio Verify is configured.');
    error.code = 'PHONE_PROVIDER_UNAVAILABLE';
    throw error;
  }

  const endpoint = `https://verify.twilio.com/v2/Services/${encodeURIComponent(env.TWILIO_VERIFY_SERVICE_SID)}/VerificationCheck`;
  const body = new URLSearchParams({ To: phoneNumber, Code: code });
  const authorization = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authorization}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error('The phone verification provider could not check this code.');
    error.code = 'PHONE_PROVIDER_REQUEST_FAILED';
    throw error;
  }
  return result.status === 'approved';
};

export const verifySmileIdWebhook = (headers, env = process.env, now = Date.now()) => {
  if (!isSmileIdConfigured(env)) return false;
  const signature = headers['response-signature'];
  const timestamp = headers['response-timestamp'];
  const timestampMs = Date.parse(timestamp);
  if (typeof signature !== 'string' || !Number.isFinite(timestampMs) || Math.abs(now - timestampMs) > 5 * 60 * 1000) {
    return false;
  }

  const expected = createHmac('sha256', env.SMILE_ID_API_KEY)
    .update(`${timestamp}${env.SMILE_ID_PARTNER_ID}sid_request`)
    .digest();
  let provided;
  try {
    provided = Buffer.from(signature, 'base64');
  } catch {
    return false;
  }
  return provided.length === expected.length && timingSafeEqual(provided, expected);
};

export const fingerprintSensitiveValue = (value, env = process.env) => {
  if (typeof env.IDENTITY_HASH_SECRET !== 'string' || env.IDENTITY_HASH_SECRET.length < 32) {
    const error = new Error('A 32-character identity hash key is required.');
    error.code = 'IDENTITY_HASH_KEY_UNAVAILABLE';
    throw error;
  }
  return createHmac('sha256', env.IDENTITY_HASH_SECRET)
    .update(String(value).trim().toUpperCase().replace(/[^A-Z0-9]/g, ''))
    .digest('hex');
};

export const maskPhoneNumber = (phoneNumber = '') => {
  if (phoneNumber.length < 5) return '';
  return `${phoneNumber.slice(0, 3)}${'*'.repeat(Math.max(3, phoneNumber.length - 5))}${phoneNumber.slice(-2)}`;
};