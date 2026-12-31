import { useState } from 'react';
import { Check, CheckCheck, Clock3, Reply, RotateCw, SmilePlus } from 'lucide-react';
import { cn } from '../../lib/cn';
import { isStartsNewDay, quoteSummary } from '../../lib/messages';
import { formatDayLabel, formatTime } from '../../lib/time';
import type { ChatMessage, MessageAttachment } from '../../types/db';
import { AttachmentList } from './Attachments';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

type Props = {
  messages: ChatMessage[];
  userId: string;
  /** The name shown for anyone other than the reader: the user, or a staff member. */
  resolveName: (userId: string) => string;
  otherLastReadAt: string | null;
  showSenderName?: boolean;
  highlightId?: string | null;
  onRetry: (clientId: string) => void;
  onReact: (messageId: string, emoji: string) => void;
  onReply: (message: ChatMessage) => void;
  onOpenImage: (attachment: MessageAttachment) => void;
  onJumpTo: (messageId: string) => void;
};

export function MessageList({
  messages,
  userId,
  resolveName,
  otherLastReadAt,
  showSenderName = true,
  highlightId = null,
  onRetry,
  onReact,
  onReply,
  onOpenImage,
  onJumpTo,
}: Props) {
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const nameFor = (id: string) => (id === userId ? 'You' : resolveName(id));

  return (
    <ol className="mx-auto flex w-full max-w-3xl flex-col gap-1.5 px-3 py-4 sm:px-5">
      {messages.map((message, index) => {
        const mine = message.sender_id === userId;
        const newDay = isStartsNewDay(messages[index - 1], message);
        const read = Boolean(otherLastReadAt && message.created_at <= otherLastReadAt);

        const reactions = new Map<string, { count: number; mine: boolean; names: string[] }>();
        for (const reaction of message.reactions) {
          const entry = reactions.get(reaction.emoji) ?? { count: 0, mine: false, names: [] };
          entry.count += 1;
          entry.mine = entry.mine || reaction.user_id === userId;
          entry.names.push(nameFor(reaction.user_id));
          reactions.set(reaction.emoji, entry);
        }

        return (
          <li
            key={message.id}
            id={`message-${message.id}`}
            className={cn(
              'flex flex-col transition-shadow duration-300',
              highlightId === message.id && 'ring-2 ring-accent/40',
            )}
          >
            {newDay ? (
              <span className="mx-auto my-3 rounded-full bg-surface-2 px-3 py-1 text-xs text-muted">
                {formatDayLabel(message.created_at)}
              </span>
            ) : null}

            <div className={cn('group flex items-end gap-1', mine ? 'justify-end' : 'justify-start')}>
              {!mine ? (
                <MessageActions
                  message={message}
                  pickerOpen={pickerFor === message.id}
                  onTogglePicker={() =>
                    setPickerFor((current) => (current === message.id ? null : message.id))
                  }
                  onReact={onReact}
                  onReply={onReply}
                />
              ) : null}

              <div className={cn('flex max-w-[min(34rem,85%)] min-w-0 flex-col', mine ? 'items-end' : 'items-start')}>
                {!mine && showSenderName ? (
                  <span className="mb-0.5 px-1 text-[11px] font-medium text-muted">
                    {nameFor(message.sender_id)}
                  </span>
                ) : null}

                <div
                  className={cn(
                    'max-w-full rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed',
                    mine
                      ? 'rounded-br-md bg-bubble-out text-bubble-out-ink'
                      : 'rounded-bl-md border border-border bg-bubble-in text-bubble-in-ink',
                  )}
                >
                  {message.replyTo ? (
                    <button
                      type="button"
                      onClick={() => onJumpTo(message.replyTo!.id)}
                      className={cn(
                        'mb-1.5 flex w-full flex-col items-start gap-0.5 rounded-lg border-l-2 px-2 py-1 text-left text-xs',
                        mine
                          ? 'border-bubble-out-ink/40 bg-black/10'
                          : 'border-accent/60 bg-surface-2',
                      )}
                    >
                      <span className="font-medium opacity-90">
                        {nameFor(message.replyTo.sender_id)}
                      </span>
                      <span className="line-clamp-2 opacity-80">
                        {quoteSummary(message.replyTo)}
                      </span>
                    </button>
                  ) : null}

                  {message.attachments.length > 0 ? (
                    <div className={message.body ? 'mb-1.5' : undefined}>
                      <AttachmentList
                        attachments={message.attachments}
                        onOpenImage={onOpenImage}
                      />
                    </div>
                  ) : null}

                  {message.body ? (
                    <p className="break-words whitespace-pre-wrap">{message.body}</p>
                  ) : null}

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
                    {mine && message.status === 'sent' ? (
                      read ? (
                        <>
                          <CheckCheck size={14} aria-hidden="true" />
                          <span className="sr-only">Read</span>
                        </>
                      ) : (
                        <>
                          <Check size={14} aria-hidden="true" />
                          <span className="sr-only">Sent</span>
                        </>
                      )
                    ) : null}
                  </span>
                </div>

                {reactions.size > 0 ? (
                  <ul className="mt-1 flex flex-wrap gap-1">
                    {[...reactions.entries()].map(([emoji, info]) => (
                      <li key={emoji}>
                        <button
                          type="button"
                          onClick={() => onReact(message.id, emoji)}
                          aria-pressed={info.mine}
                          title={`${info.names.join(', ')} reacted with ${emoji}`}
                          aria-label={`${emoji} ${info.count}. ${info.names.join(', ')}. ${
                            info.mine ? 'Remove your reaction' : 'Add your reaction'
                          }`}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors duration-150',
                            info.mine
                              ? 'border-accent bg-accent-soft text-accent'
                              : 'border-border bg-surface text-muted hover:bg-surface-2',
                          )}
                        >
                          <span aria-hidden="true">{emoji}</span>
                          <span aria-hidden="true">{info.count}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {message.status === 'failed' ? (
                  <button
                    type="button"
                    onClick={() => onRetry(message.client_id)}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium text-danger transition-colors duration-150 hover:bg-danger-soft"
                  >
                    <RotateCw size={12} aria-hidden="true" />
                    Not sent. Retry
                  </button>
                ) : null}

                {pickerFor === message.id ? (
                  <div className="mt-1 flex items-center gap-0.5 rounded-full border border-border bg-surface px-1.5 py-1 shadow-panel">
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          onReact(message.id, emoji);
                          setPickerFor(null);
                        }}
                        aria-label={`React with ${emoji}`}
                        className="flex h-9 w-9 items-center justify-center rounded-full text-lg transition-colors duration-150 hover:bg-surface-2"
                      >
                        <span aria-hidden="true">{emoji}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {mine ? (
                <MessageActions
                  message={message}
                  pickerOpen={pickerFor === message.id}
                  onTogglePicker={() =>
                    setPickerFor((current) => (current === message.id ? null : message.id))
                  }
                  onReact={onReact}
                  onReply={onReply}
                />
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function MessageActions({
  message,
  pickerOpen,
  onTogglePicker,
  onReply,
}: {
  message: ChatMessage;
  pickerOpen: boolean;
  onTogglePicker: () => void;
  onReact: (messageId: string, emoji: string) => void;
  onReply: (message: ChatMessage) => void;
}) {
  if (message.status !== 'sent') return null;

  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-0.5 transition-opacity duration-150',
        pickerOpen ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100',
      )}
    >
      <button
        type="button"
        onClick={onTogglePicker}
        aria-label={pickerOpen ? 'Close reactions' : 'React to this message'}
        aria-expanded={pickerOpen}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
      >
        <SmilePlus size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => onReply(message)}
        aria-label="Reply to this message"
        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
      >
        <Reply size={16} aria-hidden="true" />
      </button>
    </span>
  );
}
