import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { useAuth } from '../auth/AuthProvider';
import { useConversationSummary, useConversationsContext } from './ConversationsContext';
import { useMessages } from './hooks/useMessages';
import { MessageList } from './MessageList';
import { Composer } from './Composer';
import { markConversationRead } from './services/chat';

export function ChatView() {
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId ?? '';
  const { userId } = useAuth();
  const summary = useConversationSummary(conversationId);
  const { clearUnread } = useConversationsContext();
  const { messages, status, hasMore, loadingOlder, loadOlder, send, retry, reload } = useMessages(
    conversationId,
    userId ?? '',
  );

  const scrollerRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const restoreRef = useRef<{ height: number; top: number } | null>(null);
  const initialisedRef = useRef(false);

  // A new thread starts at its latest message, whatever the last one was doing.
  useEffect(() => {
    initialisedRef.current = false;
    stickToBottomRef.current = true;
    restoreRef.current = null;
  }, [conversationId]);

  // Mark the thread read whenever it is on screen and new mail arrives.
  useEffect(() => {
    if (!conversationId || !userId) return;
    clearUnread(conversationId);
    if (document.visibilityState !== 'visible') return;
    void markConversationRead(conversationId, userId).catch(() => {
      // A failed cursor update is retried on the next message; the UI stays usable.
    });
  }, [conversationId, userId, clearUnread, messages.length]);

  const handleOlder = useCallback(() => {
    const node = scrollerRef.current;
    if (node) restoreRef.current = { height: node.scrollHeight, top: node.scrollTop };
    loadOlder();
  }, [loadOlder]);

  function handleScroll() {
    const node = scrollerRef.current;
    if (!node) return;
    const distanceFromBottom = node.scrollHeight - node.scrollTop - node.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 120;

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
    }
  }, [messages]);

  if (!conversationId || !userId) return null;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-bg">
      <header className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2.5 sm:px-4">
        <Link
          to="/"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink md:hidden"
          aria-label="Back to conversations"
        >
          <ChevronLeft size={22} />
        </Link>

        {summary ? (
          <>
            <Avatar name={summary.other_display_name} path={summary.other_avatar_path} />
            <h1 className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">
              {summary.other_display_name}
            </h1>
          </>
        ) : (
          <span className="flex flex-1 items-center gap-3" aria-hidden="true">
            <Skeleton className="h-10 w-10 rounded-full" />
            <Skeleton className="h-4 w-32" />
          </span>
        )}
      </header>

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="scroll-thin flex-1 overflow-y-auto"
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
                <p className="text-[15px] font-medium text-ink">No messages here yet</p>
                <p className="text-sm text-muted">Write the first one below.</p>
              </div>
            ) : (
              <MessageList messages={messages} userId={userId} onRetry={(id) => void retry(id)} />
            )}
          </>
        ) : null}
      </div>

      <Composer onSend={send} disabled={status !== 'ready'} />
    </div>
  );
}
