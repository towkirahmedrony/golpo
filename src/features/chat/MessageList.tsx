import { Clock3, RotateCw } from 'lucide-react';
import { cn } from '../../lib/cn';
import { isStartsNewDay } from '../../lib/messages';
import { formatDayLabel, formatTime } from '../../lib/time';
import type { ChatMessage } from '../../types/db';

type Props = {
  messages: ChatMessage[];
  userId: string;
  onRetry: (clientId: string) => void;
};

export function MessageList({ messages, userId, onRetry }: Props) {
  return (
    <ol className="mx-auto flex w-full max-w-3xl flex-col gap-1.5 px-3 py-4 sm:px-5">
      {messages.map((message, index) => {
        const mine = message.sender_id === userId;
        const newDay = isStartsNewDay(messages[index - 1], message);

        return (
          <li key={message.id} className="flex flex-col">
            {newDay ? (
              <span className="mx-auto my-3 rounded-full bg-surface-2 px-3 py-1 text-xs text-muted">
                {formatDayLabel(message.created_at)}
              </span>
            ) : null}

            <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
              <div
                className={cn(
                  'max-w-[min(34rem,85%)] rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed',
                  mine
                    ? 'rounded-br-md bg-bubble-out text-bubble-out-ink'
                    : 'rounded-bl-md border border-border bg-bubble-in text-bubble-in-ink',
                )}
              >
                <p className="break-words whitespace-pre-wrap">{message.body}</p>
                <span
                  className="mt-1 flex items-center justify-end gap-1.5 text-[11px] opacity-75"
                  title={new Date(message.created_at).toLocaleString()}
                >
                  {formatTime(message.created_at)}
                  {mine && message.status === 'pending' ? (
                    <>
                      <Clock3 size={12} aria-hidden="true" />
                      <span className="sr-only">Sending</span>
                    </>
                  ) : null}
                </span>
              </div>
            </div>

            {message.status === 'failed' ? (
              <div className={cn('mt-1 flex', mine ? 'justify-end' : 'justify-start')}>
                <button
                  type="button"
                  onClick={() => onRetry(message.client_id)}
                  className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium text-danger transition-colors duration-150 hover:bg-danger-soft"
                >
                  <RotateCw size={12} aria-hidden="true" />
                  Not sent. Retry
                </button>
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
