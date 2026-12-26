import { motion } from 'framer-motion';
import { FileText, RefreshCw, Shield, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export type LegalTab = 'terms' | 'privacy' | 'refund';

export function LegalModal({
  activeTab,
  onChangeTab,
  onClose,
}: {
  activeTab: LegalTab;
  onChangeTab: (tab: LegalTab) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Moments365days legal policies"
      onClick={onClose}
    >
      <motion.div
        className="modal-card legal-modal"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 18, scale: 0.98 }}
      >
        <div className="modal-head">
          <div>
            <div className="auth-brand-row">
              <BrandLogo size={22} />
            </div>
            <div className="eyebrow">
              <Shield size={12} /> LEGAL &amp; COMPLIANCE
            </div>
            <h2>
              {activeTab === 'terms'
                ? 'Terms & Conditions'
                : activeTab === 'privacy'
                  ? 'Privacy Policy'
                  : 'Cancellation & Refund Policy'}
            </h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close legal policies" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="auth-tabs legal-tabs" role="tablist" aria-label="Legal sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'terms'}
            className={activeTab === 'terms' ? 'active' : ''}
            onClick={() => onChangeTab('terms')}
          >
            <FileText size={12} /> Terms &amp; Conditions
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'privacy'}
            className={activeTab === 'privacy' ? 'active' : ''}
            onClick={() => onChangeTab('privacy')}
          >
            <Shield size={12} /> Privacy Policy
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'refund'}
            className={activeTab === 'refund' ? 'active' : ''}
            onClick={() => onChangeTab('refund')}
          >
            <RefreshCw size={12} /> Cancellation &amp; Refund
          </button>
        </div>

        <div className="legal-body">
          {activeTab === 'terms' && (
            <article className="legal-article">
              <p className="legal-updated">Effective Date: December 26, 2026 · Service: Moments365days</p>

              <h3>1. Service Overview &amp; Accounts</h3>
              <p>
                Moments365days provides digital personal yearbooks, chapter timelines, and invitation-only
                Private Groups for families, classmates, alumni, and close circles. You are responsible
                for safeguarding your login credentials, Two-Factor Authenticator (TOTP), and App Security
                PIN, as well as all content uploaded under your account.
              </p>

              <h3>2. Acceptable Use, Private Groups &amp; Anti-Spam / Anti-Phishing Policy</h3>
              <ul>
                <li>
                  Private Groups are invitation-only. Group owners and admins may moderate posts, remove
                  reported content, or block members who violate circle rules.
                </li>
                <li>
                  You agree not to post phishing links, URL shorteners disguising deceptive destinations,
                  malware or <code>.apk</code> installers, financial scams, impersonation, harassment, or
                  unlawful media.
                </li>
                <li>
                  Automated link-safety scanning disables suspicious URLs and displays protective warnings,
                  and users may report abusive messages for owner removal.
                </li>
              </ul>

              <h3>3. Business Private Groups, External Storefronts &amp; Zero-Tolerance Policy</h3>
              <ul>
                <li>
                  <strong>External Purchase Disclaimer:</strong> Prime Business Private Groups allow
                  sellers to showcase up to 15 products with prices and external website or affiliate Buy
                  links. Moments365days is not a party to transactions on external sites and does not
                  process or guarantee third-party product orders. Verify seller and product details
                  independently before paying—all external purchases are strictly at the buyer&apos;s own
                  risk.
                </li>
                <li>
                  <strong>Zero-Harmful-Products Policy:</strong> Selling, linking, or promoting harmful,
                  illegal, counterfeit, adult, or dangerous items in any Business or Social Group is
                  strictly prohibited and results in immediate permanent account termination and data
                  removal without refund.
                </li>
              </ul>

              <h3>4. Annual INR Subscriptions (Free, Pro &amp; Prime)</h3>
              <ul>
                <li>
                  <strong>Free (₹0 / year):</strong> Personal journal archive (50 MB quota), up to 5 MB per
                  file, joining invited circles, and viewing live shared moments.
                </li>
                <li>
                  <strong>Pro (₹365 / year · regular ₹730/yr):</strong> 1 GB storage, up to 15 MB per file,
                  MP4 video uploads, creating up to 5 private groups, and custom group cover banners.
                </li>
                <li>
                  <strong>Prime (₹749 / year · regular ₹1,500/yr):</strong> 10 GB storage, up to 50 MB per
                  file, MP4 video uploads, up to 25 private groups, Business Private Groups (up to 15
                  products), voice &amp; video group meetings (up to 60 minutes per call), celebration
                  memes/stickers, and AI caption suggestions.
                </li>
                <li>
                  Paid annual plans are billed in Indian Rupees (INR) via Razorpay and remain active for
                  one full year (365 days) from payment verification. Plan quotas and pricing are subject
                  to updates displayed on the Plans &amp; Storage screen prior to purchase.
                </li>
              </ul>

              <h3>5. 50% Affiliate Referral Program &amp; Payouts</h3>
              <p>
                Registered users receive a unique referral link (<code>/?ref=CODE</code>) and earn a 50%
                commission on eligible paid annual upgrades made by referred signups (₹182.50 per Pro
                upgrade and ₹374.50 per Prime upgrade). Payouts may be requested once your available
                commission reaches ₹100 via UPI or bank transfer. Self-referrals, duplicate fake
                accounts, spam distribution, and fraudulent chargebacks void referral commissions.
              </p>

              <h3>6. Intellectual Property</h3>
              <p>
                You retain full ownership of the photos, videos, documents, and stories you upload. By
                enabling a public share link or posting into a Private Group, you grant Moments365days
                permission solely to store, transform, sign, and display that media to your chosen
                audience.
              </p>
            </article>
          )}

          {activeTab === 'privacy' && (
            <article className="legal-article">
              <p className="legal-updated">Effective Date: December 26, 2026 · Service: Moments365days</p>

              <h3>1. Information We Collect</h3>
              <ul>
                <li>
                  <strong>Account &amp; Profile Data:</strong> Email address, optional mobile number for OTP
                  verification, display name, profile avatar, and optional special occasion dates (birthday,
                  anniversary, custom milestones) used for same-day group celebration alerts.
                </li>
                <li>
                  <strong>Media &amp; Story Content:</strong> Chapters, group moments, replies, and uploaded
                  attachments (photos, MP4 videos, PDFs, Office files).
                </li>
                <li>
                  <strong>Security Credentials:</strong> Optional TOTP 2FA factors managed by Supabase Auth
                  and optional 4–6 digit App Security PIN stored strictly as a salted SHA-256 hash.
                </li>
              </ul>

              <h3>2. Data Infrastructure (Supabase &amp; ImageKit)</h3>
              <ul>
                <li>
                  Authentication, relational data, and access policies are hosted on{' '}
                  <strong>Supabase</strong> (PostgreSQL + Row Level Security).
                </li>
                <li>
                  Uploaded photos, videos, and documents are stored in private media vaults on{' '}
                  <strong>ImageKit</strong> (and legacy Supabase Storage buckets) and delivered via
                  short-lived signed URLs after verifying user ownership, group membership, or explicit
                  public-share toggles.
                </li>
                <li>
                  Payments are processed by <strong>Razorpay</strong>. Moments365days never receives or
                  stores your full card number, UPI PIN, or net-banking password—only order IDs, payment
                  IDs, and HMAC verification status.
                </li>
              </ul>

              <h3>3. Isolation &amp; Sharing Controls</h3>
              <p>
                Personal yearbooks remain strictly separate from Private Groups. Inviting someone to a
                Private Group never exposes your personal yearbook chapters unless you explicitly share a
                public chapter link.
              </p>

              <h3>4. Account Deletion &amp; Contact</h3>
              <p>
                You may delete attachments, chapters, profile dates, or clear local browser drafts at any
                time. Deleted attachments are removed from both database records and ImageKit / storage
                objects. For privacy questions or account removal requests, reach out via your account
                support contact listed on the deployment portal.
              </p>
            </article>
          )}

          {activeTab === 'refund' && (
            <article className="legal-article">
              <p className="legal-updated">Effective Date: December 26, 2026 · Currency: INR (₹)</p>

              <h3>1. Digital Annual Subscription Nature</h3>
              <p>
                Moments365days Pro (₹365/year) and Prime (₹749/year) provide immediate digital access to
                expanded cloud storage quotas, video uploads, Private Groups, and live media features upon
                successful Razorpay payment verification.
              </p>

              <h3>2. Cancellation Policy</h3>
              <p>
                Our annual passes are one-year pre-paid plans (365 days) rather than surprise recurring
                auto-debits. If you choose not to continue after your active year ends, simply refrain
                from purchasing a renewal pass—no further charges will occur and your existing moments
                remain accessible subject to Free-tier storage limits.
              </p>

              <h3>3. Refund Eligibility (7-Day Window)</h3>
              <ul>
                <li>
                  <strong>Duplicate / Accidental Charges:</strong> 100% refund verified against Razorpay
                  order &amp; payment logs if a duplicate charge occurs.
                </li>
                <li>
                  <strong>First-Time Purchase Issues:</strong> If a technical issue prevents your Pro or
                  Prime quota from activating and remains unresolved, you may request a full refund within
                  7 calendar days of the transaction date by sharing your Razorpay Payment ID and
                  registered email or phone number.
                </li>
                <li>
                  <strong>Non-Refundable Cases:</strong> Accounts suspended for spam/phishing violations
                  or requests submitted after 7 days of active feature &amp; storage usage are generally
                  not eligible for partial refunds.
                </li>
              </ul>

              <h3>4. Refund Processing Timeline</h3>
              <p>
                Approved refunds are initiated back to the original payment method via Razorpay within 2
                business days and typically reflect in your bank, card, or UPI account within 5–7 working
                days depending on your issuing bank.
              </p>
            </article>
          )}
        </div>
      </motion.div>
    </div>
  );
}
