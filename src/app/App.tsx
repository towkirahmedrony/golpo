import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../components/ui/Toast';
import { ThemeProvider } from '../hooks/useTheme';
import { isSupabaseConfigured, missingConfigMessage } from '../lib/env';
import { AuthProvider, useAuth } from '../features/auth/AuthProvider';
import { AuthPage } from '../features/auth/AuthPage';
import { SupportChat } from '../features/support/SupportChat';
import { AdminInbox } from '../features/support/AdminInbox';
import { AdminConversation } from '../features/support/AdminConversation';
import { SetupScreen } from './SetupScreen';
import { FullScreenLoader } from './FullScreenLoader';
import { ErrorBoundary } from './ErrorBoundary';

function AuthRoute() {
  const { status } = useAuth();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'signed-in') return <Navigate to="/" replace />;
  return <AuthPage />;
}

function ProtectedRoutes() {
  const { status } = useAuth();
  if (status === 'loading') return <FullScreenLoader />;
  if (status !== 'signed-in') return <Navigate to="/auth" replace />;

  return (
    <Routes>
      <Route path="/" element={<SupportChat />} />
      <Route path="/inbox" element={<AdminInbox />}>
        <Route path="c/:conversationId" element={<AdminConversation />} />
      </Route>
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
