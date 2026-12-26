import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Gift, Lock, Mail, Phone, ShieldCheck, Sparkles, User, X } from 'lucide-react';
import { clearStoredReferralCode, getStoredReferralCode } from '../lib/cloudStore';
import { requireSupabase } from '../lib/supabase';
import { BrandLogo } from './BrandLogo';
import type { LegalTab } from './LegalModal';

const COUNTRY_CODES = [
  { code: '+91', label: 'India (+91)' },
  { code: '+1', label: 'US / Canada (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+61', label: 'Australia (+61)' },
];

export function AuthModal({
  initialMode,
  onClose,
  onOpenLegal,
  onSuccess,
}: {
  initialMode: 'login' | 'signup' | 'mfa';
  onClose: () => void;
  onOpenLegal?: (tab: LegalTab) => void;
  onSuccess: (message: string) => void;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode === 'signup' ? 'signup' : 'login');
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  // Mobile OTP state
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpSentTo, setOtpSentTo] = useState('');
  const [otpCode, setOtpCode] = useState('');

  // TOTP 2FA challenge state (aal2)
  const [mfaStep, setMfaStep] = useState<{ factorId: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const storedReferralCode = getStoredReferralCode();

  useEffect(() => {
    if (initialMode !== 'mfa') return;
    let active = true;
    const supabase = requireSupabase();
    void supabase.auth.mfa
      .listFactors()
      .then(({ data }) => {
        if (!active) return;
        const verifiedTotp =
          data?.totp?.find((f) => f.status === 'verified') ?? data?.totp?.[0];
        if (verifiedTotp?.id) {
          setMfaStep({ factorId: verifiedTotp.id });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialMode]);

  const checkMfaOrFinish = async (successMessage: string) => {
    const supabase = requireSupabase();
    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalData?.nextLevel === 'aal2' && aalData.currentLevel !== 'aal2') {
      const { data: factorsData, error: factorsErr } = await supabase.auth.mfa.listFactors();
      if (factorsErr) throw factorsErr;
      const verifiedTotp =
        factorsData?.totp?.find((f) => f.status === 'verified') ?? factorsData?.totp?.[0];
      if (verifiedTotp?.id) {
        setMfaStep({ factorId: verifiedTotp.id });
        setMfaCode('');
        setInfo('Enter the 6-digit code from your Authenticator app to complete sign-in.');
        return;
      }
    }
    onSuccess(successMessage);
  };

  const submitMfaVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!mfaStep) return;
    const cleanCode = mfaCode.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      setError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const supabase = requireSupabase();
      const { data: challengeData, error: chErr } = await supabase.auth.mfa.challenge({
        factorId: mfaStep.factorId,
      });
      if (chErr || !challengeData?.id) {
        throw chErr ?? new Error('Could not start 2FA verification challenge.');
      }
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: mfaStep.factorId,
        challengeId: challengeData.id,
        code: cleanCode,
      });
      if (verErr) throw verErr;
      onSuccess('Two-factor authentication verified. Welcome back!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid authenticator code.');
    } finally {
      setLoading(false);
    }
  };

  const submitEmail = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setLoading(true);
    try {
      const supabase = requireSupabase();
      if (mode === 'signup') {
        const resolvedName = displayName.trim() || email.trim().split('@')[0];
        const refCode = getStoredReferralCode();
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: resolvedName,
              full_name: resolvedName,
              ...(refCode ? { referred_by_code: refCode } : {}),
            },
          },
        });
        if (signUpErr) throw signUpErr;
        clearStoredReferralCode();
        if (data.session) {
          onSuccess('Account created and signed in.');
        } else {
          setInfo('Account created! Please check your inbox to confirm your email, then log in.');
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        await checkMfaOrFinish('Signed in to Moments365days.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendPhoneOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const digits = phoneNumber.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setError('Please enter a valid mobile number (e.g. 10 digits for +91 India).');
      return;
    }

    const fullPhone = `${countryCode}${digits}`;
    const resolvedName = displayName.trim() || `Member ${digits.slice(-4)}`;
    const refCode = getStoredReferralCode();

    setLoading(true);
    try {
      const supabase = requireSupabase();
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        phone: fullPhone,
        options: {
          data: {
            display_name: resolvedName,
            full_name: resolvedName,
            ...(refCode ? { referred_by_code: refCode } : {}),
          },
        },
      });
      if (otpErr) {
        const msg = otpErr.message || '';
        const lower = msg.toLowerCase();
        if (
          lower.includes('sms') ||
          lower.includes('provider') ||
          lower.includes('phone') ||
          lower.includes('twilio') ||
          lower.includes('unsupported')
        ) {
          throw new Error(
            `Mobile SMS OTP provider is not enabled yet in Supabase Auth (${msg}). Configure Twilio / MessageBird / Vonage under Authentication → Providers → Phone, or sign in with Email & Password.`
          );
        }
        throw otpErr;
      }
      setOtpSentTo(fullPhone);
      setOtpCode('');
      setInfo(`A 6-digit OTP has been sent via SMS to ${fullPhone}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send mobile OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyPhoneOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!otpSentTo) return;
    const cleanOtp = otpCode.replace(/\D/g, '').trim();
    if (cleanOtp.length !== 6) {
      setError('Enter the 6-digit OTP received on your phone.');
      return;
    }
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const supabase = requireSupabase();
      const { error: verErr } = await supabase.auth.verifyOtp({
        phone: otpSentTo,
        token: cleanOtp,
        type: 'sms',
      });
      if (verErr) throw verErr;
      clearStoredReferralCode();
      await checkMfaOrFinish('Signed in with mobile verification.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired OTP code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      className="modal-backdrop"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={mfaStep ? 'Two-factor authentication' : mode === 'login' ? 'Log in' : 'Create account'}
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
      >
        <div className="modal-head">
          <div>
            <div className="auth-brand-row">
              <BrandLogo size={24} />
            </div>
            <div className="eyebrow">
              <Sparkles size={12} />{' '}
              {mfaStep
                ? 'TWO-FACTOR AUTHENTICATION'
                : mode === 'login'
                  ? 'WELCOME BACK'
                  : 'CREATE YOUR ORBIT'}
            </div>
            <h2>
              {mfaStep
                ? 'Verify Authenticator Code'
                : mode === 'login'
                  ? 'Log in to Moments365days.'
                  : 'Sign up for free.'}
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close auth dialog">
            <X size={17} />
          </button>
        </div>

        {mfaStep ? (
          <form className="modal-form" onSubmit={(e) => void submitMfaVerify(e)}>
            <label>
              <span>
                <ShieldCheck size={12} /> 6-digit Authenticator Code (TOTP)
              </span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                placeholder="123456"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                autoFocus
                required
              />
            </label>

            {error && (
              <p className="editor-error" role="alert">
                {error}
              </p>
            )}
            {info && (
              <p className="editor-info" role="status">
                {info}
              </p>
            )}

            <button type="submit" className="button button-dark modal-submit" disabled={loading}>
              {loading ? 'Verifying...' : 'Verify 2FA & Continue'}
            </button>
            <button
              type="button"
              className="remove-photo"
              style={{ alignSelf: 'center', marginTop: 4 }}
              onClick={() => {
                setMfaStep(null);
                setMfaCode('');
                setError('');
                setInfo('');
                if (initialMode === 'mfa') {
                  void requireSupabase().auth.signOut();
                  onClose();
                }
              }}
            >
              {initialMode === 'mfa' ? 'Log out and switch account' : 'Back to sign in'}
            </button>
          </form>
        ) : (
          <>
            <div className="auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={mode === 'login' ? 'active' : ''}
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfo('');
                }}
              >
                Log in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                className={mode === 'signup' ? 'active' : ''}
                onClick={() => {
                  setMode('signup');
                  setError('');
                  setInfo('');
                }}
              >
                Sign up
              </button>
            </div>

            <div className="auth-method-tabs" role="tablist" aria-label="Sign-in method">
              <button
                type="button"
                role="tab"
                aria-selected={method === 'email'}
                className={method === 'email' ? 'active' : ''}
                onClick={() => {
                  setMethod('email');
                  setError('');
                  setInfo('');
                }}
              >
                <Mail size={12} /> Email &amp; Password
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={method === 'phone'}
                className={method === 'phone' ? 'active' : ''}
                onClick={() => {
                  setMethod('phone');
                  setError('');
                  setInfo('');
                }}
              >
                <Phone size={12} /> Mobile OTP
              </button>
            </div>

            {method === 'email' ? (
              <form className="modal-form" onSubmit={(e) => void submitEmail(e)}>
                {mode === 'signup' && (
                  <label>
                    <span>
                      <User size={12} /> Display name
                    </span>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Maya Lin"
                      autoComplete="name"
                    />
                  </label>
                )}
                <label>
                  <span>
                    <Mail size={12} /> Email
                  </span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                  />
                </label>
                <label>
                  <span>
                    <Lock size={12} /> Password
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    minLength={6}
                    required
                  />
                </label>

                {mode === 'signup' && storedReferralCode && (
                  <div className="auth-referral-pill" role="status">
                    <Gift size={13} />
                    <span>
                      Referral code applied: <strong>{storedReferralCode}</strong>
                    </span>
                  </div>
                )}

                {error && (
                  <p className="editor-error" role="alert">
                    {error}
                  </p>
                )}
                {info && (
                  <p className="editor-info" role="status">
                    {info}
                  </p>
                )}

                <button type="submit" className="button button-dark modal-submit" disabled={loading}>
                  {loading ? 'Please wait...' : mode === 'login' ? 'Log in' : 'Create account'}
                </button>
              </form>
            ) : !otpSentTo ? (
              <form className="modal-form" onSubmit={(e) => void handleSendPhoneOtp(e)}>
                {mode === 'signup' && (
                  <label>
                    <span>
                      <User size={12} /> Display name
                    </span>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Aarav Sharma"
                      autoComplete="name"
                    />
                  </label>
                )}
                <label>
                  <span>
                    <Phone size={12} /> Mobile number
                  </span>
                  <div className="auth-phone-row">
                    <select
                      aria-label="Country code"
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="tel"
                      inputMode="numeric"
                      placeholder="10-digit mobile number"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, '').slice(0, 15))}
                      autoComplete="tel-national"
                      required
                    />
                  </div>
                </label>

                {mode === 'signup' && storedReferralCode && (
                  <div className="auth-referral-pill" role="status">
                    <Gift size={13} />
                    <span>
                      Referral code applied: <strong>{storedReferralCode}</strong>
                    </span>
                  </div>
                )}

                {error && (
                  <p className="editor-error" role="alert">
                    {error}
                  </p>
                )}
                {info && (
                  <p className="editor-info" role="status">
                    {info}
                  </p>
                )}

                <button type="submit" className="button button-dark modal-submit" disabled={loading}>
                  {loading ? 'Sending OTP...' : 'Send OTP'}
                </button>
              </form>
            ) : (
              <form className="modal-form" onSubmit={(e) => void handleVerifyPhoneOtp(e)}>
                <label>
                  <span>
                    <ShieldCheck size={12} /> 6-digit SMS OTP sent to {otpSentTo}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    placeholder="Enter 6-digit OTP"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    autoComplete="one-time-code"
                    autoFocus
                    required
                  />
                </label>

                {error && (
                  <p className="editor-error" role="alert">
                    {error}
                  </p>
                )}
                {info && (
                  <p className="editor-info" role="status">
                    {info}
                  </p>
                )}

                <button type="submit" className="button button-dark modal-submit" disabled={loading}>
                  {loading ? 'Verifying OTP...' : 'Verify & Sign In'}
                </button>
                <div className="auth-otp-secondary">
                  <button
                    type="button"
                    className="remove-photo"
                    onClick={() => {
                      setOtpSentTo('');
                      setOtpCode('');
                      setError('');
                      setInfo('');
                    }}
                  >
                    Change mobile number
                  </button>
                </div>
              </form>
            )}

            {onOpenLegal && (
              <div className="auth-legal-links">
                <span>By continuing you agree to our</span>
                <button type="button" onClick={() => onOpenLegal('terms')}>
                  Terms
                </button>
                <span>·</span>
                <button type="button" onClick={() => onOpenLegal('privacy')}>
                  Privacy
                </button>
                <span>·</span>
                <button type="button" onClick={() => onOpenLegal('refund')}>
                  Refund Policy
                </button>
              </div>
            )}
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
