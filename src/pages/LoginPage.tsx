import { useState } from 'react';
import { MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { GoogleGLogo, IssuegramWordmark } from '../components/IssuegramWordmark';

interface LoginPageProps {
  onContinueAsGuest: () => void;
}

export function LoginPage({ onContinueAsGuest }: LoginPageProps) {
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
      className="min-h-dvh flex flex-col items-center justify-between px-6 py-10 relative overflow-hidden"
      style={{ backgroundColor: 'var(--surface)', color: 'var(--on-surface)' }}
    >
      {/* Top Wordmark + Tagline (matching Android LoginScreen) */}
      <div className="flex flex-col items-center text-center pt-4 z-10">
        <IssuegramWordmark className="h-9 w-auto" />
        <p className="text-sm mt-2.5" style={{ color: 'var(--on-surface-variant)' }}>
          Report civic issues. Track real fixes.
        </p>
      </div>

      {/* Center Subtle Radial Glow + Clean Civic Visual */}
      <div className="relative flex items-center justify-center my-8 w-full max-w-xs aspect-square">
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full blur-2xl opacity-30"
          style={{
            background:
              'radial-gradient(circle, var(--primary) 0%, var(--primary-container) 45%, transparent 72%)',
          }}
        />
        <div
          className="relative z-10 w-60 rounded-3xl p-5 space-y-3.5 shadow-lg"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-9 w-9 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
              }}
            >
              <MapPin className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold">Live Civic Map</p>
              <p className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>
                Pin & verify local issues
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-9 w-9 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--positive-container)',
                color: 'var(--on-positive-container)',
              }}
            >
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold">Verified Timeline</p>
              <p className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>
                Open → Resolved progress
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-9 w-9 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--secondary-container)',
                color: 'var(--on-secondary-container)',
              }}
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold">Real-Time Replies</p>
              <p className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>
                Direct updates with admins
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Sign-In Action */}
      <div className="w-full max-w-sm space-y-3.5 text-center z-10">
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
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white">
            <GoogleGLogo className="h-5 w-5" />
          </span>
          <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
        </button>

        <button
          type="button"
          onClick={onContinueAsGuest}
          className="text-xs font-medium hover:underline cursor-pointer"
          style={{ color: 'var(--primary)' }}
        >
          Browse public feed without signing in
        </button>

        <p
          className="text-[11px] leading-relaxed px-4"
          style={{ color: 'var(--on-surface-variant)', opacity: 0.72 }}
        >
          Your reports are public. Your identity stays anonymous.
        </p>
      </div>
    </div>
  );
}
