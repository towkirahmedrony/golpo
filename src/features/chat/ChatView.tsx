import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ChevronLeft } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { useAuth } from '../auth/AuthProvider';
import { useConversationSummary, useConversationsContext } from './ConversationsContext';
import { useMessages } from './hooks/useMessages';
import { MessageList } from './MessageList';
import { Composer } from './Composer';
import { ImageViewer } from './ImageViewer';
import { markConversationRead } from './services/chat';
import type { ChatMessage, MessageAttachment } from '../../types/db';

export function ChatView() {
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId ?? '';
  const navigate = useNavigate();
  const { userId } = useAuth();
  const summary = useConversationSummary(conversationId);
  const { clearUnread, status: listStatus, refresh } = useConversationsContext();
  const { messages, status, hasMore, loadingOlder, live, loadOlder, send, retry, toggleReaction, reload } =
    useMessages(conversationId, userId ?? '');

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

  // Mark the thread read whenever it is on screen and new mail arrives. Nobody
  // else's message means nothing to mark, so no write goes out for our own.
  const lastSenderId = messages.length > 0 ? messages[messages.length - 1]!.sender_id : null;
  useEffect(() => {
    if (!conversationId || !userId || !lastSenderId) return;
    if (document.visibilityState !== 'visible') return;
    clearUnread(conversationId);
    if (lastSenderId === userId) return;
    void markConversationRead(conversationId, userId).catch(() => {
      // A failed cursor update is retried on the next message; the UI stays usable.
    });
  }, [conversationId, userId, clearUnread, messages.length, lastSenderId]);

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

  if (!conversationId || !userId) return null;

  // The id in the address bar is not one of this person's conversations.
  const missing = listStatus === 'ready' && !summary;

  if (missing) {
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col bg-bg">
        <header className="flex items-center gap-2 border-b border-border bg-surface px-3 pt-[max(0.625rem,env(safe-area-inset-top,0px))] pb-2.5 sm:px-4">
          <Link
            to="/"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink md:hidden"
            aria-label="Back to conversations"
          >
            <ChevronLeft size={22} aria-hidden="true" />
          </Link>
          <h1 className="text-[15px] font-medium text-ink">Conversation unavailable</h1>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[15px] font-medium text-ink">You are not part of this conversation</p>
          <p className="max-w-xs text-sm text-muted">
            It may have been removed, or the link belongs to someone else.
          </p>
          <div className="mt-1 flex gap-2">
            <Button size="sm" onClick={() => navigate('/')}>
              Back to conversations
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void refresh()}>
              Load again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-bg">
      <header className="flex items-center gap-2 border-b border-border bg-surface px-3 pt-[max(0.625rem,env(safe-area-inset-top,0px))] pb-2.5 sm:px-4">
        <Link
          to="/"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink md:hidden"
          aria-label="Back to conversations"
        >
          <ChevronLeft size={22} aria-hidden="true" />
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

      {live === 'interrupted' ? (
        <p
          role="status"
          className="bg-surface-2 px-4 py-1.5 text-center text-xs text-muted"
        >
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
                  <p className="text-[15px] font-medium text-ink">No messages here yet</p>
                  <p className="text-sm text-muted">Write the first one below.</p>
                </div>
              ) : (
                <MessageList
                  messages={messages}
                  userId={userId}
                  otherName={summary?.other_display_name ?? 'them'}
                  otherLastReadAt={summary?.other_last_read_at ?? null}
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
        disabled={status !== 'ready'}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        otherName={summary?.other_display_name ?? 'them'}
        meId={userId}
        onSend={async (payload) => {
          await send({ body: payload.body, attachments: payload.attachments, replyTo });
          setReplyTo(null);
        }}
      />

      <ImageViewer attachment={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
