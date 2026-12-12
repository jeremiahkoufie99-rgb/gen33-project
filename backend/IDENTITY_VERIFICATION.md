# Identity Verification Setup

SusuPro uses Smile ID's hosted Document Verification flow for Ghana `IDENTITY_CARD` documents. The hosted flow handles document capture, selfie capture, and liveness. The browser receives a short-lived token from the backend; the Smile ID API key never reaches the browser. The browser's submission callback is not treated as a verification result. Only a fresh HMAC-verified Smile ID webhook can update the identity status.

Phone verification uses Twilio Verify SMS. Neither provider is simulated. Without the required configuration, the API reports verification as unavailable and no member is approved.

## Required Configuration

Copy the variable names from `.env.example` into the backend environment, using a secret manager in deployed environments. Before enabling verification:

- Create authorized Smile ID and Twilio Verify accounts and confirm the Ghana ID type is enabled for the Smile ID partner.
- Set a public HTTPS Smile ID callback URL ending in `/api/identity-verification/webhooks/smile-id`.
- Set `SMILE_ID_CALLBACK_IPS` to Smile ID's published callback IPs for the selected environment. Sandbox: `13.48.228.158`, `16.170.104.93`, `54.246.37.255`, `99.81.237.141`. Production: `13.51.0.119`, `34.240.137.52`, `51.20.27.3`, `52.213.46.74`.
- If the backend is behind a trusted reverse proxy, set `TRUST_PROXY_HOPS` to the exact proxy hop count and ensure that proxy overwrites `X-Forwarded-For`; otherwise leave it at `0`.
- Set an HTTPS privacy notice URL and provider logo URL used by the hosted flow.
- Set a random `IDENTITY_HASH_SECRET` of at least 32 characters. Keep it stable and backed up; changing it prevents matching existing duplicate fingerprints.
- Set `IDENTITY_RETENTION_DAYS` to a period approved for the product's legal and privacy requirements. There is intentionally no assumed legal duration.
- Keep `SMILE_ID_ENV=sandbox` until sandbox callback behavior has been verified, then explicitly switch to production.

The Smile ID callback must be reachable over HTTPS. Before a callback is applied, the backend validates its fresh HMAC and source IP, then calls the authenticated `/v3/status/{jobId}` endpoint and compares the authoritative job ID, user ID, and verdict. Local development without a secure public callback and matching source allowlist should show identity verification as unavailable; do not bypass these checks to test it.

## Privacy and Retention

SusuPro does not accept or persist raw document images, selfie images, or identity numbers. Smile ID's hosted flow sends captured material to Smile ID. The webhook handler reads the returned ID number only in memory to create a keyed HMAC fingerprint; it stores the fingerprint, provider job/result references, consent metadata, and a review audit trail, not the raw identity number or signed image URLs. Phone numbers are masked in member-facing status and the OTP itself is never stored.

Identity verification records have an `expiresAt` timestamp and a MongoDB TTL index based on `IDENTITY_RETENTION_DAYS`. Financial eligibility also checks that expiry directly, so it does not depend on the asynchronous TTL cleanup. Provider-side document/image retention is governed by the Smile ID account agreement and must be reviewed and configured with the provider separately.

Only administrators can view the application queue or record review decisions. The queue does not expose identity numbers or document/selfie URLs. Manual approval requires a provider result eligible for review, a non-duplicate fingerprint, and an audit note.