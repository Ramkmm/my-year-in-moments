import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Lock, Mail, Sparkles, User, X } from 'lucide-react';
import { requireSupabase } from '../lib/supabase';
import { BrandLogo } from './BrandLogo';

export function AuthModal({
  initialMode,
  onClose,
  onSuccess,
}: {
  initialMode: 'login' | 'signup';
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const submit = async (e: FormEvent) => {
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
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: displayName.trim() || email.trim().split('@')[0],
            },
          },
        });
        if (signUpErr) throw signUpErr;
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
        onSuccess('Signed in to Moments365days.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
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
        aria-label={mode === 'login' ? 'Log in' : 'Create account'}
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
              <Sparkles size={12} /> {mode === 'login' ? 'WELCOME BACK' : 'CREATE YOUR ORBIT'}
            </div>
            <h2>{mode === 'login' ? 'Log in to Moments365days.' : 'Sign up for free.'}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close auth dialog">
            <X size={17} />
          </button>
        </div>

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

        <form className="modal-form" onSubmit={(e) => void submit(e)}>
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
      </motion.div>
    </motion.div>
  );
}
