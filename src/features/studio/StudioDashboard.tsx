import { Link } from 'react-router-dom';
import { fetchStudioOverview } from './services/studio';
import {
  ErrorPanel,
  PanelSkeleton,
  Stat,
  StatPanel,
  StudioPage,
  formatCount,
  useLoad,
} from './StudioBits';

/** What the desk looks like right now, counted from the database. */
export function StudioDashboard() {
  const { status, data, reload } = useLoad(fetchStudioOverview);

  return (
    <StudioPage>
      <div className="flex flex-col gap-4">
        {status === 'loading' ? <PanelSkeleton rows={4} /> : null}

        {status === 'error' ? (
          <ErrorPanel message="The overview could not be loaded." onRetry={reload} />
        ) : null}

        {status === 'ready' && data ? (
          <>
            <StatPanel title="Conversations">
              <Stat label="Total" value={formatCount(data.total_conversations)} />
              <Stat label="Open" value={formatCount(data.open_conversations)} />
              <Stat label="Pending" value={formatCount(data.pending_conversations)} />
              <Stat label="Resolved" value={formatCount(data.resolved_conversations)} />
              <Stat label="Unassigned" value={formatCount(data.unassigned_conversations)} />
            </StatPanel>

            <StatPanel title="People and messages">
              <Stat label="Registered users" value={formatCount(data.total_users)} />
              <Stat label="Staff" value={formatCount(data.staff_count)} />
              <Stat label="Messages from users" value={formatCount(data.user_messages)} />
              <Stat label="Messages from staff" value={formatCount(data.staff_messages)} />
              <Stat label="New conversations, 7 days" value={formatCount(data.conversations_last_7_days)} />
            </StatPanel>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/studio/inbox"
                className="inline-flex h-9 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-ink transition-colors duration-150 hover:bg-accent-hover"
              >
                Open the inbox
              </Link>
              <span className="text-sm text-muted">
                {formatCount(data.messages_last_7_days)} messages in the last seven days.
              </span>
            </div>
          </>
        ) : null}
      </div>
    </StudioPage>
  );
}
