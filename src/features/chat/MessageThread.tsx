import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useMessages } from './hooks/useMessages';
import { MessageList } from './MessageList';
import { Composer } from './Composer';
import { ImageViewer } from './ImageViewer';
import { markConversationRead } from './services/support';
import type { ChatMessage, MessageAttachment, SenderRole } from '../../types/db';

type Props = {
  conversationId: string;
  userId: string;
  /** The role this account writes with: users write as 'user', staff as 'staff'. */
  ownRole: SenderRole;
  /** The name shown for anyone other than the reader. */
  resolveName: (userId: string) => string;
  counterpartLastReadAt: string | null;
  disabled?: boolean;
  emptyTitle: string;
  emptyHint: string;
  /** Called when the thread is read on screen, so the unread badge can be cleared. */
  onRead?: () => void;
};

/**
 * The message thread itself: history, live updates, sending and read cursors.
 * Both the user's support chat and the staff conversation view render this, so
 * neither can drift from the other in how messages are fetched or marked read.
 */
export function MessageThread({
  conversationId,
  userId,
  ownRole,
  resolveName,
  counterpartLastReadAt,
  disabled = false,
  emptyTitle,
  emptyHint,
  onRead,
}: Props) {
  const { messages, status, hasMore, loadingOlder, live, loadOlder, send, retry, toggleReaction, reload } =
    useMessages(conversationId, userId, ownRole);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const restoreRef = useRef<{ height: number; top: number } | null>(null);
  const initialisedRef = useRef(false);
  const [showJump, setShowJump] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [viewing, setViewing] = useState<MessageAttachment | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  // A new thread starts at its latest message, whatever the last one was doing.
  useEffect(() => {
    initialisedRef.current = false;
    stickToBottomRef.current = true;
    restoreRef.current = null;
    setShowJump(false);
    setReplyTo(null);
    setViewing(null);
  }, [conversationId]);

  // Mark the thread read whenever it is on screen and something new arrived.
  // Nobody else's message means nothing to mark, so no write goes out for our own.
  const lastSenderId = messages.length > 0 ? messages[messages.length - 1]!.sender_id : null;
  useEffect(() => {
    if (!conversationId || !userId || !lastSenderId) return;
    if (document.visibilityState !== 'visible') return;
    onRead?.();
    if (lastSenderId === userId) return;
    void markConversationRead(conversationId, userId).catch(() => {
      // A failed cursor update is retried on the next message; the UI stays usable.
    });
  }, [conversationId, userId, messages.length, lastSenderId, onRead]);

  const scrollToLatest = useCallback((smooth = false) => {
    const node = scrollerRef.current;
    if (!node) return;
    stickToBottomRef.current = true;
    setShowJump(false);
    node.scrollTo({ top: node.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const handleOlder = useCallback(() => {
    const node = scrollerRef.current;
    if (node) restoreRef.current = { height: node.scrollHeight, top: node.scrollTop };
    loadOlder();
  }, [loadOlder]);

  /** Bring a quoted message into view, when it is part of the loaded thread. */
  const jumpToMessage = useCallback((messageId: string) => {
    const node = document.getElementById(`message-${messageId}`);
    if (!node) return;
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setHighlightId(messageId);
    window.setTimeout(() => setHighlightId((current) => (current === messageId ? null : current)), 1200);
  }, []);

  function handleScroll() {
    const node = scrollerRef.current;
    if (!node) return;
    const distanceFromBottom = node.scrollHeight - node.scrollTop - node.clientHeight;
    const atBottom = distanceFromBottom < 120;
    stickToBottomRef.current = atBottom;

    if (atBottom && showJump) setShowJump(false);

    if (node.scrollTop < 80 && hasMore && !loadingOlder) {
      handleOlder();
    }
  }

  useLayoutEffect(() => {
    const node = scrollerRef.current;
    if (!node) return;

    const restore = restoreRef.current;
    if (restore) {
      node.scrollTop = node.scrollHeight - restore.height + restore.top;
      restoreRef.current = null;
      return;
    }

    if (!initialisedRef.current || stickToBottomRef.current) {
      node.scrollTop = node.scrollHeight;
      initialisedRef.current = true;
      return;
    }

    // New mail while reading further up: leave the reader where they are and
    // offer a way back down instead of yanking the thread.
    setShowJump(true);
  }, [messages]);

  return (
    <>
      {live === 'interrupted' ? (
        <p role="status" className="bg-surface-2 px-4 py-1.5 text-center text-xs text-muted">
          Reconnecting. Messages you send are kept and sent again once Golpo is back.
        </p>
      ) : null}

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="scroll-thin flex-1 overflow-y-auto overscroll-contain"
          role="log"
          aria-live="polite"
          aria-label="Messages"
        >
          {status === 'loading' ? (
            <div className="flex h-full items-center justify-center">
              <p className="text-sm text-muted">Loading messages…</p>
            </div>
          ) : null}

          {status === 'error' ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-sm text-ink">This conversation could not be loaded.</p>
              <Button variant="secondary" size="sm" onClick={reload}>
                Try again
              </Button>
            </div>
          ) : null}

          {status === 'ready' ? (
            <>
              {hasMore ? (
                <div className="pt-3 text-center">
                  <Button variant="ghost" size="sm" loading={loadingOlder} onClick={handleOlder}>
                    Load earlier messages
                  </Button>
                </div>
              ) : null}

              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center">
                  <p className="text-[15px] font-medium text-ink">{emptyTitle}</p>
                  <p className="text-sm text-muted">{emptyHint}</p>
                </div>
              ) : (
                <MessageList
                  messages={messages}
                  userId={userId}
                  resolveName={resolveName}
                  otherLastReadAt={counterpartLastReadAt}
                  highlightId={highlightId}
                  onRetry={(id) => void retry(id)}
                  onReact={(messageId, emoji) => void toggleReaction(messageId, emoji)}
                  onReply={setReplyTo}
                  onOpenImage={setViewing}
                  onJumpTo={jumpToMessage}
                />
              )}
            </>
          ) : null}
        </div>

        {showJump ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <Button
              variant="secondary"
              size="sm"
              className="pointer-events-auto shadow-panel"
              onClick={() => scrollToLatest(true)}
            >
              <ArrowDown size={15} aria-hidden="true" />
              Latest message
            </Button>
          </div>
        ) : null}
      </div>

      <Composer
        key={conversationId}
        conversationId={conversationId}
        disabled={disabled || status !== 'ready'}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        otherName={replyTo ? resolveName(replyTo.sender_id) : 'them'}
        meId={userId}
        onSend={async (payload) => {
          await send({ body: payload.body, attachments: payload.attachments, replyTo });
          setReplyTo(null);
        }}
      />

      <ImageViewer attachment={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
