import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Bell, Camera, Home, Map, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { AdminPanelDialog } from './AdminPanelDialog';
import { IssuegramWordmark } from './IssuegramWordmark';

const TOP_LEVEL_PATHS = new Set(['/', '/map', '/report']);

export function AppShell({ children }: { children: ReactNode }) {
  const { profile, loading, canOpenAdminPanel } = useAuth();
  const { unreadCount } = useData();
  const location = useLocation();
  const [adminOpen, setAdminOpen] = useState(false);

  const isMapRoute = location.pathname === '/map';
  const isBentoRoute =
    location.pathname.startsWith('/issue/') ||
    location.pathname === '/report' ||
    location.pathname === '/profile';
  const showMobileBottomNav = TOP_LEVEL_PATHS.has(location.pathname);

  useEffect(() => {
    if (!canOpenAdminPanel) return;
    const onOpenAdmin = () => setAdminOpen(true);
    window.addEventListener('issuegram:open-admin-panel', onOpenAdmin);
    return () => window.removeEventListener('issuegram:open-admin-panel', onOpenAdmin);
  }, [canOpenAdminPanel]);

  // Matches Android's exact 3 top-level destinations: Feed, Map, Camera/Report
  const primaryTabs = [
    { to: '/', label: 'Feed', icon: Home, end: true },
    { to: '/map', label: 'Map', icon: Map, end: false },
    { to: '/report', label: 'Report', mobileLabel: 'Camera', icon: Camera, end: false },
  ];

  const initials = (profile?.displayName || 'CR')
    .split(' ')
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2);

  return (
    <div className="min-h-dvh flex flex-col md:flex-row">
      {/*
        Material 3 Adaptive Side Navigation:
        - Medium (768px–1199px): Sleek 84px Navigation Rail (icon pills + compact labels)
        - Expanded (>=1200px): Full 256px Navigation Drawer (wordmark + full labels + profile card)
      */}
      <aside
        aria-label="Primary"
        className="hidden md:flex md:flex-col md:w-[88px] xl:w-64 md:shrink-0 md:sticky md:top-0 md:h-dvh px-2.5 xl:px-3.5 py-5 justify-between transition-[width] duration-200"
        style={{
          backgroundColor: 'var(--surface-container)',
          borderInlineEnd: '1px solid var(--outline-variant)',
        }}
      >
        <div className="space-y-6">
          {/* Brand: compact monogram on Rail, full wordmark on Expanded Drawer */}
          <Link
            to="/"
            aria-label="Issuegram Home"
            className="flex items-center justify-center xl:justify-start xl:px-3 py-1"
            style={{ color: 'var(--primary)' }}
          >
            <span
              className="xl:hidden inline-flex h-11 w-11 items-center justify-center rounded-2xl text-lg font-bold tracking-tight"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
              }}
            >
              Ig
            </span>
            <IssuegramWordmark className="hidden xl:block h-7 w-auto" />
          </Link>

          {/* Primary Navigation Items */}
          <nav className="space-y-2 xl:space-y-1">
            {primaryTabs.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className="group flex flex-col xl:flex-row items-center xl:gap-3 rounded-2xl xl:rounded-full px-1 xl:px-4 py-1.5 xl:py-2.5 text-[11px] xl:text-sm font-semibold transition-colors"
                style={({ isActive }) => ({
                  backgroundColor: isActive ? 'var(--secondary-container)' : 'transparent',
                  color: isActive ? 'var(--on-secondary-container)' : 'var(--on-surface-variant)',
                })}
              >
                {({ isActive }) => (
                  <>
                    <span
                      className="inline-flex h-8 w-14 xl:h-auto xl:w-auto items-center justify-center rounded-full xl:rounded-none transition-colors"
                      style={{
                        backgroundColor: isActive ? 'var(--secondary-container)' : 'transparent',
                      }}
                    >
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    </span>
                    <span className="mt-0.5 xl:mt-0">{label}</span>
                  </>
                )}
              </NavLink>
            ))}

            <hr
              className="my-3 mx-3 border-0 h-px"
              style={{ backgroundColor: 'var(--outline-variant)', opacity: 0.45 }}
            />

            <NavLink
              to="/alerts"
              className="group flex flex-col xl:flex-row items-center xl:gap-3 rounded-2xl xl:rounded-full px-1 xl:px-4 py-1.5 xl:py-2.5 text-[11px] xl:text-sm font-medium transition-colors"
              style={({ isActive }) => ({
                backgroundColor: isActive ? 'var(--secondary-container)' : 'transparent',
                color: isActive ? 'var(--on-secondary-container)' : 'var(--on-surface-variant)',
              })}
            >
              <span className="relative inline-flex h-8 w-14 xl:h-auto xl:w-auto items-center justify-center">
                <Bell className="h-5 w-5 shrink-0" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span
                    className="absolute top-1 right-3.5 xl:-top-0.5 xl:-right-0.5 h-2.5 w-2.5 rounded-full animate-pulse-dot"
                    style={{ backgroundColor: 'var(--error)' }}
                  />
                )}
              </span>
              <span className="mt-0.5 xl:mt-0">Alerts</span>
              {unreadCount > 0 && (
                <span
                  className="hidden xl:inline-flex ms-auto rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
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

        {/* Bottom Actions: Admin + Profile */}
        <div className="space-y-2.5 flex flex-col items-center xl:items-stretch">
          {canOpenAdminPanel && (
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              aria-label="Open Admin Panel"
              title="Admin Panel"
              className="h-11 w-11 xl:w-full xl:h-auto flex items-center justify-center xl:justify-start gap-2.5 rounded-full xl:px-4 xl:py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
              }}
            >
              <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden xl:inline">Admin Panel</span>
            </button>
          )}

          {!loading && profile && (
            <Link
              to="/profile"
              aria-label={`Profile: ${profile.displayName}`}
              title={profile.displayName}
              className="flex items-center justify-center xl:justify-start gap-2.5 rounded-full xl:rounded-2xl p-1 xl:px-3 xl:py-2.5 transition-colors hover:opacity-95"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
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
              <div className="hidden xl:block min-w-0">
                <p className="text-sm font-semibold truncate">{profile.displayName}</p>
                <p className="text-xs truncate" style={{ color: 'var(--on-surface-variant)' }}>
                  {profile.isAdmin ? 'Admin' : `@${profile.username}`}
                </p>
              </div>
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main
        className={`flex-1 min-w-0 ${
          isMapRoute
            ? 'md:h-dvh md:overflow-hidden'
            : isBentoRoute
              ? 'pb-[calc(var(--bottom-nav-height)+0.75rem)] md:pb-10 lg:h-dvh lg:overflow-hidden lg:pb-0'
              : showMobileBottomNav
                ? 'pb-[calc(var(--bottom-nav-height)+0.75rem)] md:pb-10'
                : 'pb-8 md:pb-10'
        }`}
      >
        {children}
      </main>

      {/* Mobile Compact 3-Tab Bottom Navigation Bar (safe-area aware) */}
      {showMobileBottomNav && (
        <nav
          aria-label="Mobile navigation"
          className="mobile-bottom-nav md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-3 backdrop-blur-md"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--surface-container) 94%, transparent)',
            borderTop: '1px solid var(--outline-variant)',
          }}
        >
          {primaryTabs.map(({ to, label, mobileLabel, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className="flex flex-col items-center justify-center gap-0.5 py-1.5 text-xs font-medium"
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
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className={isActive ? 'font-semibold' : ''}>{mobileLabel || label}</span>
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
