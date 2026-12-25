import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  Calendar,
  Check,
  Copy,
  Gift,
  Lock,
  Plus,
  Share2,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  fetchAffiliateSummary,
  formatCloudError,
  removeProfileAvatarObject,
  updateUserProfile,
  uploadProfileAvatar,
} from '../lib/cloudStore';
import {
  formatBytes,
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
  onClose,
  onSaved,
}: {
  profile: ProfileRow;
  planLimit: PlanLimitRow;
  initialAvatarSignedUrl: string;
  initialSection?: 'profile' | 'referrals';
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
  const [affiliateLoading, setAffiliateLoading] = useState(true);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const referralSectionRef = useRef<HTMLElement | null>(null);

  const isProOrPrime = profile.plan === 'pro' || profile.plan === 'prime';
  const affiliateCode = profile.affiliate_code?.trim() || '';
  const referralUrl =
    affiliateCode && typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${encodeURIComponent(affiliateCode)}`
      : '';

  useEffect(() => {
    let cancelled = false;
    setAffiliateLoading(true);
    fetchAffiliateSummary(profile.id)
      .then((summary) => {
        if (!cancelled) setAffiliateSummary(summary);
      })
      .catch(() => {
        if (!cancelled) {
          setAffiliateSummary({
            totalInvitedSignups: 0,
            convertedUpgrades: 0,
            proConversions: 0,
            primeConversions: 0,
            totalCommissionInr: 0,
            referrals: [],
          });
        }
      })
      .finally(() => {
        if (!cancelled) setAffiliateLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.id]);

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
                {affiliateLoading ? '…' : formatInrAmount(affiliateSummary?.totalCommissionInr ?? 0)}
              </strong>
            </div>
          </div>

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
