import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  Calendar,
  Check,
  Copy,
  Gift,
  KeyRound,
  Lock,
  Plus,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  createAffiliatePayoutRequest,
  fetchAffiliatePayoutRequests,
  fetchAffiliateSummary,
  formatCloudError,
  hashSecurityPin,
  removeProfileAvatarObject,
  updateProfileSecurityPin,
  updateUserProfile,
  uploadProfileAvatar,
} from '../lib/cloudStore';
import { requireSupabase } from '../lib/supabase';
import {
  formatBytes,
  type AffiliatePayoutRequestRow,
  type AffiliateSummary,
  type OtherOccasion,
  type PlanLimitRow,
  type ProfileRow,
} from '../types/journal';

function formatInrAmount(amount: number): string {
  const hasFraction = Math.abs(amount % 1) > 0.001;
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function ProfileModal({
  profile,
  planLimit,
  initialAvatarSignedUrl,
  initialSection = 'profile',
  onSecurityPinUpdated,
  onClose,
  onSaved,
}: {
  profile: ProfileRow;
  planLimit: PlanLimitRow;
  initialAvatarSignedUrl: string;
  initialSection?: 'profile' | 'referrals';
  onSecurityPinUpdated?: (updatedProfile: ProfileRow) => void;
  onClose: () => void;
  onSaved: (updatedProfile: ProfileRow, updatedAvatarSignedUrl: string) => void;
}) {
  const [displayName, setDisplayName] = useState(profile.display_name ?? '');
  const [avatarPath, setAvatarPath] = useState<string | null>(profile.avatar_url ?? null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState(initialAvatarSignedUrl);
  const [dateOfBirth, setDateOfBirth] = useState(profile.date_of_birth ?? '');
  const [marriageAnniversary, setMarriageAnniversary] = useState(profile.marriage_anniversary ?? '');
  const [otherOccasions, setOtherOccasions] = useState<OtherOccasion[]>(
    () => (profile.other_occasions ?? []).map((o) => ({ ...o }))
  );
  const [groupNotifications, setGroupNotifications] = useState<boolean>(
    Boolean(profile.group_notifications_enabled)
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [affiliateSummary, setAffiliateSummary] = useState<AffiliateSummary | null>(null);
  const [payoutRequests, setPayoutRequests] = useState<AffiliatePayoutRequestRow[]>([]);
  const [affiliateLoading, setAffiliateLoading] = useState(true);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState<'upi' | 'bank'>('upi');
  const [payoutUpi, setPayoutUpi] = useState('');
  const [payoutBankAcc, setPayoutBankAcc] = useState('');
  const [payoutIfsc, setPayoutIfsc] = useState('');
  const [payoutHolder, setPayoutHolder] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);
  const [payoutError, setPayoutError] = useState('');
  const [payoutNotice, setPayoutNotice] = useState('');
  const referralSectionRef = useRef<HTMLElement | null>(null);

  // TOTP 2FA state
  const [mfaLoading, setMfaLoading] = useState(true);
  const [activeTotpFactor, setActiveTotpFactor] = useState<{
    id: string;
    friendly_name?: string;
  } | null>(null);
  const [pendingTotp, setPendingTotp] = useState<{
    factorId: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [copiedTotpSecret, setCopiedTotpSecret] = useState(false);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaNotice, setMfaNotice] = useState('');
  const [mfaError, setMfaError] = useState('');

  // App Security PIN state
  const [pinEnabled, setPinEnabled] = useState<boolean>(
    Boolean(profile.pin_lock_enabled && profile.security_pin_hash)
  );
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinNotice, setPinNotice] = useState('');
  const [pinError, setPinError] = useState('');

  const loadTotpFactors = useCallback(async () => {
    setMfaLoading(true);
    try {
      const supabase = requireSupabase();
      const { data, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) throw listErr;
      const verified = data?.totp?.find((f) => f.status === 'verified') ?? null;
      setActiveTotpFactor(verified ? { id: verified.id, friendly_name: verified.friendly_name } : null);
    } catch {
      setActiveTotpFactor(null);
    } finally {
      setMfaLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTotpFactors();
  }, [loadTotpFactors]);

  const handleStartEnroll2fa = async () => {
    setMfaError('');
    setMfaNotice('');
    setMfaBusy(true);
    try {
      const supabase = requireSupabase();
      const { data: existing } = await supabase.auth.mfa.listFactors();
      for (const f of existing?.totp ?? []) {
        if (f.status !== 'verified') {
          await supabase.auth.mfa.unenroll({ factorId: f.id }).catch(() => {});
        }
      }
      const { data, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Moments365days',
      });
      if (enrollErr || !data?.id || !data.totp) {
        throw enrollErr ?? new Error('Could not initialize Authenticator setup.');
      }
      setPendingTotp({
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
      setTotpVerifyCode('');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Could not enable 2FA.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleConfirmEnroll2fa = async () => {
    if (!pendingTotp) return;
    const cleanCode = totpVerifyCode.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      setMfaError('Enter the 6-digit code shown in your authenticator app.');
      return;
    }
    setMfaError('');
    setMfaNotice('');
    setMfaBusy(true);
    try {
      const supabase = requireSupabase();
      const { data: chData, error: chErr } = await supabase.auth.mfa.challenge({
        factorId: pendingTotp.factorId,
      });
      if (chErr || !chData?.id) {
        throw chErr ?? new Error('Could not create 2FA verification challenge.');
      }
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: pendingTotp.factorId,
        challengeId: chData.id,
        code: cleanCode,
      });
      if (verErr) throw verErr;
      setPendingTotp(null);
      setTotpVerifyCode('');
      setMfaNotice('Two-Factor Authenticator (TOTP) is now active on your account.');
      await loadTotpFactors();
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Verification failed. Check your code.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisable2fa = async () => {
    if (!activeTotpFactor) return;
    setMfaError('');
    setMfaNotice('');
    setMfaBusy(true);
    try {
      const supabase = requireSupabase();
      const { error: unErr } = await supabase.auth.mfa.unenroll({ factorId: activeTotpFactor.id });
      if (unErr) throw unErr;
      setActiveTotpFactor(null);
      setPendingTotp(null);
      setMfaNotice('Two-Factor Authentication has been disabled.');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Could not disable 2FA.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleSaveSecurityPin = async () => {
    setPinError('');
    setPinNotice('');
    if (!/^\d{4,6}$/.test(newPin)) {
      setPinError('Security PIN must be 4 to 6 numeric digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('PIN entries do not match.');
      return;
    }
    setPinBusy(true);
    try {
      const hashed = await hashSecurityPin(newPin);
      const updated = await updateProfileSecurityPin(profile.id, {
        security_pin_hash: hashed,
        pin_lock_enabled: true,
      });
      try {
        window.sessionStorage.setItem(`m365_pin_unlocked:${profile.id}`, 'true');
      } catch {
        /* ignore */
      }
      setPinEnabled(true);
      setNewPin('');
      setConfirmPin('');
      setPinNotice('4–6 digit Security PIN saved and enabled.');
      onSecurityPinUpdated?.(updated);
    } catch (err) {
      setPinError(formatCloudError(err));
    } finally {
      setPinBusy(false);
    }
  };

  const handleDisableSecurityPin = async () => {
    setPinError('');
    setPinNotice('');
    setPinBusy(true);
    try {
      const updated = await updateProfileSecurityPin(profile.id, {
        security_pin_hash: null,
        pin_lock_enabled: false,
      });
      try {
        window.sessionStorage.removeItem(`m365_pin_unlocked:${profile.id}`);
      } catch {
        /* ignore */
      }
      setPinEnabled(false);
      setNewPin('');
      setConfirmPin('');
      setPinNotice('App Security PIN disabled.');
      onSecurityPinUpdated?.(updated);
    } catch (err) {
      setPinError(formatCloudError(err));
    } finally {
      setPinBusy(false);
    }
  };

  const isProOrPrime = profile.plan === 'pro' || profile.plan === 'prime';
  const affiliateCode = profile.affiliate_code?.trim() || '';
  const referralUrl =
    affiliateCode && typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${encodeURIComponent(affiliateCode)}`
      : '';

  const loadAffiliateData = useCallback(async () => {
    setAffiliateLoading(true);
    try {
      const [summary, payouts] = await Promise.all([
        fetchAffiliateSummary(profile.id),
        fetchAffiliatePayoutRequests(profile.id),
      ]);
      setAffiliateSummary(summary);
      setPayoutRequests(payouts);
    } catch {
      setAffiliateSummary({
        totalInvitedSignups: 0,
        convertedUpgrades: 0,
        proConversions: 0,
        primeConversions: 0,
        totalCommissionInr: 0,
        referrals: [],
      });
      setPayoutRequests([]);
    } finally {
      setAffiliateLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    void loadAffiliateData();
  }, [loadAffiliateData]);

  const totalEarnedInr = affiliateSummary?.totalCommissionInr ?? 0;
  const reservedPayoutsInr = payoutRequests
    .filter((r) => {
      const st = (r.status || '').toLowerCase();
      return st === 'pending' || st === 'approved' || st === 'paid';
    })
    .reduce((sum, r) => sum + Number(r.amount_inr || 0), 0);
  const availableBalanceInr = Math.max(0, Math.round((totalEarnedInr - reservedPayoutsInr) * 100) / 100);

  const handleSubmitPayoutRequest = async () => {
    setPayoutError('');
    setPayoutNotice('');
    const amt = Number(payoutAmount || availableBalanceInr);
    setSubmittingPayout(true);
    try {
      await createAffiliatePayoutRequest(profile.id, {
        amountInr: amt,
        method: payoutMethod,
        upiId: payoutUpi,
        bankAccountNumber: payoutBankAcc,
        bankIfsc: payoutIfsc,
        accountHolderName: payoutHolder,
        availableBalanceInr,
      });
      setPayoutOpen(false);
      setPayoutUpi('');
      setPayoutBankAcc('');
      setPayoutIfsc('');
      setPayoutHolder('');
      setPayoutAmount('');
      setPayoutNotice(`Payout request of ${formatInrAmount(amt)} submitted cleanly (Pending review).`);
      await loadAffiliateData();
    } catch (err) {
      setPayoutError(err instanceof Error ? err.message : 'Could not submit payout request.');
    } finally {
      setSubmittingPayout(false);
    }
  };

  useEffect(() => {
    if (initialSection === 'referrals' && referralSectionRef.current) {
      const timer = window.setTimeout(() => {
        referralSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [initialSection]);

  const copyReferralLink = async () => {
    if (!referralUrl) return;
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopiedReferral(true);
      window.setTimeout(() => setCopiedReferral(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  const handleAvatarUpload = async (file: File) => {
    const validType =
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!validType) {
      setError('Please choose a JPG, PNG, or WebP photograph for your profile.');
      return;
    }

    setError('');
    setUploadingAvatar(true);
    try {
      const { storagePath, signedUrl } = await uploadProfileAvatar(
        profile.id,
        file,
        file.name,
        avatarPath
      );
      setAvatarPath(storagePath);
      setAvatarPreviewUrl(signedUrl);
    } catch (err) {
      setError(formatCloudError(err, 'upload'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setError('');
    await removeProfileAvatarObject(profile.id, avatarPath);
    setAvatarPath(null);
    setAvatarPreviewUrl('');
  };

  const addOccasion = () => {
    setOtherOccasions((prev) => [...prev, { label: '', date: '' }]);
  };

  const updateOccasion = (index: number, key: keyof OtherOccasion, value: string) => {
    setOtherOccasions((prev) => prev.map((item, i) => (i === index ? { ...item, [key]: value } : item)));
  };

  const removeOccasion = (index: number) => {
    setOtherOccasions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (uploadingAvatar) return;
    setError('');
    setSaving(true);
    try {
      const updated = await updateUserProfile(profile.id, profile.plan, {
        display_name: displayName,
        avatar_url: avatarPath,
        date_of_birth: dateOfBirth || null,
        marriage_anniversary: marriageAnniversary || null,
        other_occasions: otherOccasions,
        group_notifications_enabled: isProOrPrime ? groupNotifications : Boolean(profile.group_notifications_enabled),
      });
      onSaved(updated, avatarPreviewUrl);
    } catch (err) {
      setError(formatCloudError(err));
    } finally {
      setSaving(false);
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
        className="modal-card profile-modal"
        role="dialog"
        aria-modal="true"
        aria-label="User profile"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
      >
        <div className="modal-head">
          <div>
            <div className="eyebrow">
              <User size={12} /> YOUR PROFILE · {profile.plan.toUpperCase()} PLAN
            </div>
            <h2>Personal Profile</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close profile">
            <X size={17} />
          </button>
        </div>

        <div className="editor-quota-strip" style={{ marginTop: 0, marginBottom: 14 }}>
          <span>{profile.email}</span>
          <span>
            Storage: {formatBytes(profile.storage_used_bytes)} / {formatBytes(planLimit.storage_limit_bytes)}
          </span>
        </div>

        {error && (
          <p className="editor-error" role="alert" style={{ marginBottom: 12 }}>
            {error}
          </p>
        )}

        <form className="modal-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="profile-avatar-row">
            <div className="profile-avatar-circle">
              {avatarPreviewUrl ? (
                <img src={avatarPreviewUrl} alt={displayName || profile.email} loading="lazy" />
              ) : (
                <User size={24} strokeWidth={1.6} />
              )}
            </div>
            <div className="profile-avatar-actions">
              <label className="upload-button">
                <Upload size={13} /> {uploadingAvatar ? 'Uploading...' : avatarPath ? 'Change photo' : 'Upload photo'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                  disabled={uploadingAvatar}
                  onChange={(e) => {
                    const input = e.currentTarget;
                    const file = input.files?.[0];
                    input.value = '';
                    if (file) void handleAvatarUpload(file);
                  }}
                />
              </label>
              {avatarPath && (
                <button type="button" className="remove-photo" onClick={() => void handleRemoveAvatar()}>
                  <Trash2 size={12} /> Remove
                </button>
              )}
            </div>
          </div>

          <label>
            <span>Display name</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Maya Lin"
            />
          </label>

          <div className="profile-dates-grid">
            <label>
              <span>
                <Calendar size={12} /> Date of birth
              </span>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
              />
            </label>
            <label>
              <span>
                <Calendar size={12} /> Marriage anniversary
              </span>
              <input
                type="date"
                value={marriageAnniversary}
                onChange={(e) => setMarriageAnniversary(e.target.value)}
              />
            </label>
          </div>

          <div className="profile-occasions">
            <div className="profile-occasions-head">
              <span>Other special occasions</span>
              <button type="button" className="share-chip" onClick={addOccasion}>
                <Plus size={12} /> Add occasion
              </button>
            </div>
            {otherOccasions.length === 0 ? (
              <p className="groups-muted">
                Add memorable milestones like a child&apos;s birthday, housewarming, or work anniversary.
              </p>
            ) : (
              <div className="profile-occasions-list">
                {otherOccasions.map((occ, idx) => (
                  <div className="profile-occasion-row" key={idx}>
                    <input
                      type="text"
                      placeholder="Label (e.g. Work anniversary)"
                      value={occ.label}
                      onChange={(e) => updateOccasion(idx, 'label', e.target.value)}
                    />
                    <input
                      type="date"
                      aria-label={`Occasion ${idx + 1} date`}
                      value={occ.date}
                      onChange={(e) => updateOccasion(idx, 'date', e.target.value)}
                    />
                    <button
                      type="button"
                      className="remove-photo"
                      aria-label="Remove occasion"
                      onClick={() => removeOccasion(idx)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={`profile-notify-box ${isProOrPrime ? '' : 'locked'}`}>
            <div>
              <strong>
                <Bell size={13} /> Group notifications
              </strong>
              <p>
                {isProOrPrime
                  ? 'Receive alerts when members share chapters or invite you into private groups.'
                  : 'Pro / Prime perk — upgrade your plan to opt in or out of private group notifications.'}
              </p>
            </div>
            {isProOrPrime ? (
              <button
                type="button"
                role="switch"
                aria-checked={groupNotifications}
                className={`notify-switch ${groupNotifications ? 'on' : ''}`}
                onClick={() => setGroupNotifications((v) => !v)}
              >
                <span>{groupNotifications ? 'On' : 'Off'}</span>
              </button>
            ) : (
              <span className="notify-locked-badge">
                <Lock size={12} /> Locked
              </span>
            )}
          </div>

          <button type="submit" className="button button-dark modal-submit" disabled={saving || uploadingAvatar}>
            <Check size={14} /> {saving ? 'Saving profile...' : 'Save profile'}
          </button>
        </form>

        <section className="security-panel" aria-label="Security: Two-factor authentication and App PIN">
          <div className="security-panel-head">
            <div className="eyebrow">
              <ShieldCheck size={12} /> SECURITY (2FA &amp; PIN)
            </div>
            <h3>Protect your account &amp; private vault</h3>
          </div>

          <div className="security-card">
            <div className="security-card-top">
              <div>
                <strong>
                  <Smartphone size={14} /> Authenticator App 2FA (TOTP)
                </strong>
                <p>
                  Require a 6-digit code from Google Authenticator, Authy, or 1Password when signing in.
                </p>
              </div>
              {mfaLoading ? (
                <span className="security-pill">Checking...</span>
              ) : activeTotpFactor ? (
                <span className="security-pill is-on">Enabled</span>
              ) : (
                <span className="security-pill">Off</span>
              )}
            </div>

            {mfaError && (
              <p className="editor-error" role="alert">
                {mfaError}
              </p>
            )}
            {mfaNotice && (
              <p className="editor-info" role="status">
                {mfaNotice}
              </p>
            )}

            {!mfaLoading && !activeTotpFactor && !pendingTotp && (
              <button
                type="button"
                className="share-chip"
                disabled={mfaBusy}
                onClick={() => void handleStartEnroll2fa()}
              >
                <ShieldCheck size={12} /> {mfaBusy ? 'Preparing QR...' : 'Enable Authenticator 2FA'}
              </button>
            )}

            {pendingTotp && (
              <div className="totp-enroll-box">
                <div className="totp-qr-wrap">
                  <img
                    src={
                      pendingTotp.qrCode.startsWith('data:')
                        ? pendingTotp.qrCode
                        : `data:image/svg+xml;utf8,${encodeURIComponent(pendingTotp.qrCode)}`
                    }
                    alt="Scan QR code with your Authenticator app"
                  />
                </div>
                <div className="totp-enroll-details">
                  <p>1. Scan this QR code or enter the setup secret manually:</p>
                  <div className="totp-secret-row">
                    <code>{pendingTotp.secret}</code>
                    <button
                      type="button"
                      className="share-chip"
                      onClick={() => {
                        void navigator.clipboard.writeText(pendingTotp.secret);
                        setCopiedTotpSecret(true);
                        window.setTimeout(() => setCopiedTotpSecret(false), 1600);
                      }}
                    >
                      {copiedTotpSecret ? <Check size={11} /> : <Copy size={11} />}{' '}
                      {copiedTotpSecret ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p>2. Enter the 6-digit code from your app to activate:</p>
                  <div className="totp-verify-row">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      placeholder="6-digit code"
                      value={totpVerifyCode}
                      onChange={(e) => setTotpVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    />
                    <button
                      type="button"
                      className="button button-dark"
                      disabled={mfaBusy || totpVerifyCode.length !== 6}
                      onClick={() => void handleConfirmEnroll2fa()}
                    >
                      {mfaBusy ? 'Verifying...' : 'Verify & Activate'}
                    </button>
                    <button
                      type="button"
                      className="remove-photo"
                      disabled={mfaBusy}
                      onClick={() => setPendingTotp(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTotpFactor && (
              <div className="security-card-actions">
                <button
                  type="button"
                  className="remove-photo danger"
                  disabled={mfaBusy}
                  onClick={() => void handleDisable2fa()}
                >
                  {mfaBusy ? 'Updating...' : 'Disable 2FA Authenticator'}
                </button>
              </div>
            )}
          </div>

          <div className="security-card">
            <div className="security-card-top">
              <div>
                <strong>
                  <KeyRound size={14} /> 4–6 Digit App Security PIN Lock
                </strong>
                <p>
                  Lock your Moments365days vault behind a numeric keypad whenever opened or locked manually.
                </p>
              </div>
              <span className={`security-pill ${pinEnabled ? 'is-on' : ''}`}>
                {pinEnabled ? 'Enabled' : 'Off'}
              </span>
            </div>

            {pinError && (
              <p className="editor-error" role="alert">
                {pinError}
              </p>
            )}
            {pinNotice && (
              <p className="editor-info" role="status">
                {pinNotice}
              </p>
            )}

            <div className="pin-setup-grid">
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                placeholder={pinEnabled ? 'New 4–6 digit PIN' : 'Enter 4–6 digit PIN'}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                placeholder="Confirm PIN"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>

            <div className="security-card-actions">
              <button
                type="button"
                className="share-chip"
                disabled={pinBusy || newPin.length < 4 || confirmPin.length < 4}
                onClick={() => void handleSaveSecurityPin()}
              >
                <Lock size={12} />{' '}
                {pinBusy ? 'Saving PIN...' : pinEnabled ? 'Change Security PIN' : 'Enable Security PIN'}
              </button>
              {pinEnabled && (
                <button
                  type="button"
                  className="remove-photo danger"
                  disabled={pinBusy}
                  onClick={() => void handleDisableSecurityPin()}
                >
                  Disable PIN Lock
                </button>
              )}
            </div>
          </div>
        </section>

        <section
          ref={referralSectionRef}
          className="affiliate-panel"
          aria-label="Refer and earn 50% affiliate program"
        >
          <div className="affiliate-head">
            <div>
              <div className="eyebrow">
                <Gift size={12} /> REFER &amp; EARN 50% COMMISSION
              </div>
              <h3>Invite friends &amp; earn 50% on every Pro or Prime upgrade</h3>
            </div>
            <span className="affiliate-rate-pill">50% LIFETIME CUT</span>
          </div>

          <p className="affiliate-subcopy">
            Share your personal referral link. Earn <strong>₹182.50</strong> per Pro upgrade (₹365/yr) and{' '}
            <strong>₹374.50</strong> per Prime upgrade (₹749/yr).
          </p>

          {referralUrl ? (
            <div className="affiliate-share-box">
              <div className="affiliate-link-row">
                <input
                  type="text"
                  readOnly
                  value={referralUrl}
                  aria-label="Your personal referral link"
                  onClick={(e) => e.currentTarget.select()}
                />
                <button type="button" className="share-chip" onClick={() => void copyReferralLink()}>
                  {copiedReferral ? <Check size={12} /> : <Copy size={12} />}{' '}
                  {copiedReferral ? 'Copied' : 'Copy Link'}
                </button>
              </div>
              <div className="share-links-row">
                <a
                  className="share-chip"
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Preserve your year of moments & private family/alumni circles on Moments365days! Join via my invite link: ${referralUrl}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Share2 size={12} /> WhatsApp
                </a>
                <a
                  className="share-chip"
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(
                    referralUrl
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  LinkedIn
                </a>
                <a
                  className="share-chip"
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(
                    'Join me on Moments365days to save & share your favorite 365 days safely:'
                  )}&url=${encodeURIComponent(referralUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  X
                </a>
                <a
                  className="share-chip"
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(referralUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Facebook
                </a>
              </div>
            </div>
          ) : (
            <p className="groups-muted">
              Your unique affiliate code is being prepared for this account. Save or reload once ready.
            </p>
          )}

          <div className="affiliate-stats-grid">
            <div className="affiliate-stat-card">
              <span>Invited Signups</span>
              <strong>{affiliateLoading ? '…' : affiliateSummary?.totalInvitedSignups ?? 0}</strong>
            </div>
            <div className="affiliate-stat-card">
              <span>Converted Pro / Prime</span>
              <strong>{affiliateLoading ? '…' : affiliateSummary?.convertedUpgrades ?? 0}</strong>
              {!affiliateLoading && affiliateSummary && affiliateSummary.convertedUpgrades > 0 && (
                <small>
                  Pro: {affiliateSummary.proConversions} · Prime: {affiliateSummary.primeConversions}
                </small>
              )}
            </div>
            <div className="affiliate-stat-card is-highlight">
              <span>50% Commission Earned</span>
              <strong>
                {affiliateLoading ? '…' : formatInrAmount(totalEarnedInr)}
              </strong>
            </div>
            <div className="affiliate-stat-card is-available">
              <span>Available to Withdraw</span>
              <strong>{affiliateLoading ? '…' : formatInrAmount(availableBalanceInr)}</strong>
              <small>Min ₹100 per payout request</small>
            </div>
          </div>

          <div className="affiliate-payout-bar">
            <button
              type="button"
              className="button button-dark"
              disabled={affiliateLoading}
              onClick={() => {
                setPayoutError('');
                setPayoutNotice('');
                setPayoutOpen((v) => !v);
                if (!payoutAmount && availableBalanceInr >= 100) {
                  setPayoutAmount(String(availableBalanceInr));
                }
              }}
            >
              <Wallet size={13} /> {payoutOpen ? 'Close Payout Form' : 'Request Payout'}
            </button>
            <span className="groups-muted">
              {availableBalanceInr < 100
                ? 'Earn at least ₹100 in available commission to request a UPI or bank transfer.'
                : 'Withdraw via UPI ID or Bank Account + IFSC.'}
            </span>
          </div>

          {payoutNotice && (
            <p className="editor-info" role="status">
              {payoutNotice}
            </p>
          )}
          {payoutError && (
            <p className="editor-error" role="alert">
              {payoutError}
            </p>
          )}

          {payoutOpen && (
            <div className="payout-request-form" role="region" aria-label="Request affiliate payout">
              <div className="auth-method-tabs" role="tablist" aria-label="Payout method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={payoutMethod === 'upi'}
                  className={payoutMethod === 'upi' ? 'active' : ''}
                  onClick={() => setPayoutMethod('upi')}
                >
                  UPI ID (Instant)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={payoutMethod === 'bank'}
                  className={payoutMethod === 'bank' ? 'active' : ''}
                  onClick={() => setPayoutMethod('bank')}
                >
                  Bank Account + IFSC
                </button>
              </div>

              <div className="payout-fields-grid">
                <label>
                  <span>Amount in ₹ (Min ₹100 · Max {formatInrAmount(availableBalanceInr)})</span>
                  <input
                    type="number"
                    min={100}
                    step="0.5"
                    placeholder="e.g. 374.50"
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                  />
                </label>

                {payoutMethod === 'upi' ? (
                  <label>
                    <span>UPI ID</span>
                    <input
                      type="text"
                      placeholder="e.g. name@upi"
                      value={payoutUpi}
                      onChange={(e) => setPayoutUpi(e.target.value)}
                    />
                  </label>
                ) : (
                  <>
                    <label>
                      <span>Account Holder Name</span>
                      <input
                        type="text"
                        placeholder="Full name as per bank"
                        value={payoutHolder}
                        onChange={(e) => setPayoutHolder(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Bank Account Number</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Account number"
                        value={payoutBankAcc}
                        onChange={(e) => setPayoutBankAcc(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>IFSC Code</span>
                      <input
                        type="text"
                        placeholder="e.g. SBIN0001234"
                        value={payoutIfsc}
                        onChange={(e) => setPayoutIfsc(e.target.value.toUpperCase())}
                      />
                    </label>
                  </>
                )}
              </div>

              <div className="security-card-actions">
                <button
                  type="button"
                  className="button button-dark"
                  disabled={submittingPayout || availableBalanceInr < 100}
                  onClick={() => void handleSubmitPayoutRequest()}
                >
                  {submittingPayout ? 'Submitting...' : 'Submit Payout Request'}
                </button>
                <button
                  type="button"
                  className="remove-photo"
                  onClick={() => setPayoutOpen(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {!affiliateLoading && payoutRequests.length > 0 && (
            <div className="payout-history-block">
              <div className="groups-section-title" style={{ marginBottom: 4 }}>
                Payout History ({payoutRequests.length})
              </div>
              <div className="affiliate-referrals-list">
                {payoutRequests.map((req) => (
                  <div className="affiliate-referral-row" key={req.id}>
                    <div>
                      <strong>{formatInrAmount(req.amount_inr)}</strong>
                      <span>
                        {req.payout_method === 'upi'
                          ? `UPI: ${req.upi_id || '—'}`
                          : `Bank: ****${(req.bank_account_number || '').slice(-4)} (${req.bank_ifsc || '—'})`}
                        {req.created_at
                          ? ` · ${new Date(req.created_at).toLocaleDateString()}`
                          : ''}
                      </span>
                    </div>
                    <span className={`payout-status-pill is-${req.status}`}>
                      {req.status.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!affiliateLoading && affiliateSummary && affiliateSummary.referrals.length > 0 && (
            <div className="affiliate-referrals-list">
              {affiliateSummary.referrals.slice(0, 6).map((ref) => (
                <div className="affiliate-referral-row" key={ref.id}>
                  <div>
                    <strong>{ref.referred_email || `Member ${ref.referred_user_id.slice(0, 8)}`}</strong>
                    <span>
                      {ref.plan_purchased ? `${ref.plan_purchased.toUpperCase()} upgrade` : 'Signed up'}
                    </span>
                  </div>
                  <span className="affiliate-comm-pill">
                    {ref.commission_inr > 0 ? `+${formatInrAmount(ref.commission_inr)}` : 'Free tier'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </motion.div>
    </motion.div>
  );
}
