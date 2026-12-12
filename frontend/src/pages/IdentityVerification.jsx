import { useCallback, useEffect, useState } from 'react';
import '../App.css';
import api from '../services/api';

const STATUS_LABELS = {
  unverified: 'Unverified',
  pending_verification: 'Pending verification',
  verified: 'Verified',
  rejected: 'Rejected',
  requires_manual_review: 'Requires manual review',
};

const SMILE_SCRIPT = 'https://cdn.usesmileid.com/inline/v12/js/script.min.js';

const loadSmileSdk = () => new Promise((resolve, reject) => {
  if (typeof window.SmileIdentity === 'function') {
    resolve();
    return;
  }

  let script = document.querySelector(`script[src="${SMILE_SCRIPT}"]`);
  if (!script) {
    script = document.createElement('script');
    script.src = SMILE_SCRIPT;
    script.async = true;
    document.head.appendChild(script);
  }

  script.addEventListener('load', () => {
    if (typeof window.SmileIdentity === 'function') resolve();
    else reject(new Error('The identity provider flow could not be loaded.'));
  }, { once: true });
  script.addEventListener('error', () => reject(new Error('The identity provider flow could not be loaded.')), { once: true });
});

const IdentityVerification = () => {
  const [verification, setVerification] = useState(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [code, setCode] = useState('');
  const [phoneConsent, setPhoneConsent] = useState(false);
  const [identityConsent, setIdentityConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadStatus = useCallback(async () => {
    const data = await api.get('/identity-verification/status');
    setVerification(data.verification);
    return data.verification;
  }, []);

  useEffect(() => {
    let active = true;
    loadStatus()
      .then((status) => { if (active) setVerification(status); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadStatus]);

  useEffect(() => {
    if (verification?.status !== 'pending_verification') return undefined;
    const timer = window.setInterval(() => {
      loadStatus().catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, [verification?.status, loadStatus]);

  const requestPhoneCode = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api.post('/identity-verification/phone/start', {
        phoneNumber: phoneNumber.trim(),
        consent: phoneConsent,
      });
      setMessage(result.message);
      await loadStatus();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const verifyPhoneCode = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api.post('/identity-verification/phone/check', { code });
      setMessage(result.message);
      setCode('');
      await loadStatus();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const startIdentityVerification = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const data = await api.post('/identity-verification/session', { consent: identityConsent });
      const config = data.verification;
      await loadSmileSdk();
      setMessage('The provider flow is open. Your status stays pending until its signed result is received.');
      window.SmileIdentity({
        token: config.token,
        product: config.product,
        callback_url: config.callbackUrl,
        environment: config.environment,
        partner_details: config.partnerDetails,
        consent_information: config.consentInformation,
        user_details: config.userDetails,
        id_selection: config.idSelection,
        partner_params: config.partnerParams,
        onResult: (result) => {
          if (result.status === 'success') {
            setMessage('Your document was submitted. Waiting for the identity provider result.');
            loadStatus().catch(() => {});
          } else if (result.status === 'cancelled') {
            setMessage('Verification was cancelled. You can start again when ready.');
          } else if (result.status === 'failure') {
            setError(result.error?.message || 'The identity provider could not complete the submission.');
          }
        },
      });
      await loadStatus();
    } catch (requestError) {
      setError(requestError.message || 'Unable to start identity verification.');
    } finally {
      setBusy(false);
    }
  };

  const phoneProviderAvailable = verification?.providers?.phone?.available;
  const identityProviderAvailable = verification?.providers?.identity?.available;

  return (
    <div className="page-content identity-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Identity verification</h1>
          <p className="page-subtitle">Verify your phone and identity to join eligible Susu circles and receive payouts.</p>
        </div>
        {!loading && verification && (
          <span className={`badge ${verification.status === 'verified' ? 'badge-success' : verification.status === 'rejected' ? 'badge-danger' : 'badge-warning'}`}>
            {STATUS_LABELS[verification.status] || 'Unverified'}
          </span>
        )}
      </div>

      {error && <div className="page-alert" role="alert">{error}</div>}
      {message && <div className="page-alert page-alert--success" role="status">{message}</div>}
      {loading ? <div className="empty-state" role="status">Loading verification status...</div> : (
        <>
          <section className="identity-panel" aria-labelledby="phone-verification-title">
            <div className="identity-panel-heading">
              <div>
                <p className="section-kicker">Step 1</p>
                <h2 className="identity-panel-title" id="phone-verification-title">Verify your phone number</h2>
                <p className="page-subtitle">A one-time code confirms you can access this number.</p>
              </div>
              <span className={`badge ${verification?.phoneStatus === 'verified' ? 'badge-success' : 'badge-warning'}`}>
                {verification?.phoneStatus === 'verified' ? 'Verified' : verification?.phoneStatus === 'pending' ? 'Code sent' : 'Unverified'}
              </span>
            </div>

            {!phoneProviderAvailable && (
              <div className="identity-provider-unavailable" role="status">
                Phone verification is unavailable until an authorized OTP provider is configured. No code has been generated or approved.
              </div>
            )}

            <form className="identity-form" onSubmit={requestPhoneCode}>
              <label className="form-label" htmlFor="identity-phone">Phone number in international format</label>
              <input
                id="identity-phone"
                className="form-input"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="+233XXXXXXXXX"
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
                required
                disabled={!phoneProviderAvailable || busy}
              />
              <label className="identity-consent">
                <input type="checkbox" checked={phoneConsent} onChange={(event) => setPhoneConsent(event.target.checked)} />
                <span>I consent to SusuPro sending a verification code to this number.</span>
              </label>
              <button className="btn btn-primary" type="submit" disabled={!phoneProviderAvailable || !phoneConsent || busy}>
                {busy ? 'Please wait...' : 'Send verification code'}
              </button>
            </form>

            {verification?.phoneStatus === 'pending' && (
              <form className="identity-form identity-code-form" onSubmit={verifyPhoneCode}>
                <p className="page-subtitle">Enter the code sent to {verification.phoneNumber}.</p>
                <label className="form-label" htmlFor="identity-code">One-time code</label>
                <input
                  id="identity-code"
                  className="form-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{4,10}"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  required
                  disabled={!phoneProviderAvailable || busy}
                />
                <button className="btn btn-outline" type="submit" disabled={!phoneProviderAvailable || busy}>Verify code</button>
              </form>
            )}
          </section>

          <section className="identity-panel" aria-labelledby="document-verification-title">
            <div className="identity-panel-heading">
              <div>
                <p className="section-kicker">Step 2</p>
                <h2 className="identity-panel-title" id="document-verification-title">Verify your identity</h2>
                <p className="page-subtitle">Smile ID checks a Ghana Card document and performs selfie and liveness checks.</p>
              </div>
              <span className={`badge ${verification?.status === 'verified' ? 'badge-success' : 'badge-warning'}`}>
                {STATUS_LABELS[verification?.status] || 'Unverified'}
              </span>
            </div>

            {!identityProviderAvailable && (
              <div className="identity-provider-unavailable" role="status">
                Identity verification is unavailable until an authorized provider, secure callback, privacy policy, and retention policy are configured. Your account will not be automatically approved.
              </div>
            )}

            {verification?.providerReason && (
              <p className="identity-result-note">Provider result: {verification.providerReason.replaceAll('_', ' ')}</p>
            )}
            {verification?.expiresAt && (
              <p className="identity-result-note">Verification record retention expires {new Date(verification.expiresAt).toLocaleDateString()}.</p>
            )}

            <label className="identity-consent">
              <input type="checkbox" checked={identityConsent} onChange={(event) => setIdentityConsent(event.target.checked)} />
              <span>
                I consent to the verification provider processing my identity document, identity details, selfie, and liveness capture for identity verification. The application stores verification results and a protected duplicate-detection fingerprint, not document images or raw identity numbers.
                  {verification?.providers?.retentionDays && <> SusuPro retains verification metadata for up to {verification.providers.retentionDays} days.</>}
                {verification?.privacyPolicyUrl && <> Read the <a href={verification.privacyPolicyUrl} target="_blank" rel="noreferrer">privacy notice</a>.</>}
              </span>
            </label>
            <button
              className="btn btn-primary"
              type="button"
              disabled={!identityProviderAvailable || verification?.phoneStatus !== 'verified' || verification?.status === 'verified' || !identityConsent || busy}
              onClick={startIdentityVerification}
            >
              {busy ? 'Opening provider...' : verification?.status === 'pending_verification' ? 'Continue verification' : 'Start identity verification'}
            </button>
            {verification?.status === 'pending_verification' && (
              <p className="identity-result-note">Submission is not the final result. Your status will update after the provider's signed callback is processed.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
};

export default IdentityVerification;