import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { BrandLogo } from './BrandLogo';

type AuthMode = 'signin' | 'signup' | 'reset';

export function AuthView() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter your email address.');
      return;
    }
    if (mode !== 'reset' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (err) throw err;
      } else if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });
        if (err) throw err;
        if (!data.session) {
          setNotice('Account created. Check your inbox to confirm your email, then sign in.');
          setMode('signin');
        }
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(trimmedEmail);
        if (err) throw err;
        setNotice('Password reset instructions have been sent to your email.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
      <div className="hidden lg:flex lg:col-span-6 bg-white border-r border-slate-200 flex-col justify-between p-12 xl:p-16">
        <div className="flex items-center gap-2.5">
          <BrandLogo size="md" decorative />
          <span className="text-lg font-bold tracking-tight text-slate-900">ShopSteward</span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
            One quiet ledger for every customer call.
          </h1>
          <p className="text-sm leading-6 text-slate-600">
            Log +91 numbers and categories manually, track last calls and follow-up dates, record
            advances in INR, keep timestamped notes, and launch pre-filled WhatsApp messages in one
            click.
          </p>
          <dl className="grid grid-cols-2 gap-6 border-t border-slate-200 pt-6">
            <div>
              <dt className="text-xs font-medium text-slate-500">Default region</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 tabular-nums">+91 · INR (₹)</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Storage</dt>
              <dd className="mt-1 text-sm text-slate-900">Private Supabase account</dd>
            </div>
          </dl>
        </div>

        <p className="text-xs text-slate-500">ShopSteward CRM</p>
      </div>

      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-md p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <div className="lg:hidden flex items-center gap-2.5 mb-4">
              <BrandLogo size="md" decorative />
              <span className="text-base font-bold tracking-tight text-slate-900">ShopSteward</span>
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              {mode === 'signin'
                ? 'Sign in'
                : mode === 'signup'
                  ? 'Create account'
                  : 'Reset password'}
            </h2>
            <p className="text-sm text-slate-600">
              {mode === 'signin'
                ? 'Access your ShopSteward customer ledger.'
                : mode === 'signup'
                  ? 'Set up your private CRM login.'
                  : 'We will email you a password reset link.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3 py-2.5 text-xs leading-5 text-red-800 bg-red-50 border border-red-200 rounded-md"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="px-3 py-2.5 text-xs leading-5 text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md"
            >
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@shopsteward.in"
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15"
              />
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setNotice(null);
                      }}
                      className="text-xs text-slate-600 hover:text-slate-900"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-10 px-4 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign in'
                  : mode === 'signup'
                    ? 'Create account'
                    : 'Send reset link'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            {mode === 'signin' ? (
              <>
                <span>First time here?</span>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                    setNotice(null);
                  }}
                  className="font-medium text-emerald-900 hover:text-emerald-950"
                >
                  Create account
                </button>
              </>
            ) : (
              <>
                <span>Already have an account?</span>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                    setNotice(null);
                  }}
                  className="font-medium text-emerald-900 hover:text-emerald-950"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
