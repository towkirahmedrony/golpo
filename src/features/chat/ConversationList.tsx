import { useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { ConversationListSkeleton } from '../../components/ui/Skeleton';
import { BrandMark, BrandWordmark } from '../../components/layout/Brand';
import { cn } from '../../lib/cn';
import { formatListStamp } from '../../lib/time';
import { useAuth } from '../auth/AuthProvider';
import { useConversationsContext } from './ConversationsContext';

type Props = {
  onNewConversation: () => void;
  onOpenProfile: () => void;
};

export function ConversationList({ onNewConversation, onOpenProfile }: Props) {
  const { conversations, status, error, refresh } = useConversationsContext();
  const { profile, userId } = useAuth();
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return conversations;
    return conversations.filter(
      (item) =>
        item.other_display_name.toLowerCase().includes(needle) ||
        (item.last_message_body ?? '').toLowerCase().includes(needle),
    );
  }, [conversations, query]);

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-surface">
      <header className="flex items-center justify-between gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-3">
        <span className="flex items-center gap-2.5">
          <BrandMark className="h-8 w-8" />
          <BrandWordmark />
        </span>
        <span className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Start a conversation" onClick={onNewConversation}>
            <Plus size={20} aria-hidden="true" />
          </Button>
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Open your profile"
            className="rounded-full transition-opacity duration-150 hover:opacity-80"
          >
            <Avatar name={profile?.display_name ?? '?'} path={profile?.avatar_path ?? null} size="md" />
          </button>
        </span>
      </header>

      <div className="px-4 pb-2">
        <label className="relative block">
          <span className="sr-only">Search conversations</span>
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
          <div className="mx-2 mt-6 flex flex-col items-center gap-3 px-4 text-center">
            <p className="text-[15px] font-medium text-ink">No conversations yet</p>
            <p className="text-sm text-muted">Start one with someone in your Golpo circle.</p>
            <Button size="sm" onClick={onNewConversation}>
              Start a conversation
            </Button>
          </div>
        ) : null}

        {status === 'ready' && conversations.length > 0 && visible.length === 0 ? (
          <p className="mt-6 px-4 text-center text-sm text-muted">No conversation matches “{query.trim()}”.</p>
        ) : null}

        <ul className="flex flex-col">
          {visible.map((item) => {
            const mine = item.last_message_sender_id === userId;
            const preview = item.last_message_body
              ? `${mine ? 'You: ' : ''}${item.last_message_body}`
              : item.last_message_attachment_count > 0
                ? `${mine ? 'You: ' : ''}Attachment`
                : 'No messages yet';

            return (
              <li key={item.id}>
                <NavLink
                  to={`/c/${item.id}`}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors duration-150',
                      isActive ? 'bg-accent-soft' : 'hover:bg-surface-2',
                    )
                  }
                >
                  <Avatar name={item.other_display_name} path={item.other_avatar_path} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[15px] font-medium text-ink">
                        {item.other_display_name}
                      </span>
                      {item.last_message_at ? (
                        <span className="shrink-0 text-xs text-muted">
                          {formatListStamp(item.last_message_at)}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm text-muted">{preview}</span>
                      {item.unread_count > 0 ? (
                        <span
                          className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[11px] leading-none font-semibold text-accent-ink"
                          aria-label={`${item.unread_count} unread`}
                        >
                          {item.unread_count > 99 ? '99+' : item.unread_count}
                        </span>
                      ) : null}
                    </span>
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
