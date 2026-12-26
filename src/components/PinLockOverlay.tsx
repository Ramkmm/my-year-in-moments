import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Delete, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { verifySecurityPinHash } from '../lib/cloudStore';

export function PinLockOverlay({
  userDisplayName,
  pinHash,
  onUnlock,
  onSignOut,
}: {
  userDisplayName: string;
  pinHash: string;
  onUnlock: () => void;
  onSignOut: () => void;
}) {
  const [entered, setEntered] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const tryVerify = useCallback(
    async (candidate: string) => {
      if (candidate.length < 4 || candidate.length > 6 || checking) return;
      setChecking(true);
      setError('');
      try {
        const ok = await verifySecurityPinHash(candidate, pinHash);
        if (ok) {
          onUnlock();
        } else {
          setError('Incorrect Security PIN. Please try again.');
          setEntered('');
        }
      } catch {
        setError('Could not verify PIN. Please try again.');
      } finally {
        setChecking(false);
      }
    },
    [checking, onUnlock, pinHash]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (checking) return;
      setError('');
      setEntered((prev) => {
        if (prev.length >= 6) return prev;
        return `${prev}${digit}`;
      });
    },
    [checking]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setEntered((prev) => prev.slice(0, -1));
        setError('');
      } else if (e.key === 'Enter' && entered.length >= 4) {
        e.preventDefault();
        void tryVerify(entered);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, entered, tryVerify]);

  const dotsCount = Math.max(4, Math.min(6, entered.length || 4));

  return (
    <div
      className="pin-lock-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Security PIN lock screen"
    >
      <motion.div
        className="pin-lock-card"
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
      >
        <div className="pin-lock-brand">
          <BrandLogo size={24} />
        </div>
        <div className="pin-lock-icon-badge">
          <Lock size={22} />
        </div>
        <h2>Vault Locked</h2>
        <p className="pin-lock-sub">
          Enter your 4–6 digit Security PIN to unlock <strong>{userDisplayName}</strong>
        </p>

        <div className="pin-dots-row" aria-label={`${entered.length} digits entered`}>
          {Array.from({ length: Math.max(dotsCount, entered.length) }).map((_, idx) => (
            <span
              key={idx}
              className={`pin-dot ${idx < entered.length ? 'filled' : ''}`}
            />
          ))}
        </div>

        {error && (
          <p className="editor-error pin-lock-err" role="alert">
            {error}
          </p>
        )}

        <div className="pin-keypad" role="group" aria-label="PIN keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              className="pin-key-btn"
              disabled={checking}
              onClick={() => appendDigit(digit)}
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            className="pin-key-btn pin-key-util"
            disabled={checking || entered.length === 0}
            onClick={() => {
              setEntered('');
              setError('');
            }}
          >
            Clear
          </button>
          <button
            type="button"
            className="pin-key-btn"
            disabled={checking}
            onClick={() => appendDigit('0')}
          >
            0
          </button>
          <button
            type="button"
            className="pin-key-btn pin-key-util"
            disabled={checking || entered.length === 0}
            aria-label="Delete last digit"
            onClick={() => {
              setEntered((prev) => prev.slice(0, -1));
              setError('');
            }}
          >
            <Delete size={16} />
          </button>
        </div>

        <button
          type="button"
          className="button button-dark modal-submit"
          disabled={checking || entered.length < 4}
          onClick={() => void tryVerify(entered)}
        >
          <ShieldCheck size={15} /> {checking ? 'Verifying...' : 'Unlock Vault'}
        </button>

        <button type="button" className="pin-signout-link" onClick={onSignOut}>
          <LogOut size={12} /> Log out and switch account
        </button>
      </motion.div>
    </div>
  );
}
