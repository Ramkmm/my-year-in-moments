import { motion } from 'framer-motion';
import { Check, Crown, Lock, Sparkles, X } from 'lucide-react';
import { formatBytes, type PlanLimitRow, type PlanTier, type ProfileRow } from '../types/journal';

export function PlansModal({
  profile,
  planLimits,
  onClose,
}: {
  profile: ProfileRow | null;
  planLimits: Record<PlanTier, PlanLimitRow>;
  onClose: () => void;
}) {
  const tiers: {
    tier: PlanTier;
    title: string;
    subtitle: string;
    badge?: string;
  }[] = [
    {
      tier: 'free',
      title: 'Free',
      subtitle: 'For personal journals and viewing shared group moments.',
    },
    {
      tier: 'pro',
      title: 'Pro',
      subtitle: 'Create private groups, customize banners, and grow your archive.',
      badge: 'POPULAR',
    },
    {
      tier: 'prime',
      title: 'Prime',
      subtitle: 'Full circle experience with live calls, memes, and AI writing help.',
      badge: 'ALL FEATURES',
    },
  ];

  const activeTier = profile?.plan ?? 'free';
  const currentLimit = planLimits[activeTier];
  const usagePct = profile
    ? Math.min(
        100,
        Math.round((profile.storage_used_bytes / Math.max(1, currentLimit.storage_limit_bytes)) * 100)
      )
    : 0;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Plans and storage" onClick={onClose}>
      <motion.div
        className="modal-card plans-modal"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 18, scale: 0.98 }}
      >
        <div className="modal-head">
          <div>
            <div className="eyebrow">
              <Crown size={12} /> PLANS &amp; STORAGE
            </div>
            <h2>Choose the orbit that fits your memories</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close plans modal" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {profile ? (
          <div className="plans-current-strip">
            <div>
              <strong>
                Current plan: {profile.plan.toUpperCase()} (₹{currentLimit.yearly_price_inr} / yr)
              </strong>
              <span>
                Storage used: {formatBytes(profile.storage_used_bytes)} of{' '}
                {formatBytes(currentLimit.storage_limit_bytes)} ({usagePct}%)
              </span>
            </div>
            <div className="plans-usage-track" aria-hidden="true">
              <div className="plans-usage-fill" style={{ width: `${usagePct}%` }} />
            </div>
          </div>
        ) : (
          <div className="plans-current-strip">
            <div>
              <strong>Start free, upgrade anytime as your memories grow.</strong>
              <span>Compare annual storage &amp; Private Circle features below.</span>
            </div>
          </div>
        )}

        <div className="plans-grid">
          {tiers.map(({ tier, title, subtitle, badge }) => {
            const lim = planLimits[tier];
            const isCurrent = Boolean(profile && profile.plan === tier);

            const featureRows: { label: string; enabled: boolean }[] = [
              {
                label: `${formatBytes(lim.storage_limit_bytes)} private cloud storage`,
                enabled: true,
              },
              {
                label: `Up to ${formatBytes(lim.max_file_size_bytes)} per uploaded file`,
                enabled: true,
              },
              {
                label: 'Video (MP4) uploads in chapters & circles',
                enabled: lim.can_upload_videos,
              },
              {
                label: !lim.can_create_groups
                  ? 'Join invited private groups (creating groups locked)'
                  : lim.max_private_groups < 0
                    ? 'Create unlimited private groups'
                    : `Create up to ${lim.max_private_groups} private groups`,
                enabled: lim.can_create_groups,
              },
              {
                label: 'Custom group cover banners',
                enabled: lim.can_set_group_banner,
              },
              {
                label: 'Same-day group celebration alerts',
                enabled: true,
              },
              {
                label: 'Voice & Video group meetings',
                enabled: lim.can_host_group_meetings,
              },
              {
                label: 'Curated Memes & celebration PNG cards',
                enabled: lim.can_use_group_memes,
              },
              {
                label: 'AI caption, story & wish suggestions',
                enabled: lim.can_use_ai_suggestions,
              },
            ];

            return (
              <section
                key={tier}
                className={`plan-tier-card ${isCurrent ? 'plan-tier-current' : ''} ${
                  tier === 'prime' ? 'plan-tier-prime' : ''
                }`}
              >
                <div className="plan-tier-top">
                  <div className="plan-tier-heading">
                    <h3>{title}</h3>
                    {badge && <span className="plan-tier-badge">{badge}</span>}
                  </div>
                  {isCurrent && <span className="plan-current-pill">Active plan</span>}
                </div>

                <div className="plan-price-line">
                  {lim.original_yearly_price_inr > lim.yearly_price_inr && (
                    <del className="plan-price-original">
                      ₹{lim.original_yearly_price_inr.toLocaleString('en-IN')}/yr
                    </del>
                  )}
                  <strong>₹{lim.yearly_price_inr.toLocaleString('en-IN')}</strong>
                  <span>/ yr</span>
                  {lim.original_yearly_price_inr > lim.yearly_price_inr && (
                    <em className="plan-discount-pill">
                      {Math.round((1 - lim.yearly_price_inr / lim.original_yearly_price_inr) * 100)}% OFF
                    </em>
                  )}
                </div>
                <p className="plan-tier-sub">{subtitle}</p>

                <ul className="plan-feature-list">
                  {featureRows.map((row) => (
                    <li key={row.label} className={row.enabled ? 'enabled' : 'locked'}>
                      {row.enabled ? <Check size={13} /> : <Lock size={12} />}
                      <span>{row.label}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <p className="plans-footnote">
          <Sparkles size={13} />
          <span>
            Pricing, storage quotas, and tier perks are loaded live from your account settings and can be
            updated as storage needs grow.
          </span>
        </p>
      </motion.div>
    </div>
  );
}
