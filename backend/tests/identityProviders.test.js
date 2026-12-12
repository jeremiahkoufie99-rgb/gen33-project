import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import {
  createSmileIdWebToken,
  fingerprintSensitiveValue,
  getIdentityProviderStatus,
  getIdentityRecordExpiry,
  isSmileIdCallbackIpAllowed,
  isSmileIdConfigured,
  isTwilioVerifyConfigured,
  maskPhoneNumber,
  retrieveSmileIdVerificationStatus,
  verifySmileIdWebhook,
} from '../utils/identityProviders.js';

const providerEnv = {
  IDENTITY_HASH_SECRET: 'test-identity-hash-secret-with-more-than-32-bytes',
  IDENTITY_RETENTION_DAYS: '365',
  SMILE_ID_PARTNER_ID: '12345',
  SMILE_ID_API_KEY: 'test-smile-api-key',
  SMILE_ID_CALLBACK_IPS: '13.48.228.158,16.170.104.93,54.246.37.255,99.81.237.141',
  SMILE_ID_CALLBACK_URL: 'https://api.example.com/api/identity-verification/webhooks/smile-id',
  SMILE_ID_PRIVACY_POLICY_URL: 'https://example.com/privacy',
  SMILE_ID_LOGO_URL: 'https://example.com/logo.png',
  SMILE_ID_PARTNER_NAME: 'SusuPro',
  TWILIO_ACCOUNT_SID: 'test-account',
  TWILIO_AUTH_TOKEN: 'test-token',
  TWILIO_VERIFY_SERVICE_SID: 'test-service',
};

test('verification providers are unavailable until credentials and retention policy are configured', () => {
  assert.equal(isSmileIdConfigured({ ...providerEnv, SMILE_ID_API_KEY: '' }), false);
  assert.equal(isSmileIdConfigured({ ...providerEnv, SMILE_ID_CALLBACK_IPS: '' }), false);
  assert.equal(isSmileIdConfigured({ ...providerEnv, IDENTITY_RETENTION_DAYS: '' }), false);
  assert.equal(isTwilioVerifyConfigured({ ...providerEnv, TWILIO_AUTH_TOKEN: '' }), false);
  assert.equal(getIdentityProviderStatus({}).identity.available, false);
  assert.equal(getIdentityProviderStatus({}).phone.available, false);
});

test('Smile ID requires an HTTPS callback and privacy URLs', () => {
  assert.equal(isSmileIdConfigured({ ...providerEnv, SMILE_ID_CALLBACK_URL: 'http://localhost/callback' }), false);
  assert.equal(isSmileIdConfigured(providerEnv), true);
});

test('Smile ID callback allowlist accepts only configured source IPs', () => {
  assert.equal(isSmileIdCallbackIpAllowed('13.48.228.158', providerEnv), true);
  assert.equal(isSmileIdCallbackIpAllowed('::ffff:13.48.228.158', providerEnv), true);
  assert.equal(isSmileIdCallbackIpAllowed('203.0.113.1', providerEnv), false);
});

test('identity fingerprints are keyed hashes with formatting normalization', () => {
  const first = fingerprintSensitiveValue('GHA 123-456-789', providerEnv);
  const second = fingerprintSensitiveValue('gha123456789', providerEnv);
  assert.equal(first, second);
  assert.notEqual(first, 'GHA 123-456-789');
  assert.equal(first.length, 64);
});

test('Smile ID webhook requires a fresh, valid HMAC signature', () => {
  const timestamp = new Date('2026-12-10T12:00:00.000Z').toISOString();
  const signature = createHmac('sha256', providerEnv.SMILE_ID_API_KEY)
    .update(`${timestamp}${providerEnv.SMILE_ID_PARTNER_ID}sid_request`)
    .digest('base64');
  const headers = { 'response-timestamp': timestamp, 'response-signature': signature };
  const now = Date.parse(timestamp);
  assert.equal(verifySmileIdWebhook(headers, providerEnv, now), true);
  assert.equal(verifySmileIdWebhook({ ...headers, 'response-signature': 'invalid' }, providerEnv, now), false);
  assert.equal(verifySmileIdWebhook(headers, providerEnv, now + 6 * 60 * 1000), false);
});

test('identity references expire according to the explicitly configured retention period', () => {
  const start = new Date('2026-12-10T00:00:00.000Z');
  assert.equal(getIdentityRecordExpiry(start, providerEnv).toISOString(), '2027-12-10T00:00:00.000Z');
  assert.equal(getIdentityRecordExpiry(start, {}), null);
});

test('phone masking does not expose a complete phone number', () => {
  assert.equal(maskPhoneNumber('+233201234567'), '+23********67');
  assert.equal(maskPhoneNumber(''), '');
});

test('Smile ID token creation fails closed without provider configuration', async () => {
  await assert.rejects(createSmileIdWebToken({}), { code: 'IDENTITY_PROVIDER_UNAVAILABLE' });
});

test('verification status retrieval authenticates with the provider and checks the requested job id', async () => {
  const originalFetch = globalThis.fetch;
  const jobId = 'job_01m326p53pe1ztjdxh2d9jn9ck';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/v3/token')) return { ok: true, json: async () => ({ token: 'short-lived-token' }) };
    return { ok: true, json: async () => ({ job_id: jobId, user_id: 'provider-user', status: 'clear' }) };
  };
  try {
    const result = await retrieveSmileIdVerificationStatus(jobId, providerEnv);
    assert.equal(result.status, 'clear');
    assert.equal(calls.length, 2);
    assert.match(calls[1].url, new RegExp(`/v3/status/${jobId}$`));
    assert.equal(calls[1].options.headers['SmileID-Token'], 'short-lived-token');
  } finally {
    globalThis.fetch = originalFetch;
  }
});