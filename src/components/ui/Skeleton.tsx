import { cn } from '../../lib/cn';

export function Skeleton({ className }: { className?: string }) {
  return <span className={cn('block animate-pulse rounded-lg bg-surface-2', className)} />;
}

export function ConversationListSkeleton() {
  return (
    <ul className="flex flex-col gap-1 px-2" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, index) => (
        <li key={index} className="flex items-center gap-3 px-2 py-2.5">
          <Skeleton className="h-10 w-10 rounded-full" />
          <span className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3 w-40" />
          </span>
          <Skeleton className="h-3 w-8" />
        </li>
      ))}
    </ul>
  );
}
