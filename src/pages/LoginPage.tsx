import { useState } from 'react';
import { MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { GoogleGLogo, IssuegramWordmark } from '../components/IssuegramWordmark';

const FEATURES = [
  {
    icon: MapPin,
    title: 'Live Civic Map',
    desc: 'Pin local road, water, and lighting issues with real GPS precision.',
    bg: 'var(--primary-container)',
    fg: 'var(--on-primary-container)',
  },
  {
    icon: ShieldCheck,
    title: 'Verified Timeline',
    desc: 'Track transparent Open → Acknowledged → Assigned → Resolved progress.',
    bg: 'var(--positive-container)',
    fg: 'var(--on-positive-container)',
  },
  {
    icon: Sparkles,
    title: 'Real-Time Replies',
    desc: 'Message civic admins directly and get instant status notifications.',
    bg: 'var(--secondary-container)',
    fg: 'var(--on-secondary-container)',
  },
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
      {/* Ambient Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 lg:left-1/4 h-[420px] w-[420px] rounded-full blur-3xl opacity-25"
        style={{
          background:
            'radial-gradient(circle, var(--primary) 0%, var(--primary-container) 45%, transparent 72%)',
        }}
      />

      {/* Adaptive Layout: Centered single-column on phone/tablet, 2-pane hero + card on desktop */}
      <div className="relative z-10 w-full max-w-md lg:max-w-5xl grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] items-center gap-8 lg:gap-14">
        {/* Brand & Feature Highlights */}
        <div className="flex flex-col items-center lg:items-start text-center lg:text-start space-y-6">
          <div className="space-y-3">
            <div className="flex justify-center lg:justify-start" style={{ color: 'var(--primary)' }}>
              <IssuegramWordmark className="h-9 sm:h-10 w-auto" />
            </div>
            <h1
              className="font-bold tracking-tight"
              style={{ fontSize: 'clamp(1.5rem, 1.15rem + 1.5vw, 2.35rem)', lineHeight: 1.15 }}
            >
              Report civic issues. Track real fixes.
            </h1>
            <p
              className="text-sm sm:text-base max-w-md"
              style={{ color: 'var(--on-surface-variant)' }}
            >
              One shared platform connecting citizens and local administrators across Android and web.
            </p>
          </div>

          <div className="w-full max-w-sm lg:max-w-lg grid grid-cols-1 gap-3">
            {FEATURES.map(({ icon: Icon, title, desc, bg, fg }) => (
              <div
                key={title}
                className="flex items-start gap-3.5 rounded-3xl p-4 text-start"
                style={{
                  backgroundColor: 'var(--surface-low)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                <span
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: bg, color: fg }}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--on-surface-variant)' }}>
                    {desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tactile Sign-In Card */}
        <section
          aria-label="Sign in"
          className="w-full rounded-[32px] p-6 sm:p-8 space-y-6 shadow-sm"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <div className="space-y-1.5 text-center lg:text-start">
            <p
              className="text-xs font-semibold uppercase tracking-widest"
              style={{ color: 'var(--primary)' }}
            >
              Welcome
            </p>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Sign in to Issuegram</h2>
            <p className="text-sm" style={{ color: 'var(--on-surface-variant)' }}>
              Use your Google account to view local reports, submit issues, and sync with the mobile app.
            </p>
          </div>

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

          <p
            className="text-xs leading-relaxed text-center lg:text-start"
            style={{ color: 'var(--on-surface-variant)', opacity: 0.78 }}
          >
            Your civic reports help improve your neighborhood. Your account details stay protected.
          </p>
        </section>
      </div>
    </div>
  );
}
