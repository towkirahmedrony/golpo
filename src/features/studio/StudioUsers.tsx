import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../support/StatusBadge';
import { formatListStamp } from '../../lib/time';
import { fetchStudioUsers } from './services/studio';
import {
  EmptyPanel,
  ErrorPanel,
  PanelSkeleton,
  StudioPage,
  formatCount,
  useLoad,
} from './StudioBits';

/** Every registered account, with the state of its support thread. */
export function StudioUsers() {
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const load = useCallback(() => fetchStudioUsers(query), [query]);
  const { status, data, reload } = useLoad(load);

  return (
    <StudioPage>
      <div className="flex flex-col gap-4">
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(typed);
          }}
          role="search"
        >
          <label className="relative flex-1">
            <span className="sr-only">Search accounts by name</span>
            <Search
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="Search by name"
              className="h-10 w-full rounded-xl border border-border bg-surface pr-3 pl-9 text-base text-ink placeholder:text-muted/70 focus:border-accent sm:text-sm"
            />
          </label>
          <Button type="submit" variant="secondary" size="sm">
            Search
          </Button>
        </form>

        {status === 'loading' ? <PanelSkeleton rows={4} /> : null}

        {status === 'error' ? (
          <ErrorPanel message="The account list could not be loaded." onRetry={reload} />
        ) : null}

        {status === 'ready' && data ? (
          data.length === 0 ? (
            <EmptyPanel>
              {query.trim() === ''
                ? 'No one has signed up yet.'
                : 'No account matches that name.'}
            </EmptyPanel>
          ) : (
            <>
              <p className="text-xs text-muted">{formatCount(data.length)} accounts</p>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {data.map((user) => (
                  <li
                    key={user.user_id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                  >
                    <Avatar name={user.display_name} path={user.avatar_path} />

                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-ink">
                        {user.display_name}
                      </span>
                      <span className="text-xs text-muted">
                        Joined {formatListStamp(user.created_at)}
                      </span>
                    </span>

                    <span className="flex items-center gap-3">
                      {user.status ? (
                        <StatusBadge status={user.status} />
                      ) : (
                        <span className="text-xs text-muted">No thread</span>
                      )}
                      <span className="w-24 text-right text-xs text-muted tabular-nums">
                        {user.message_count === 1 ? '1 message' : `${user.message_count} messages`}
                      </span>
                    </span>

                    <span className="flex w-full items-center justify-between gap-3 sm:w-auto">
                      <span className="text-xs text-muted">
                        {user.assigned_staff_name
                          ? `Assigned to ${user.assigned_staff_name}`
                          : user.conversation_id
                            ? 'Unassigned'
                            : ''}
                      </span>
                      {user.conversation_id ? (
                        <Link
                          to={`/studio/inbox/c/${user.conversation_id}`}
                          className="text-sm text-accent underline-offset-2 hover:underline"
                        >
                          Open thread
                        </Link>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )
        ) : null}
      </div>
    </StudioPage>
  );
}
