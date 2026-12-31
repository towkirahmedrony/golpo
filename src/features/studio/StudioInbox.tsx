import { Outlet, useMatch } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { InboxProvider } from '../support/InboxContext';
import { InboxList } from '../support/InboxList';
import { useStudio } from './StudioContext';

/** The shared support inbox inside Studio: the list beside the open conversation. */
export function StudioInbox() {
  const { userId, role } = useStudio();
  const online = useOnlineStatus();
  const match = useMatch('/studio/inbox/c/:conversationId');
  const conversationId = match?.params.conversationId ?? null;

  return (
    <InboxProvider userId={userId} role={role}>
      <div className="flex min-h-0 flex-1 flex-col">
        {!online ? (
          <p
            role="status"
            className="flex items-center justify-center gap-2 border-b border-border bg-surface-2 px-4 py-1.5 text-center text-xs text-muted"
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
              <div className="flex h-full w-full flex-col items-center justify-center px-8 text-center">
                <p className="max-w-xs text-sm text-muted">
                  Pick a conversation to read it and reply.
                </p>
              </div>
            )}
          </main>
        </div>
      </div>
    </InboxProvider>
  );
}
