import { lazy, Suspense, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import { AppShell } from './components/AppShell';
import { FeedPage } from './pages/FeedPage';
import { LoginPage } from './pages/LoginPage';

const MapPage = lazy(() => import('./pages/MapPage').then((m) => ({ default: m.MapPage })));
const ReportPage = lazy(() => import('./pages/ReportPage').then((m) => ({ default: m.ReportPage })));
const IssueDetailPage = lazy(() =>
  import('./pages/IssueDetailPage').then((m) => ({ default: m.IssueDetailPage })),
);
const AlertsPage = lazy(() => import('./pages/AlertsPage').then((m) => ({ default: m.AlertsPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));

function PageFallback() {
  return (
    <div
      className="max-w-3xl mx-auto px-4 py-12 text-center text-sm"
      style={{ color: 'var(--on-surface-variant)' }}
    >
      Loading…
    </div>
  );
}

function AppContent() {
  const { firebaseUser, loading } = useAuth();
  const location = useLocation();
  const [guestMode, setGuestMode] = useState(false);

  // Allow direct shareable links to /issue/:ticketId even while signed out
  const isPublicDeepLink = location.pathname.startsWith('/issue/');

  if (loading) {
    return <PageFallback />;
  }

  if (!firebaseUser && !guestMode && !isPublicDeepLink) {
    return <LoginPage onContinueAsGuest={() => setGuestMode(true)} />;
  }

  return (
    <DataProvider>
      <AppShell>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<FeedPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/issue/:ticketId" element={<IssueDetailPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AppShell>
    </DataProvider>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}
