import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import { AppShell } from './components/AppShell';
import { FeedPage } from './pages/FeedPage';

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

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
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
      </AuthProvider>
    </BrowserRouter>
  );
}
