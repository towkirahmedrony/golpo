import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Avatar } from '../../components/ui/Avatar';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import type { Profile } from '../../types/db';
import { useAuth } from '../auth/AuthProvider';
import { useConversationsContext } from './ConversationsContext';
import { searchProfiles, startConversation } from './services/chat';

export function NewConversationDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { userId } = useAuth();
  const { toast } = useToast();
  const { refresh } = useConversationsContext();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [startingId, setStartingId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setResults([]);
      setStatus('loading');
    }
  }, [open]);

  useEffect(() => {
    if (!open || !userId) return;

    let active = true;
    setStatus('loading');
    const timer = window.setTimeout(() => {
      searchProfiles(query, userId)
        .then((rows) => {
          if (!active) return;
          setResults(rows);
          setStatus('ready');
        })
        .catch(() => {
          if (active) setStatus('error');
        });
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query, userId]);

  async function beginConversation(user: Profile) {
    if (startingId) return;
    setStartingId(user.id);
    try {
      const conversationId = await startConversation(user.id);
      // Pull the new thread into the list first, so the chat header has a name
      // the moment the screen opens instead of a loading placeholder.
      await refresh();
      onClose();
      navigate(`/c/${conversationId}`);
    } catch {
      toast('That conversation could not be opened. Try again.', 'error');
    } finally {
      setStartingId(null);
    }
  }

  return (
    <Modal open={open} title="New conversation" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <label className="relative block">
          <span className="sr-only">Search people</span>
          <Search
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search people"
            autoFocus
            className="h-10 w-full rounded-xl border border-border bg-bg pr-3 pl-9 text-base text-ink placeholder:text-muted/70 focus:border-accent"
          />
        </label>

        {status === 'loading' ? (
          <div className="flex flex-col gap-2" aria-hidden="true">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 px-1 py-2">
                <Skeleton className="h-10 w-10 rounded-full" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))}
          </div>
        ) : null}

        {status === 'error' ? (
          <p role="alert" className="text-sm text-danger">
            People could not be loaded. Check your connection and try again.
          </p>
        ) : null}

        {status === 'ready' && results.length === 0 ? (
          <p className="py-2 text-sm text-muted">
            {query.trim() ? `Nobody is called “${query.trim()}”.` : 'Nobody else has joined Golpo yet.'}
          </p>
        ) : null}

        {status === 'ready' && results.length > 0 ? (
          <ul className="flex flex-col">
            {results.map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  onClick={() => void beginConversation(user)}
                  disabled={startingId !== null}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors duration-150 hover:bg-surface-2 disabled:opacity-60"
                >
                  <Avatar name={user.display_name} path={user.avatar_path} />
                  <span className="truncate text-[15px] text-ink">{user.display_name}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Modal>
  );
}
