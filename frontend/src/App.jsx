import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { FullPageSpinner } from './components/ui';
import AppShell from './components/AppShell';
import { LoginPage, RegisterPage, PendingPage, ForcePasswordPage } from './pages/AuthPages';
import DashboardPage from './pages/DashboardPage';
import ModulePage from './pages/ModulePage';
import NotificationsPage from './pages/NotificationsPage';
import AccountPage from './pages/AccountPage';

// map-heavy and admin-only pages are split into separate chunks
const PublicMapPage = lazy(() => import('./pages/PublicMapPage'));
const MapPage = lazy(() => import('./pages/MapPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const AuditPage = lazy(() => import('./pages/AuditPage'));

function RequireAuth({ children }) {
  const { session, profile, loading } = useAuth();
  if (loading) return <FullPageSpinner text="กำลังเตรียมระบบ CAMCARE..." />;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile || profile.status !== 'active') return <PendingPage />;
  if (profile.must_change_password) return <ForcePasswordPage />;
  return <DataProvider>{children}</DataProvider>;
}

function RequireRole({ admin, staff, children }) {
  const { isAdmin, isStaff } = useAuth();
  if ((admin && !isAdmin) || (staff && !isStaff)) return <Navigate to="/app" replace />;
  return children;
}

export default function App() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/" element={<PublicMapPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/app" element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route index element={<DashboardPage />} />
          <Route path="m/:module" element={<ModulePage />} />
          <Route path="m/:module/:id" element={<ModulePage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="map" element={<RequireRole staff><MapPage /></RequireRole>} />
          <Route path="reports" element={<RequireRole admin><ReportsPage /></RequireRole>} />
          <Route path="users" element={<RequireRole admin><UsersPage /></RequireRole>} />
          <Route path="audit" element={<RequireRole admin><AuditPage /></RequireRole>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
