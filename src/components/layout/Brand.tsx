import { cn } from '../../lib/cn';

/** The Golpo mark: a speech bubble with a soft tail, drawn inline so it works offline. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-[0.65rem] bg-accent text-accent-ink',
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path
          d="M4.5 7.5A2.5 2.5 0 0 1 7 5h10a2.5 2.5 0 0 1 2.5 2.5v6A2.5 2.5 0 0 1 17 16h-6.2l-3.7 2.8V16H7a2.5 2.5 0 0 1-2.5-2.5z"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function BrandWordmark({ className, showBengali = true }: { className?: string; showBengali?: boolean }) {
  return (
    <span className={cn('flex items-baseline gap-1.5', className)}>
      <span className="font-display text-xl leading-none font-semibold tracking-tight text-ink">Golpo</span>
      {showBengali ? (
        <span className="font-display text-base leading-none text-muted" lang="bn">
          গল্প
        </span>
      ) : null}
    </span>
  );
}
