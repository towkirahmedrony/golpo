import { cn } from '../../lib/cn';
import type { ConversationStatus } from '../../types/db';

// eslint-disable-next-line react-refresh/only-export-components
export const STATUS_LABELS: Record<ConversationStatus, string> = {
  open: 'Open',
  pending: 'Pending',
  resolved: 'Resolved',
};

/** The conversation's status. The label is the state; colour only backs it up. */
export function StatusBadge({
  status,
  className,
}: {
  status: ConversationStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
        status === 'open'
          ? 'bg-accent-soft text-accent'
          : status === 'pending'
            ? 'bg-surface-2 text-ink'
            : 'bg-surface-2 text-muted',
        className,
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
