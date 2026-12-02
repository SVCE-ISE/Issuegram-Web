import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Bell, Home, LogIn, Map, PlusCircle, Shield, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { AdminPanelDialog } from './AdminPanelDialog';

export function AppShell({ children }: { children: ReactNode }) {
  const { profile, loading, canOpenAdminPanel, signInWithGoogle } = useAuth();
  const { unreadCount } = useData();
  const location = useLocation();
  const [adminOpen, setAdminOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const isMapRoute = location.pathname === '/map';

  const handleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch {
      // Popup closed by user
    } finally {
      setAuthBusy(false);
    }
  };

  const navItems = [
    { to: '/', label: 'Feed', icon: Home, end: true },
    { to: '/map', label: 'Map', icon: Map, end: false },
    { to: '/report', label: 'Report', icon: PlusCircle, end: false },
    { to: '/alerts', label: 'Alerts', icon: Bell, badge: unreadCount, end: false },
    { to: '/profile', label: 'Profile', icon: User, end: false },
  ];

  const initials = (profile?.displayName || 'U')
    .split(' ')
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2);

  return (
    <div className="min-h-dvh flex flex-col md:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside
        aria-label="Primary"
        className="hidden md:flex md:flex-col md:w-60 md:shrink-0 md:sticky md:top-0 md:h-dvh px-3 py-5 justify-between"
        style={{
          backgroundColor: 'var(--surface-low)',
          borderInlineEnd: '1px solid var(--outline-variant)',
        }}
      >
        <div className="space-y-6">
          <Link to="/" className="flex items-center gap-2.5 px-3 py-1">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl font-bold text-sm"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
            >
              IG
            </span>
            <span className="text-lg font-bold tracking-tight">Issuegram</span>
          </Link>

          <nav className="space-y-1">
            {navItems.map(({ to, label, icon: Icon, badge, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors"
                style={({ isActive }) => ({
                  backgroundColor: isActive ? 'var(--primary-container)' : 'transparent',
                  color: isActive ? 'var(--on-primary-container)' : 'var(--on-surface-variant)',
                })}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {badge && badge > 0 ? (
                    <span
                      className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: 'var(--error)' }}
                      aria-label={`${badge} unread`}
                    />
                  ) : null}
                </span>
                <span>{label}</span>
                {badge && badge > 0 ? (
                  <span
                    className="ms-auto rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
                  >
                    {badge > 99 ? '99+' : badge}
                  </span>
                ) : null}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="space-y-2">
          {canOpenAdminPanel && (
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="w-full flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--surface-container)',
                color: 'var(--primary)',
              }}
            >
              <Shield className="h-4 w-4" />
              Admin Panel
            </button>
          )}

          {!loading && profile ? (
            <Link
              to="/profile"
              className="flex items-center gap-2.5 rounded-2xl px-3 py-2 transition-colors"
              style={{ backgroundColor: 'var(--surface-container)' }}
            >
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  className="h-9 w-9 rounded-full object-cover shrink-0"
                />
              ) : (
                <span
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold shrink-0"
                  style={{
                    backgroundColor: 'var(--primary-container)',
                    color: 'var(--on-primary-container)',
                  }}
                >
                  {initials}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{profile.displayName}</p>
                <p className="text-xs truncate" style={{ color: 'var(--on-surface-variant)' }}>
                  {profile.isAdmin ? 'Admin' : `@${profile.username}`}
                </p>
              </div>
            </Link>
          ) : !loading ? (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-60 cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
            >
              <LogIn className="h-4 w-4" />
              {authBusy ? 'Signing in…' : 'Sign in with Google'}
            </button>
          ) : null}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header
        className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--surface) 88%, transparent)',
          borderBottom: '1px solid var(--outline-variant)',
        }}
      >
        <Link to="/" className="flex items-center gap-2">
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg font-bold text-xs"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
          >
            IG
          </span>
          <span className="text-base font-bold tracking-tight">Issuegram</span>
        </Link>

        <div className="flex items-center gap-2">
          {canOpenAdminPanel && (
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              aria-label="Open Admin Management Panel"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer"
              style={{ backgroundColor: 'var(--surface-container)', color: 'var(--primary)' }}
            >
              <Shield className="h-4 w-4" />
            </button>
          )}
          {!loading && !profile && (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className={`flex-1 min-w-0 ${isMapRoute ? 'h-[calc(100dvh-3.5rem-4rem)] md:h-dvh' : 'pb-20 md:pb-8'}`}>
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-5 h-16 px-1"
        style={{
          backgroundColor: 'var(--surface-low)',
          borderTop: '1px solid var(--outline-variant)',
        }}
      >
        {navItems.map(({ to, label, icon: Icon, badge, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium"
            style={({ isActive }) => ({
              color: isActive ? 'var(--primary)' : 'var(--on-surface-variant)',
            })}
          >
            <span className="relative">
              <Icon className="h-5 w-5" />
              {badge && badge > 0 ? (
                <span
                  className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--error)' }}
                />
              ) : null}
            </span>
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {canOpenAdminPanel && (
        <AdminPanelDialog
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          defaultUid={profile?.id || ''}
        />
      )}
    </div>
  );
}
