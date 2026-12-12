import { useState, type FormEvent } from 'react';
import { signInWithGoogle } from '../lib/firebase';

interface LoginPageProps {
  onBackToExplore: () => void;
  onLoginSuccess: () => void;
}

export function LoginPage({ onBackToExplore, onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleGoogleLogin(hint?: string) {
    setErrorMsg(null);
    setLoading(true);
    try {
      await signInWithGoogle(hint);
      onLoginSuccess();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Sign-in popup was closed before completing. Please try again.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleEmailFormSubmit(e: FormEvent) {
    e.preventDefault();
    handleGoogleLogin(email);
  }

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between max-w-6xl w-full mx-auto">
        <button
          type="button"
          onClick={onBackToExplore}
          className="flex items-center gap-2 text-left whitespace-nowrap shrink-0"
        >
          <span className="w-9 h-9 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              explore
            </span>
          </span>
          <span className="text-xl font-bold text-light-on-surface">TripSim</span>
        </button>

        <button
          type="button"
          onClick={onBackToExplore}
          className="inline-flex items-center gap-1 text-sm font-semibold text-light-primary hover:underline whitespace-nowrap shrink-0"
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Explore</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <section
          aria-labelledby="login-heading"
          className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-8 shadow-sm flex flex-col gap-6"
        >
          <div className="flex flex-col items-center text-center gap-2">
            <span className="w-14 h-14 rounded-xl bg-primary-95 text-light-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl" aria-hidden="true">
                travel_explore
              </span>
            </span>
            <h1 id="login-heading" className="text-2xl font-semibold text-light-on-surface">
              Welcome to TripSim
            </h1>
            <p className="text-sm text-light-on-surface-variant">
              Sign in to save simulated itineraries, compare budgets, and access your trips across
              devices.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-3 text-xs font-medium"
            >
              {errorMsg}
            </div>
          )}

          {/* Continue with Google CTA */}
          <button
            type="button"
            disabled={loading}
            onClick={() => handleGoogleLogin()}
            className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm font-semibold hover:bg-light-surface-container-low transition-colors duration-150 shadow-sm disabled:opacity-60 whitespace-nowrap"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          <div className="flex items-center gap-2">
            <div className="h-px flex-1 bg-light-outline-variant/60" />
            <span className="text-xs font-semibold text-light-on-surface-variant">
              or sign in with email
            </span>
            <div className="h-px flex-1 bg-light-outline-variant/60" />
          </div>

          <form onSubmit={handleEmailFormSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-light-on-surface">Email address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ananya@example.com"
                disabled={loading}
                className="w-full px-4 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm placeholder:text-light-on-surface-variant/70 focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-light-primary text-light-on-primary text-sm font-semibold hover:bg-light-primary-container transition-colors duration-150 disabled:opacity-60 whitespace-nowrap"
            >
              <span>Continue with Google Account</span>
            </button>
            <p className="text-xs text-center text-light-on-surface-variant">
              Uses your Google account for secure passwordless sign-in.
            </p>
          </form>
        </section>
      </main>
    </div>
  );
}
