import React, { useState } from 'react';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { Button } from './ui';

export function SetupWizard({ onComplete }: { onComplete: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [instanceName, setInstanceName] = useState('Moncer Studio');
  const [domain, setDomain] = useState(window.location.origin);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api('/api/setup/init', {
        method: 'POST',
        body: JSON.stringify({ name, email, instanceName, domain, locale: 'en' }),
      });
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[620px] rounded-[28px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 shadow-xl"
      >
        <div className="mb-6 flex items-center gap-3.5">
          <div className="grid h-11 w-11 place-items-center rounded-[14px] bg-[var(--accent-primary)] text-xl font-semibold text-white">
            R
          </div>
          <div>
            <h1 className="text-xl font-semibold">Welcome to Rencana</h1>
            <p className="text-xs text-[var(--text-secondary)]">Initial setup for Cloudflare Workers + D1 + R2</p>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-4 gap-2">
          {['1. Admin', '2. Instance', '3. Email', '4. Done'].map((st, idx) => (
            <div
              key={st}
              className={`rounded-full py-1.5 text-center text-xs font-semibold ${
                idx === 0
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
              }`}
            >
              {st}
            </div>
          ))}
        </div>

        <p className="mb-4 text-xs text-[var(--text-secondary)]">
          This setup wizard automatically locks once the first admin account is created.
        </p>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">Full name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Lukman Bagus"
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">Admin email</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@yourdomain.com"
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">Instance / Studio name</label>
              <input
                required
                value={instanceName}
                onChange={(e) => setInstanceName(e.target.value)}
                className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">Domain (Passkey RP ID)</label>
              <input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-[14px] bg-amber-50 px-4 py-3 text-xs text-amber-900">
          Emergency mode: If Resend/Brevo/SMTP isn&apos;t configured yet, future OTP codes will be logged to Cloudflare Worker Logs.
        </div>

        <div className="mt-6 flex justify-end">
          <Button type="submit" variant="primary" disabled={loading} className="px-6 py-2.5">
            {loading ? 'Initializing...' : 'Create Admin & Launch Rencana'}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function LoginFlow({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [step, setStep] = useState<'email' | 'otp' | 'passkey'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function requestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api<{ note?: string }>('/api/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setNote(res.note || '');
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api<{ shouldPromptPasskey?: boolean }>('/api/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      });
      if (res.shouldPromptPasskey && window.PublicKeyCredential) {
        setStep('passkey');
      } else {
        onAuthenticated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid code');
    } finally {
      setLoading(false);
    }
  }

  async function loginWithPasskey() {
    setError('');
    setLoading(true);
    try {
      const options = await api('/api/auth/passkey/login/options', { method: 'POST' });
      const assertion = await startAuthentication({ optionsJSON: options });
      await api('/api/auth/passkey/login/verify', {
        method: 'POST',
        body: JSON.stringify(assertion),
      });
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Passkey sign-in canceled or failed');
    } finally {
      setLoading(false);
    }
  }

  async function registerPasskeyNow() {
    setError('');
    setLoading(true);
    try {
      const options = await api('/api/auth/passkey/register/options', { method: 'POST' });
      const attResp = await startRegistration({ optionsJSON: options });
      await api('/api/auth/passkey/register/verify', {
        method: 'POST',
        body: JSON.stringify({ response: attResp, deviceName: navigator.platform || 'This Device' }),
      });
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not register passkey');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-4">
      <div className="w-full max-w-[420px] rounded-[28px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 shadow-xl">
        {step === 'email' && (
          <form onSubmit={requestOtp}>
            <div className="mx-auto mb-4 grid h-11 w-11 place-items-center rounded-[14px] bg-[var(--accent-primary)] text-xl font-semibold text-white">
              R
            </div>
            <h1 className="text-center text-2xl font-semibold">Sign in to Rencana</h1>
            <p className="mt-1 text-center text-xs text-[var(--text-secondary)]">
              Passwordless · sign in with Email OTP or Passkey
            </p>

            {error && (
              <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="mt-6">
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">Email address</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@domain.com"
                autoComplete="username webauthn"
                className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <Button type="submit" variant="primary" disabled={loading} className="mt-4 w-full py-2.5">
              <Mail className="h-4 w-4" />
              {loading ? 'Sending code...' : 'Continue with email'}
            </Button>

            <div className="my-5 flex items-center gap-3 text-xs text-[var(--text-secondary)]">
              <span className="h-px flex-1 bg-[var(--border-default)]" />
              <span>or</span>
              <span className="h-px flex-1 bg-[var(--border-default)]" />
            </div>

            <Button type="button" variant="secondary" disabled={loading} onClick={loginWithPasskey} className="w-full py-2.5">
              <KeyRound className="h-4 w-4" />
              Sign in with Passkey
            </Button>
            <p className="mt-4 text-center text-[11px] text-[var(--text-secondary)]">
              Lost your passkey? Use email OTP for account recovery.
            </p>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={verifyOtp}>
            <div className="mx-auto mb-4 grid h-11 w-11 place-items-center rounded-[14px] bg-[var(--accent-primary)] text-xl font-semibold text-white">
              R
            </div>
            <h1 className="text-center text-xl font-semibold">Enter 6-digit code</h1>
            <p className="mt-1 text-center text-xs text-[var(--text-secondary)]">We sent a code to {email}</p>
            {note && <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{note}</div>}
            {error && (
              <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <input
              required
              maxLength={6}
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="font-mono-code mt-5 w-full rounded-[14px] border-2 border-[var(--border-default)] bg-[var(--bg-surface)] py-3 text-center text-2xl font-semibold tracking-[0.5em] outline-none focus:border-[var(--accent-primary)]"
            />
            <p className="mt-2 text-center text-[11px] text-[var(--text-secondary)]">
              Tip: You can paste the full 6-digit code directly.
            </p>

            <Button type="submit" variant="primary" disabled={loading || code.length !== 6} className="mt-5 w-full py-2.5">
              {loading ? 'Verifying...' : 'Verify & Sign In'}
            </Button>
            <button
              type="button"
              onClick={() => setStep('email')}
              className="mt-4 block w-full text-center text-xs font-semibold text-[var(--accent-primary)] cursor-pointer"
            >
              Use a different email
            </button>
          </form>
        )}

        {step === 'passkey' && (
          <div className="text-center">
            <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-[18px] bg-orange-50 text-[var(--accent-primary)]">
              <ShieldCheck className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-semibold">Sign in faster with a Passkey</h1>
            <p className="mt-2 text-xs leading-5 text-[var(--text-secondary)]">
              Use Touch ID, Face ID, or your device security key for one-click sign-in without waiting for email OTP codes.
            </p>
            {error && (
              <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}
            <Button variant="primary" disabled={loading} onClick={registerPasskeyNow} className="mt-6 w-full py-2.5">
              <KeyRound className="h-4 w-4" />
              Create Passkey Now
            </Button>
            <Button variant="ghost" onClick={onAuthenticated} className="mt-2 w-full">
              Skip for now
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
