import { useState } from 'react';
import { Outlet, useParams } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { BrandMark } from '../../components/layout/Brand';
import { Button } from '../../components/ui/Button';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { cn } from '../../lib/cn';
import { useAuth } from '../auth/AuthProvider';
import { ProfileDialog } from '../profile/ProfileDialog';
import { ConversationList } from './ConversationList';
import { ConversationsProvider } from './ConversationsContext';
import { NewConversationDialog } from './NewConversationDialog';

export function ChatLayout() {
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId ?? null;
  const { userId } = useAuth();
  const online = useOnlineStatus();
  const [profileOpen, setProfileOpen] = useState(false);
  const [newConversationOpen, setNewConversationOpen] = useState(false);

  if (!userId) return null;

  return (
    <ConversationsProvider userId={userId} activeConversationId={conversationId}>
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
            <ConversationList
              onNewConversation={() => setNewConversationOpen(true)}
              onOpenProfile={() => setProfileOpen(true)}
            />
          </aside>

          <main className={cn('min-w-0 flex-1', conversationId ? 'flex' : 'hidden md:flex')}>
            {conversationId ? (
              <Outlet />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-4 px-8 text-center">
                <BrandMark className="h-12 w-12" />
                <h1 className="text-lg font-medium text-ink">Pick a conversation</h1>
                <p className="max-w-xs text-sm text-muted">
                  Nobody is selected. Open a thread on the left, or start a new one.
                </p>
                <Button size="sm" onClick={() => setNewConversationOpen(true)}>
                  Start a conversation
                </Button>
              </div>
            )}
          </main>
        </div>
      </div>

      <NewConversationDialog open={newConversationOpen} onClose={() => setNewConversationOpen(false)} />
      <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
    </ConversationsProvider>
  );
}
