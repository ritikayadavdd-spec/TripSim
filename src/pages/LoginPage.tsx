import { useState, type FormEvent } from 'react';
import {
  loginWithPassword,
  registerWithPassword,
  type AuthUser,
} from '../lib/authApi';

interface LoginPageProps {
  onBackToExplore: () => void;
  onLoginSuccess: (user: AuthUser) => void;
}

export function LoginPage({ onBackToExplore, onLoginSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function switchMode(next: 'login' | 'register') {
    setMode(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedUsername = username.trim();
    if (trimmedUsername.length < 3) {
      setError('Username or email must be at least 3 characters.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const user =
        mode === 'register'
          ? await registerWithPassword({
              username: trimmedUsername,
              password,
              displayName: displayName.trim() || undefined,
            })
          : await loginWithPassword({
              username: trimmedUsername,
              password,
            });
      onLoginSuccess(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToExplore}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-light-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Explore</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                explore
              </span>
            </span>
            <span className="text-base font-bold text-light-on-surface">TripSim</span>
          </div>
        </div>

        <section
          aria-labelledby="auth-card-title"
          className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col gap-6"
        >
          <div className="flex flex-col gap-1">
            <h1
              id="auth-card-title"
              className="text-2xl font-bold text-light-on-surface tracking-tight"
            >
              {mode === 'login' ? 'Sign in to TripSim' : 'Create your account'}
            </h1>
            <p className="text-sm text-light-on-surface-variant">
              {mode === 'login'
                ? 'Enter your username or email and password to access your saved trips.'
                : 'Create an account to save custom AI trip plans and manage your itineraries.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-light-surface-container-low border border-light-outline-variant/60"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'login'
                  ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'register'
                  ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-light-error-container text-light-on-error-container px-4 py-3 text-xs sm:text-sm font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {mode === 'register' && (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-light-on-surface">
                  Display Name (Optional)
                </span>
                <input
                  type="text"
                  maxLength={60}
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Aarav Sharma"
                  className="px-3.5 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-sm text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>
            )}

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-light-on-surface">
                Username or Email
              </span>
              <input
                type="text"
                required
                minLength={3}
                maxLength={80}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g., traveller_aarav or name@example.com"
                className="px-3.5 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-sm text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-light-on-surface">Password</span>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full pl-3.5 pr-11 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-sm text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 p-1 text-light-on-surface-variant hover:text-light-on-surface rounded"
                >
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </label>

            {mode === 'register' && (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-light-on-surface">
                  Confirm Password
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="px-3.5 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-sm text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-light-primary text-light-on-primary text-sm font-semibold hover:bg-light-primary-container transition-colors disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                {mode === 'login' ? 'login' : 'person_add'}
              </span>
              <span>
                {submitting
                  ? mode === 'login'
                    ? 'Signing In...'
                    : 'Creating Account...'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
              </span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
