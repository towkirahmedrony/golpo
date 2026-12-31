import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { ToastProvider } from '../components/ui/Toast';
import { ThemeProvider } from '../hooks/useTheme';
import { isSupabaseConfigured, missingConfigMessage } from '../lib/env';
import { AuthProvider, useAuth } from '../features/auth/AuthProvider';
import { AuthPage } from '../features/auth/AuthPage';
import { SupportChat } from '../features/support/SupportChat';
import { StudioLayout } from '../features/studio/StudioLayout';
import { StudioDashboard } from '../features/studio/StudioDashboard';
import { StudioInbox } from '../features/studio/StudioInbox';
import { StudioConversation } from '../features/studio/StudioConversation';
import { StudioUsers } from '../features/studio/StudioUsers';
import { StudioTeam } from '../features/studio/StudioTeam';
import { StudioAnalytics } from '../features/studio/StudioAnalytics';
import { StudioSettings } from '../features/studio/StudioSettings';
import { AdminOnly } from '../features/studio/StudioGuard';
import { SetupScreen } from './SetupScreen';
import { FullScreenLoader } from './FullScreenLoader';
import { ErrorBoundary } from './ErrorBoundary';

function AuthRoute() {
  const { status } = useAuth();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'signed-in') return <Navigate to="/" replace />;
  return <AuthPage />;
}

/** Old inbox links keep working: /inbox/c/:id lands on the Studio thread. */
function LegacyConversationRedirect() {
  const { conversationId } = useParams<{ conversationId: string }>();
  return <Navigate to={`/studio/inbox/c/${conversationId ?? ''}`} replace />;
}

function ProtectedRoutes() {
  const { status } = useAuth();
  if (status === 'loading') return <FullScreenLoader />;
  if (status !== 'signed-in') return <Navigate to="/auth" replace />;

  return (
    <Routes>
      {/* The user's own support thread. No administration controls live here. */}
      <Route path="/" element={<SupportChat />} />

      {/* Studio: the staff side, with its own shell. */}
      <Route path="/studio" element={<StudioLayout />}>
        <Route index element={<StudioDashboard />} />
        <Route path="inbox" element={<StudioInbox />}>
          <Route path="c/:conversationId" element={<StudioConversation />} />
        </Route>
        <Route
          path="users"
          element={
            <AdminOnly>
              <StudioUsers />
            </AdminOnly>
          }
        />
        <Route
          path="team"
          element={
            <AdminOnly>
              <StudioTeam />
            </AdminOnly>
          }
        />
        <Route
          path="analytics"
          element={
            <AdminOnly>
              <StudioAnalytics />
            </AdminOnly>
          }
        />
        <Route
          path="settings"
          element={
            <AdminOnly>
              <StudioSettings />
            </AdminOnly>
          }
        />
        <Route path="*" element={<Navigate to="/studio" replace />} />
      </Route>

      {/* The old staff routes point at Studio. StudioLayout sends a non-staff
          account back to its own support thread. */}
      <Route path="/inbox" element={<Navigate to="/studio/inbox" replace />} />
      <Route path="/inbox/c/:conversationId" element={<LegacyConversationRedirect />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  if (!isSupabaseConfigured) return <SetupScreen message={missingConfigMessage} />;

  return (
    <ThemeProvider>
      <ToastProvider>
        <ErrorBoundary>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/auth" element={<AuthRoute />} />
                <Route path="/*" element={<ProtectedRoutes />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ErrorBoundary>
      </ToastProvider>
    </ThemeProvider>
  );
}
