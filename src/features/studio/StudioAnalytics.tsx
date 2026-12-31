import { Avatar } from '../../components/ui/Avatar';
import { fetchStaffActivity, fetchStudioAnalytics } from './services/studio';
import {
  EmptyPanel,
  ErrorPanel,
  PanelSkeleton,
  Stat,
  StatPanel,
  StudioPage,
  formatCount,
  formatDuration,
  useLoad,
} from './StudioBits';

/** How the team is answering: volume, response time and what each person did. */
export function StudioAnalytics() {
  const metrics = useLoad(fetchStudioAnalytics);
  const activity = useLoad(fetchStaffActivity);

  return (
    <StudioPage>
      <div className="flex flex-col gap-5">
        {metrics.status === 'loading' ? <PanelSkeleton rows={4} /> : null}

        {metrics.status === 'error' ? (
          <ErrorPanel message="The support figures could not be loaded." onRetry={metrics.reload} />
        ) : null}

        {metrics.status === 'ready' && metrics.data ? (
          <>
            <StatPanel title="Last 30 days">
              <Stat label="New conversations" value={formatCount(metrics.data.conversations_last_30_days)} />
              <Stat label="Messages" value={formatCount(metrics.data.messages_last_30_days)} />
              <Stat label="Answered threads" value={formatCount(metrics.data.answered_conversations)} />
              <Stat label="Waiting for a reply" value={formatCount(metrics.data.unanswered_conversations)} />
              <Stat
                label="Median first reply"
                value={formatDuration(metrics.data.first_response_median_seconds)}
              />
            </StatPanel>

            <p className="text-xs text-muted">
              The first reply is the team's first message in a thread, measured from the person's
              first message.{' '}
              {metrics.data.first_response_avg_seconds === null
                ? 'No reply has been sent yet.'
                : `The average is ${formatDuration(metrics.data.first_response_avg_seconds)}.`}
            </p>
          </>
        ) : null}

        <section aria-label="Staff activity" className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-ink">Staff activity</h2>

          {activity.status === 'loading' ? <PanelSkeleton rows={3} /> : null}

          {activity.status === 'error' ? (
            <ErrorPanel message="The staff activity could not be loaded." onRetry={activity.reload} />
          ) : null}

          {activity.status === 'ready' && activity.data ? (
            activity.data.length === 0 ? (
              <EmptyPanel>Nobody has Studio access yet.</EmptyPanel>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border bg-surface">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Person
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">
                        Replies
                      </th>
                      <th scope="col" className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">
                        Notes
                      </th>
                      <th scope="col" className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">
                        Assigned
                      </th>
                      <th scope="col" className="hidden px-4 py-2.5 text-right font-medium md:table-cell">
                        Last reply
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {activity.data.map((member) => (
                      <tr key={member.user_id}>
                        <th scope="row" className="px-4 py-3 font-normal">
                          <span className="flex items-center gap-2.5">
                            <Avatar name={member.display_name} size="sm" />
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate text-ink">{member.display_name}</span>
                              <span className="text-xs text-muted">
                                {member.role === 'admin' ? 'Admin' : 'Moderator'}
                              </span>
                            </span>
                          </span>
                        </th>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatCount(member.messages_sent)}
                        </td>
                        <td className="hidden px-4 py-3 text-right tabular-nums text-ink sm:table-cell">
                          {formatCount(member.notes_written)}
                        </td>
                        <td className="hidden px-4 py-3 text-right tabular-nums text-ink sm:table-cell">
                          {formatCount(member.assigned_open)}
                        </td>
                        <td className="hidden px-4 py-3 text-right text-muted md:table-cell">
                          {member.last_message_at
                            ? new Date(member.last_message_at).toLocaleDateString()
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}
        </section>
      </div>
    </StudioPage>
  );
}
