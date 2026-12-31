import { Navigate, Outlet, useMatch } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { BrandMark } from '../../components/layout/Brand';
import { FullScreenLoader } from '../../app/FullScreenLoader';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { cn } from '../../lib/cn';
import { useAuth } from '../auth/AuthProvider';
import { InboxProvider } from './InboxContext';
import { InboxList } from './InboxList';
import { useStaffRole } from './useStaffRole';

/** The shared staff inbox: a conversation list beside the open conversation. */
export function AdminInbox() {
  const { userId } = useAuth();
  const online = useOnlineStatus();
  const { role, loading } = useStaffRole(userId);
  const match = useMatch('/inbox/c/:conversationId');
  const conversationId = match?.params.conversationId ?? null;

  if (!userId) return null;
  if (loading) return <FullScreenLoader />;
  if (!role) return <Navigate to="/" replace />;

  return (
    <InboxProvider userId={userId} role={role}>
      <div className="flex h-dvh flex-col overflow-hidden">
        {!online ? (
          <p
            role="status"
            className="flex items-center justify-center gap-2 bg-surface-2 px-4 py-1.5 text-center text-xs text-muted"
          >
            <WifiOff size={14} aria-hidden="true" />
            You are offline. Golpo will catch up when you reconnect.
          </p>
        ) : null}

        <div className="flex min-h-0 flex-1">
          <aside
            className={cn(
              'min-w-0 shrink-0 flex-col border-r border-border md:flex md:w-[340px] lg:w-[360px]',
              conversationId ? 'hidden md:flex' : 'flex w-full',
            )}
          >
            <InboxList />
          </aside>

          <main className={cn('min-w-0 flex-1', conversationId ? 'flex' : 'hidden md:flex')}>
            {conversationId ? (
              <Outlet />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-8 text-center">
                <BrandMark className="h-12 w-12" />
                <h1 className="text-lg font-medium text-ink">Pick a conversation</h1>
                <p className="max-w-xs text-sm text-muted">
                  Open a thread on the left to read it and reply.
                </p>
              </div>
            )}
          </main>
        </div>
      </div>
    </InboxProvider>
  );
}
