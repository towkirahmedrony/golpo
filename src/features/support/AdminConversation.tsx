import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';
import { useAuth } from '../auth/AuthProvider';
import { MessageThread } from '../chat/MessageThread';
import {
  assignConversation,
  fetchProfileNames,
  setConversationStatus,
} from '../chat/services/support';
import { useInbox } from './InboxContext';
import { InternalNotes } from './InternalNotes';
import { STATUS_LABELS, StatusBadge } from './StatusBadge';
import type { ConversationStatus } from '../../types/db';

const STATUSES: ConversationStatus[] = ['open', 'pending', 'resolved'];

/** One user conversation, as the team works it: reply, assign, set status, take notes. */
export function AdminConversation() {
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId ?? '';
  const navigate = useNavigate();
  const { userId } = useAuth();
  const { toast } = useToast();
  const { conversations, roster, role, status, error, refresh, clearUnread } = useInbox();
  const [names, setNames] = useState<Record<string, string>>({});
  const [notesOpen, setNotesOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const summary = conversations.find((item) => item.id === conversationId) ?? null;

  useEffect(() => {
    setNotesOpen(false);
  }, [conversationId]);

  useEffect(() => {
    let active = true;
    fetchProfileNames()
      .then((map) => {
        if (active) setNames(map);
      })
      .catch(() => {
        // Falling back to the staff roster still labels replies correctly.
      });
    return () => {
      active = false;
    };
  }, []);

  const resolveName = useCallback(
    (id: string) =>
      names[id] ?? roster.find((member) => member.user_id === id)?.display_name ?? 'Support',
    [names, roster],
  );

  const onRead = useCallback(() => clearUnread(conversationId), [clearUnread, conversationId]);

  async function changeStatus(next: ConversationStatus) {
    if (busy) return;
    setBusy(true);
    try {
      await setConversationStatus(conversationId, next);
      await refresh();
    } catch {
      toast('The status was not changed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function changeAssignee(staffId: string | null) {
    if (busy) return;
    setBusy(true);
    try {
      await assignConversation(conversationId, staffId);
      await refresh();
    } catch {
      toast('The conversation was not assigned.', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (!userId) return null;

  if (!summary) {
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col bg-bg">
        <header className="flex items-center gap-2 border-b border-border bg-surface px-3 pt-[max(0.625rem,env(safe-area-inset-top,0px))] pb-2.5 sm:px-4">
          <Link
            to="/inbox"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink md:hidden"
            aria-label="Back to the inbox"
          >
            <ChevronLeft size={22} aria-hidden="true" />
          </Link>
          <h1 className="text-[15px] font-medium text-ink">
            {status === 'loading' ? 'Opening conversation…' : 'Conversation unavailable'}
          </h1>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          {status === 'loading' ? (
            <p className="text-sm text-muted">Loading conversation…</p>
          ) : (
            <>
              <p className="text-[15px] font-medium text-ink">This conversation is not available</p>
              <p className="max-w-xs text-sm text-muted">
                It may have been removed, or the link is wrong.
              </p>
              <Button size="sm" onClick={() => navigate('/inbox')}>
                Back to the inbox
              </Button>
              {error ? (
                <Button variant="secondary" size="sm" onClick={() => void refresh()}>
                  Load again
                </Button>
              ) : null}
            </>
          )}
        </div>
      </div>
    );
  }

  const assignedToMe = summary.assigned_staff_id === userId;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-bg">
      <header className="flex items-center gap-2 border-b border-border bg-surface px-3 pt-[max(0.625rem,env(safe-area-inset-top,0px))] pb-2.5 sm:px-4">
        <Link
          to="/inbox"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink md:hidden"
          aria-label="Back to the inbox"
        >
          <ChevronLeft size={22} aria-hidden="true" />
        </Link>

        <Avatar name={summary.user_display_name} path={summary.user_avatar_path} />
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <h1 className="min-w-0 truncate text-[15px] font-medium text-ink">
            {summary.user_display_name}
          </h1>
          <StatusBadge status={summary.status} />
        </span>

        <Button
          variant="secondary"
          size="sm"
          aria-pressed={notesOpen}
          onClick={() => setNotesOpen((open) => !open)}
        >
          Notes
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-surface px-3 py-2 sm:px-4">
        <div className="flex items-center gap-1" role="group" aria-label="Conversation status">
          {STATUSES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={summary.status === value}
              disabled={busy}
              onClick={() => void changeStatus(value)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs transition-colors duration-150 disabled:opacity-50',
                summary.status === value
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-muted hover:bg-surface-2',
              )}
            >
              {STATUS_LABELS[value]}
            </button>
          ))}
        </div>

        {role === 'admin' ? (
          <label className="flex items-center gap-2 text-xs text-muted">
            Assigned to
            <select
              value={summary.assigned_staff_id ?? ''}
              disabled={busy}
              onChange={(event) => void changeAssignee(event.target.value || null)}
              className="h-9 rounded-full border border-border bg-bg px-3 text-xs text-ink focus:border-accent"
            >
              <option value="">Unassigned</option>
              {roster.map((member) => (
                <option key={member.user_id} value={member.user_id}>
                  {member.display_name}
                </option>
              ))}
            </select>
          </label>
        ) : assignedToMe ? (
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void changeAssignee(null)}>
            Release
          </Button>
        ) : summary.assigned_staff_id ? (
          <span className="text-xs text-muted">
            Assigned to {summary.assigned_staff_name ?? 'another staff member'}
          </span>
        ) : (
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void changeAssignee(userId)}>
            Assign to me
          </Button>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        <div className={cn('flex min-w-0 flex-1 flex-col', notesOpen && 'hidden lg:flex')}>
          <MessageThread
            conversationId={conversationId}
            userId={userId}
            ownRole="staff"
            resolveName={resolveName}
            counterpartLastReadAt={null}
            emptyTitle="No messages yet"
            emptyHint="This user has not written anything yet."
            onRead={onRead}
          />
        </div>

        {notesOpen ? (
          <aside className="flex w-full min-w-0 flex-col border-l border-border lg:w-[340px]">
            <InternalNotes conversationId={conversationId} userId={userId} />
          </aside>
        ) : null}
      </div>
    </div>
  );
}
