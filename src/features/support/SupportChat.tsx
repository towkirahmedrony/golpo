import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { BrandMark } from '../../components/layout/Brand';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useAuth } from '../auth/AuthProvider';
import { FullScreenLoader } from '../../app/FullScreenLoader';
import { ProfileDialog } from '../profile/ProfileDialog';
import { MessageThread } from '../chat/MessageThread';
import { StatusBadge } from './StatusBadge';
import { useMyConversation } from './useMyConversation';
import { useStaffRole } from './useStaffRole';

/** The user's side of Golpo: one support thread, nothing else. */
export function SupportChat() {
  const { userId, profile } = useAuth();
  const online = useOnlineStatus();
  const { role, loading: roleLoading } = useStaffRole(userId);
  const { conversation, status, reload, clearUnread } = useMyConversation(
    role ? null : (userId ?? null),
  );
  const [profileOpen, setProfileOpen] = useState(false);

  if (!userId) return null;
  if (roleLoading) return <FullScreenLoader />;
  if (role) return <Navigate to="/studio" replace />;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg">
      {!online ? (
        <p
          role="status"
          className="flex items-center justify-center gap-2 bg-surface-2 px-4 py-1.5 text-center text-xs text-muted"
        >
          <WifiOff size={14} aria-hidden="true" />
          You are offline. Golpo will catch up when you reconnect.
        </p>
      ) : null}

      <header className="flex items-center gap-3 border-b border-border bg-surface px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-3">
        <BrandMark className="h-8 w-8" />
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <h1 className="truncate text-[15px] font-medium text-ink">Golpo support</h1>
          {conversation ? <StatusBadge status={conversation.status} /> : null}
        </span>
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          aria-label="Open your profile"
          className="rounded-full transition-opacity duration-150 hover:opacity-80"
        >
          <Avatar name={profile?.display_name ?? '?'} path={profile?.avatar_path ?? null} size="md" />
        </button>
      </header>

      {status === 'loading' ? (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-sm text-muted">Opening support chat…</p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[15px] font-medium text-ink">Your support chat could not load</p>
          <Button variant="secondary" size="sm" onClick={reload}>
            Try again
          </Button>
        </div>
      ) : null}

      {status === 'ready' && conversation ? (
        <MessageThread
          conversationId={conversation.id}
          userId={userId}
          ownRole="user"
          resolveName={() => 'Golpo support'}
          counterpartLastReadAt={conversation.staff_last_read_at}
          emptyTitle="No messages yet"
          emptyHint="Tell us what you need below."
          onRead={clearUnread}
        />
      ) : null}

      <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
    </div>
  );
}
