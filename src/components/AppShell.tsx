import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Bell, Camera, Home, LogIn, Map, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { AdminPanelDialog } from './AdminPanelDialog';
import { IssuegramWordmark } from './IssuegramWordmark';

const TOP_LEVEL_PATHS = new Set(['/', '/map', '/report']);

export function AppShell({ children }: { children: ReactNode }) {
  const { profile, loading, canOpenAdminPanel, signInWithGoogle } = useAuth();
  const { unreadCount } = useData();
  const location = useLocation();
  const [adminOpen, setAdminOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const isMapRoute = location.pathname === '/map';
  const showMobileBottomNav = TOP_LEVEL_PATHS.has(location.pathname);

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

  // Matches Android's exact 3 top-level destinations: Feed, Map, Camera/Report
  const primaryTabs = [
    { to: '/', label: 'Feed', icon: Home, end: true },
    { to: '/map', label: 'Map', icon: Map, end: false },
    { to: '/report', label: 'Camera', icon: Camera, end: false },
  ];

  const initials = (profile?.displayName || 'CR')
    .split(' ')
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2);

  return (
    <div className="min-h-dvh flex flex-col md:flex-row">
      {/* Desktop Left Navigation Rail (matches Material 3 NavigationRail) */}
      <aside
        aria-label="Primary"
        className="hidden md:flex md:flex-col md:w-60 md:shrink-0 md:sticky md:top-0 md:h-dvh px-3 py-5 justify-between"
        style={{
          backgroundColor: 'var(--surface-container)',
          borderInlineEnd: '1px solid var(--outline-variant)',
        }}
      >
        <div className="space-y-6">
          <Link to="/" className="block px-3 py-1" style={{ color: 'var(--primary)' }}>
            <IssuegramWordmark className="h-7 w-auto" />
          </Link>

          <nav className="space-y-1">
            {primaryTabs.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className="flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-semibold transition-colors"
                style={({ isActive }) => ({
                  backgroundColor: isActive ? 'var(--secondary-container)' : 'transparent',
                  color: isActive ? 'var(--on-secondary-container)' : 'var(--on-surface-variant)',
                })}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </NavLink>
            ))}

            <hr
              className="my-3 mx-3 border-0 h-px"
              style={{ backgroundColor: 'var(--outline-variant)', opacity: 0.45 }}
            />

            <NavLink
              to="/alerts"
              className="flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition-colors"
              style={({ isActive }) => ({
                backgroundColor: isActive ? 'var(--secondary-container)' : 'transparent',
                color: isActive ? 'var(--on-secondary-container)' : 'var(--on-surface-variant)',
              })}
            >
              <span className="relative">
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span
                    className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full animate-pulse-dot"
                    style={{ backgroundColor: 'var(--error)' }}
                  />
                )}
              </span>
              <span>Alerts</span>
              {unreadCount > 0 && (
                <span
                  className="ms-auto rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: 'var(--error-container)',
                    color: 'var(--on-error-container)',
                  }}
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </NavLink>
          </nav>
        </div>

        <div className="space-y-2">
          {canOpenAdminPanel && (
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="w-full flex items-center gap-2.5 rounded-full px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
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
              style={{ backgroundColor: 'var(--surface-low)' }}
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
              className="w-full inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-60 cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
            >
              <LogIn className="h-4 w-4" />
              {authBusy ? 'Signing in…' : 'Sign in with Google'}
            </button>
          ) : null}
        </div>
      </aside>

      {/* Main Content */}
      <main
        className={`flex-1 min-w-0 ${
          isMapRoute ? 'md:h-dvh' : showMobileBottomNav ? 'pb-20 md:pb-8' : 'pb-6 md:pb-8'
        }`}
      >
        {children}
      </main>

      {/* Mobile 3-Tab Bottom Navigation Bar (matches Android NavigationSuiteScaffold) */}
      {showMobileBottomNav && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-3 h-16 px-2"
          style={{
            backgroundColor: 'var(--surface-container)',
            borderTop: '1px solid var(--outline-variant)',
          }}
        >
          {primaryTabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className="flex flex-col items-center justify-center gap-1 text-xs font-medium"
              style={({ isActive }) => ({
                color: isActive ? 'var(--on-surface)' : 'var(--on-surface-variant)',
              })}
            >
              {({ isActive }) => (
                <>
                  <span
                    className="inline-flex h-8 w-14 items-center justify-center rounded-full transition-colors"
                    style={{
                      backgroundColor: isActive ? 'var(--secondary-container)' : 'transparent',
                      color: isActive ? 'var(--on-secondary-container)' : 'var(--on-surface-variant)',
                    }}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className={isActive ? 'font-semibold' : ''}>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      )}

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
