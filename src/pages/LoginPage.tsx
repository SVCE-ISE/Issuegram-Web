import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { GoogleGLogo, IssuegramWordmark } from '../components/IssuegramWordmark';
import loginAnimationData from '../assets/woman_tracking_on_phone.json';

function LoginLottie() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    let destroyFn: (() => void) | null = null;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    import('lottie-web/build/player/lottie_light').then(({ default: lottie }) => {
      if (cancelled || !containerRef.current) return;
      const anim = lottie.loadAnimation({
        container: containerRef.current,
        renderer: 'svg',
        loop: !prefersReduced,
        autoplay: !prefersReduced,
        animationData: loginAnimationData,
      });
      if (prefersReduced) {
        anim.goToAndStop(60, true);
      }
      destroyFn = () => anim.destroy();
    });

    return () => {
      cancelled = true;
      destroyFn?.();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="relative z-10 w-full h-full"
    />
  );
}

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
      className="min-h-dvh flex flex-col items-center justify-between relative overflow-hidden py-8 sm:py-10"
      style={{
        backgroundColor: 'var(--surface)',
        color: 'var(--on-surface)',
        paddingInline: 'var(--page-gutter)',
      }}
    >
      {/* Top: Wordmark + Tagline (matching Android LoginScreen) */}
      <header className="relative z-10 flex flex-col items-center text-center pt-2 space-y-2.5">
        <div style={{ color: 'var(--on-surface)' }}>
          <IssuegramWordmark className="h-9 sm:h-10 w-auto" />
        </div>
        <p className="text-xs sm:text-sm" style={{ color: 'var(--on-surface-variant)' }}>
          Report civic issues. Track real fixes.
        </p>
      </header>

      {/* Center: Radial Primary Glow + Android Lottie Illustration */}
      <div className="relative flex-1 w-full max-w-[320px] sm:max-w-[380px] lg:max-w-[420px] my-4 flex items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-[280px] h-[280px] sm:w-[340px] sm:h-[340px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, color-mix(in srgb, var(--primary) 18%, transparent) 0%, color-mix(in srgb, var(--primary) 6%, transparent) 52%, transparent 74%)',
          }}
        />
        <div className="w-full aspect-square max-h-[52dvh]">
          <LoginLottie />
        </div>
      </div>

      {/* Bottom: Google Sign-In Pill Button */}
      <div className="relative z-10 w-full max-w-sm space-y-3 text-center pb-2">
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
          className="w-full h-[54px] rounded-full px-5 inline-flex items-center justify-center gap-3.5 text-base font-semibold shadow-sm transition-transform active:scale-[0.97] disabled:opacity-60 cursor-pointer"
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
    </div>
  );
}
