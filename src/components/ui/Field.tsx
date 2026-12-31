import { useId, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string | null;
};

/** A labelled text input. The label stays visible: it is never replaced by a placeholder. */
export function Field({ label, hint, error, className, id, ...rest }: FieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={inputId}
        {...rest}
        aria-invalid={error ? true : undefined}
        aria-describedby={cn(error && errorId, hint && hintId) || undefined}
        className={cn(
          'h-11 w-full rounded-xl border bg-surface px-3.5 text-[15px] text-ink placeholder:text-muted/70',
          'transition-colors duration-150 focus:border-accent',
          error ? 'border-danger' : 'border-border',
          className,
        )}
      />
      {error ? (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
