import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import {
  createIdentityVerificationSession,
  getMyIdentityStatus,
  receiveSmileIdWebhook,
  reviewIdentityApplication,
  startPhoneVerification,
  checkPhoneVerification,
} from '../controllers/identityVerificationController.js';
import IdentityVerification from '../models/IdentityVerification.js';

const providerEnvKeys = [
  'SMILE_ID_PARTNER_ID',
  'SMILE_ID_API_KEY',
  'SMILE_ID_CALLBACK_URL',
  'SMILE_ID_PRIVACY_POLICY_URL',
  'SMILE_ID_LOGO_URL',
  'SMILE_ID_PARTNER_NAME',
  'SMILE_ID_ENV',
  'IDENTITY_HASH_SECRET',
  'IDENTITY_RETENTION_DAYS',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_VERIFY_SERVICE_SID',
];
const configuredProviderEnv = {
  SMILE_ID_PARTNER_ID: '12345',
  SMILE_ID_API_KEY: 'test-smile-api-key',
  SMILE_ID_ENV: 'sandbox',
  SMILE_ID_CALLBACK_URL: 'https://api.example.com/api/identity-verification/webhooks/smile-id',
  SMILE_ID_CALLBACK_IPS: '13.48.228.158,16.170.104.93,54.246.37.255,99.81.237.141',
  SMILE_ID_PRIVACY_POLICY_URL: 'https://example.com/privacy',
  SMILE_ID_LOGO_URL: 'https://example.com/logo.png',
  SMILE_ID_PARTNER_NAME: 'SusuPro',
  IDENTITY_HASH_SECRET: 'test-identity-hash-secret-with-more-than-32-bytes',
  IDENTITY_RETENTION_DAYS: '365',
};

const withProvidersUnavailable = async (callback) => {
  const saved = new Map(providerEnvKeys.map((key) => [key, process.env[key]]));
  for (const key of providerEnvKeys) delete process.env[key];
  try {
    await callback();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const withProviderConfig = async (callback) => {
  const saved = new Map(providerEnvKeys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, configuredProviderEnv);
  try {
    await callback();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const makeSignedSmileHeaders = (jobId) => {
  const timestamp = new Date().toISOString();
  const signature = createHmac('sha256', configuredProviderEnv.SMILE_ID_API_KEY)
    .update(`${timestamp}${configuredProviderEnv.SMILE_ID_PARTNER_ID}sid_request`)
    .digest('base64');
  return {
    'response-timestamp': timestamp,
    'response-signature': signature,
    'smileid-job-id': jobId,
    'user-id': 'provider-user',
  };
};

const makeResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('phone OTP returns unavailable instead of generating a local code', async () => {
  await withProvidersUnavailable(async () => {
    const res = makeResponse();
    await startPhoneVerification({ body: { phoneNumber: '+233201234567', consent: true } }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.code, 'PHONE_PROVIDER_UNAVAILABLE');
    assert.equal(res.body.phoneVerified, undefined);
  });
});

test('identity session requires consent and an available authorized provider', async () => {
  await withProvidersUnavailable(async () => {
    const missingConsent = makeResponse();
    await createIdentityVerificationSession({ body: {} }, missingConsent);
    assert.equal(missingConsent.statusCode, 400);

    const unavailable = makeResponse();
    await createIdentityVerificationSession({ body: { consent: true } }, unavailable);
    assert.equal(unavailable.statusCode, 503);
    assert.equal(unavailable.body.code, 'IDENTITY_PROVIDER_UNAVAILABLE');
  });
});

test('invalid OTPs and unsigned provider callbacks fail before database access', async () => {
  await withProvidersUnavailable(async () => {
    const invalidCode = makeResponse();
    await checkPhoneVerification({ body: { code: 'not-a-code' } }, invalidCode);
    assert.equal(invalidCode.statusCode, 400);

    const callback = makeResponse();
    await receiveSmileIdWebhook({ headers: {}, body: {} }, callback);
    assert.equal(callback.statusCode, 401);
  });
});

test('identity status masks phone numbers and expires stale approvals', async () => {
  await withProvidersUnavailable(async () => {
    const originalFindOne = IdentityVerification.findOne;
    IdentityVerification.findOne = () => ({
      select() {
        return {
          lean: async () => ({
            status: 'verified',
            phoneNumber: '+233201234567',
            phoneStatus: 'verified',
            expiresAt: new Date(Date.now() - 1000),
          }),
        };
      },
    });
    try {
      const res = makeResponse();
      await getMyIdentityStatus({ user: { _id: 'member-id' } }, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.verification.status, 'unverified');
      assert.equal(res.body.verification.phoneStatus, 'unverified');
      assert.equal(res.body.verification.phoneNumber, null);
      assert.equal(Object.hasOwn(res.body.verification, 'identityNumber'), false);
    } finally {
      IdentityVerification.findOne = originalFindOne;
    }
  });
});

test('administrator review rejects invalid status before loading a record', async () => {
  const res = makeResponse();
  await reviewIdentityApplication({
    params: { userId: '65f000000000000000000001' },
    body: { status: 'approved', note: 'Reviewed application' },
  }, res);
  assert.equal(res.statusCode, 400);
});

test('signed Smile ID callback from an unallowlisted IP is rejected', async () => {
  await withProviderConfig(async () => {
    const jobId = 'job_01m326p53pe1ztjdxh2d9jn9ck';
    const headers = makeSignedSmileHeaders(jobId);
    const res = makeResponse();
    await receiveSmileIdWebhook({ headers, ip: '203.0.113.1', body: {} }, res);
    assert.equal(res.statusCode, 403);
  });
});

test('callback verdict is rejected when it disagrees with Smile ID job status', async () => {
  await withProviderConfig(async () => {
    const originalFetch = globalThis.fetch;
    const originalFindOne = IdentityVerification.findOne;
    const jobId = 'job_01m326p53pe1ztjdxh2d9jn9ck';
    const sessionReference = 'a'.repeat(64);
    const record = { user: 'account-id', provider: { completedAt: null, jobId: null } };
    IdentityVerification.findOne = async () => record;
    globalThis.fetch = async (url) => (url.endsWith('/v3/token')
      ? { ok: true, json: async () => ({ token: 'short-lived-token' }) }
      : { ok: true, json: async () => ({ job_id: jobId, user_id: 'provider-user', status: 'block' }) });
    try {
      const headers = makeSignedSmileHeaders(jobId);
      const res = makeResponse();
      await receiveSmileIdWebhook({
        headers,
        ip: '13.48.228.158',
        get: (name) => headers[name.toLowerCase()],
        body: {
          product: 'document_verification',
          status: 'clear',
          partner_params: { identity_session_ref: sessionReference },
        },
      }, res);
      assert.equal(res.statusCode, 409);
      assert.equal(record.provider.jobId, null);
    } finally {
      globalThis.fetch = originalFetch;
      IdentityVerification.findOne = originalFindOne;
    }
  });
});