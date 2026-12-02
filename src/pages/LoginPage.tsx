import { useState } from 'react';
import { MapPin, MessageSquare, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { GoogleGLogo, IssuegramWordmark } from '../components/IssuegramWordmark';

const HIGHLIGHTS = [
  { icon: MapPin, label: 'Live Map', bg: 'var(--primary-container)', fg: 'var(--on-primary-container)' },
  { icon: ShieldCheck, label: 'Status Timeline', bg: 'var(--positive-container)', fg: 'var(--on-positive-container)' },
  { icon: MessageSquare, label: 'Direct Chat', bg: 'var(--secondary-container)', fg: 'var(--on-secondary-container)' },
] as const;

export function LoginPage() {
  const { signInWithGoogle } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div
      className="min-h-dvh flex items-center justify-center relative overflow-hidden py-10"
      style={{
        backgroundColor: 'var(--surface)',
        color: 'var(--on-surface)',
        paddingInline: 'var(--page-gutter)',
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[380px] w-[380px] rounded-full blur-3xl opacity-25"
        style={{
          background:
            'radial-gradient(circle, var(--primary) 0%, var(--primary-container) 45%, transparent 72%)',
        }}
      />

      <main className="relative z-10 w-full max-w-sm sm:max-w-md flex flex-col items-center text-center space-y-8">
        <div className="space-y-3">
          <div className="flex justify-center" style={{ color: 'var(--primary)' }}>
            <IssuegramWordmark className="h-9 sm:h-10 w-auto" />
          </div>
          <p className="text-sm sm:text-base" style={{ color: 'var(--on-surface-variant)' }}>
            Report civic issues. Track real fixes.
          </p>
        </div>

        <div className="chip-row justify-center">
          {HIGHLIGHTS.map(({ icon: Icon, label, bg, fg }) => (
            <span
              key={label}
              className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <span
                className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                style={{ backgroundColor: bg, color: fg }}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              {label}
            </span>
          ))}
        </div>

        <div className="w-full space-y-3">
          {error && (
            <p
              role="alert"
              className="text-xs rounded-2xl px-3.5 py-2.5"
              style={{
                backgroundColor: 'var(--error-container)',
                color: 'var(--on-error-container)',
              }}
            >
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={signingIn}
            className="w-full h-14 rounded-full px-5 inline-flex items-center justify-center gap-3.5 text-base font-semibold shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60 cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-high)',
              color: 'var(--on-surface)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white shrink-0">
              <GoogleGLogo className="h-5 w-5" />
            </span>
            <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
          </button>
        </div>
      </main>
    </div>
  );
}
