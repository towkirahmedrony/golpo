import { useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { ConversationListSkeleton } from '../../components/ui/Skeleton';
import { cn } from '../../lib/cn';
import { formatListStamp } from '../../lib/time';
import { useAuth } from '../auth/AuthProvider';
import { useInbox } from './InboxContext';
import { StatusBadge } from './StatusBadge';
import type { ConversationStatus } from '../../types/db';

type StatusFilter = 'all' | ConversationStatus;
type AssignFilter = 'any' | 'unassigned' | 'mine';

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'pending', label: 'Pending' },
  { value: 'resolved', label: 'Resolved' },
];

function previewFor(
  item: {
    last_message_body: string | null;
    last_message_attachment_count: number;
    last_message_sender_id: string | null;
  },
  mine: boolean,
): string {
  if (item.last_message_body) return `${mine ? 'You: ' : ''}${item.last_message_body}`;
  if (item.last_message_attachment_count > 0) return `${mine ? 'You: ' : ''}Attachment`;
  return 'No messages yet';
}

/** The staff inbox list: every user conversation, filtered and searchable. */
export function InboxList() {
  const { conversations, role, status, error, refresh } = useInbox();
  const { userId } = useAuth();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [assignFilter, setAssignFilter] = useState<AssignFilter>('any');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return conversations.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (assignFilter === 'unassigned' && item.assigned_staff_id) return false;
      if (assignFilter === 'mine' && item.assigned_staff_id !== userId) return false;
      if (!needle) return true;
      return (
        item.user_display_name.toLowerCase().includes(needle) ||
        (item.last_message_body ?? '').toLowerCase().includes(needle)
      );
    });
  }, [conversations, query, statusFilter, assignFilter, userId]);

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-surface">
      <header className="flex items-center justify-between gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-3">
        <h1 className="text-[15px] font-medium text-ink">Support inbox</h1>
        <span className="text-xs text-muted">
          {role === 'admin' ? 'Admin' : 'Moderator'}
        </span>
      </header>

      <div className="px-4">
        <label className="relative block">
          <span className="sr-only">Search conversations by name or message</span>
          <Search
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
            className="h-10 w-full rounded-xl border border-border bg-bg pr-3 pl-9 text-base text-ink placeholder:text-muted/70 focus:border-accent"
          />
        </label>
      </div>

      <div className="scroll-thin flex gap-1.5 overflow-x-auto px-4 py-2.5">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            onClick={() => setStatusFilter(filter.value)}
            aria-pressed={statusFilter === filter.value}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1 text-xs transition-colors duration-150',
              statusFilter === filter.value
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border text-muted hover:bg-surface-2',
            )}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {role === 'admin' ? (
        <div className="flex gap-1.5 px-4 pb-2">
          {(
            [
              { value: 'any', label: 'Anyone' },
              { value: 'unassigned', label: 'Unassigned' },
              { value: 'mine', label: 'Assigned to me' },
            ] as { value: AssignFilter; label: string }[]
          ).map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setAssignFilter(filter.value)}
              aria-pressed={assignFilter === filter.value}
              className={cn(
                'shrink-0 rounded-full border px-3 py-1 text-xs transition-colors duration-150',
                assignFilter === filter.value
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-muted hover:bg-surface-2',
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>
      ) : null}

      <nav className="scroll-thin flex-1 overflow-y-auto px-2 pb-4" aria-label="Conversations">
        {status === 'loading' ? <ConversationListSkeleton /> : null}

        {status === 'error' ? (
          <div className="mx-2 mt-4 rounded-2xl border border-border px-4 py-6 text-center">
            <p className="text-sm text-ink">{error}</p>
            <div className="mt-3 flex justify-center">
              <Button variant="secondary" size="sm" onClick={() => void refresh()}>
                Try again
              </Button>
            </div>
          </div>
        ) : null}

        {status === 'ready' && conversations.length === 0 ? (
          <p className="mt-6 px-4 text-center text-sm text-muted">
            No one has written in yet.
          </p>
        ) : null}

        {status === 'ready' && conversations.length > 0 && visible.length === 0 ? (
          <p className="mt-6 px-4 text-center text-sm text-muted">
            Nothing matches these filters.
          </p>
        ) : null}

        <ul className="flex flex-col">
          {visible.map((item) => {
            const mine = item.last_message_sender_id === userId;
            return (
              <li key={item.id}>
                <NavLink
                  to={`/inbox/c/${item.id}`}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors duration-150',
                      isActive ? 'bg-accent-soft' : 'hover:bg-surface-2',
                    )
                  }
                >
                  <Avatar name={item.user_display_name} path={item.user_avatar_path} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">
                        {item.user_display_name}
                      </span>
                      <StatusBadge status={item.status} />
                      {item.last_message_at ? (
                        <span className="shrink-0 text-xs text-muted">
                          {formatListStamp(item.last_message_at)}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm text-muted">{previewFor(item, mine)}</span>
                      {item.unread_count > 0 ? (
                        <span
                          className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[11px] leading-none font-semibold text-accent-ink"
                          aria-label={`${item.unread_count} unread`}
                        >
                          {item.unread_count > 99 ? '99+' : item.unread_count}
                        </span>
                      ) : null}
                    </span>
                    {item.assigned_staff_name ? (
                      <span className="truncate text-xs text-muted">
                        Assigned to {item.assigned_staff_name}
                      </span>
                    ) : null}
                  </span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
