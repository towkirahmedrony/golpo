import { useCallback, useEffect, useRef, useState } from 'react';
import { requireSupabase } from '../../../lib/supabase';
import { fromRealtime, replyPreviewOf, sortMessages, toSent, upsertMessage } from '../../../lib/messages';
import { newClientId } from '../../../lib/uuid';
import type { ChatMessage, Message, MessageReaction, SenderRole } from '../../../types/db';
import {
  MESSAGE_PAGE_SIZE,
  addReaction,
  fetchMessage,
  fetchMessages,
  removeReaction,
  sendMessage,
  type UploadedAttachment,
} from '../services/support';

type Status = 'loading' | 'ready' | 'error';

/** Where the live connection stands for this conversation. */
export type LiveStatus = 'connecting' | 'live' | 'interrupted';

export type SendPayload = {
  body: string;
  replyTo?: ChatMessage | null;
  attachments?: UploadedAttachment[];
};

export type MessagesState = {
  messages: ChatMessage[];
  status: Status;
  hasMore: boolean;
  loadingOlder: boolean;
  live: LiveStatus;
  loadOlder: () => void;
  send: (payload: SendPayload) => Promise<void>;
  retry: (clientId: string) => Promise<void>;
  toggleReaction: (messageId: string, emoji: string) => Promise<void>;
  reload: () => void;
};

export function useMessages(
  conversationId: string,
  userId: string,
  /** The role this account writes with; used only for the optimistic row. */
  ownRole: SenderRole,
): MessagesState {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [live, setLive] = useState<LiveStatus>('connecting');

  const messagesRef = useRef(messages);
  const loadingOlderRef = useRef(false);
  // Every fetch carries the number it was started with, so a slow answer for a
  // conversation the reader already left cannot overwrite the one on screen.
  const latestRequestRef = useRef(0);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const loadLatest = useCallback(
    async (quiet = false) => {
      const requestId = ++latestRequestRef.current;
      if (!quiet) setStatus('loading');

      try {
        const rows = await fetchMessages(conversationId, null);
        if (requestId !== latestRequestRef.current) return;

        if (quiet) {
          // Merge, so a page of history the reader already scrolled through stays.
          setMessages((current) =>
            rows.reduce<ChatMessage[]>((list, row) => upsertMessage(list, toSent(row)), current),
          );
        } else {
          setMessages(rows.map(toSent));
          setHasMore(rows.length === MESSAGE_PAGE_SIZE);
        }
        setStatus('ready');
      } catch {
        if (requestId !== latestRequestRef.current) return;
        // A quiet catch-up that fails keeps the history that is already on screen.
        if (!quiet) setStatus('error');
      }
    },
    [conversationId],
  );

  // Switching conversations clears the old thread and loads the new one.
  useEffect(() => {
    setMessages([]);
    setHasMore(false);
    void loadLatest();
  }, [conversationId, loadLatest]);

  const loadOlder = useCallback(() => {
    const oldest = messagesRef.current[0];
    if (!oldest || loadingOlderRef.current) return;

    loadingOlderRef.current = true;
    setLoadingOlder(true);

    void fetchMessages(conversationId, { created_at: oldest.created_at, id: oldest.id })
      .then((rows) => {
        if (rows.length > 0) {
          setMessages((current) => sortMessages([...rows.map(toSent), ...current]));
        }
        setHasMore(rows.length === MESSAGE_PAGE_SIZE);
      })
      .catch(() => {
        // The earlier page stays reachable, and the button can be pressed again.
      })
      .finally(() => {
        loadingOlderRef.current = false;
        setLoadingOlder(false);
      });
  }, [conversationId]);

  /** Read one message in full: attachments, quote and reactions in a single query. */
  const hydrate = useCallback(async (messageId: string) => {
    try {
      const row = await fetchMessage(messageId);
      if (row) setMessages((current) => upsertMessage(current, toSent(row)));
    } catch {
      // The bare row from Realtime is already on screen; the details can wait.
    }
  }, []);

  const deliver = useCallback(
    async (
      clientId: string,
      body: string,
      replyToId: string | null,
      attachments: UploadedAttachment[],
    ) => {
      const saved = await sendMessage({
        conversationId,
        clientId,
        body,
        replyToId,
        attachments,
      });
      setMessages((current) => upsertMessage(current, toSent(saved)));
    },
    [conversationId],
  );

  const send = useCallback(
    async ({ body, replyTo = null, attachments = [] }: SendPayload) => {
      const trimmed = body.trim();
      if (trimmed.length === 0 && attachments.length === 0) return;

      const clientId = newClientId();
      const optimisticId = `pending-${clientId}`;
      const now = new Date().toISOString();

      const optimistic: ChatMessage = {
        id: optimisticId,
        conversation_id: conversationId,
        sender_id: userId,
        sender_role: ownRole,
        client_id: clientId,
        body: trimmed,
        created_at: now,
        updated_at: null,
        deleted_at: null,
        reply_to_id: replyTo?.id ?? null,
        attachment_count: attachments.length,
        status: 'pending',
        attachments: attachments.map((attachment, index) => ({
          ...attachment,
          id: `${optimisticId}-${index}`,
          message_id: optimisticId,
          created_at: now,
        })),
        reactions: [],
        replyTo: replyTo ? replyPreviewOf(replyTo) : null,
      };

      setMessages((current) => upsertMessage(current, optimistic));

      try {
        await deliver(clientId, trimmed, replyTo?.id ?? null, attachments);
      } catch {
        setMessages((current) =>
          current.map((message) =>
            message.client_id === clientId ? { ...message, status: 'failed' } : message,
          ),
        );
      }
    },
    [conversationId, deliver, ownRole, userId],
  );

  const retry = useCallback(
    async (clientId: string) => {
      const target = messagesRef.current.find(
        (message) => message.client_id === clientId && message.sender_id === userId,
      );
      if (!target || target.status !== 'failed') return;

      setMessages((current) =>
        current.map((message) =>
          message.client_id === clientId ? { ...message, status: 'pending' } : message,
        ),
      );

      try {
        await deliver(
          clientId,
          target.body,
          target.reply_to_id,
          target.attachments.map((attachment) => ({
            storage_path: attachment.storage_path,
            file_name: attachment.file_name,
            mime_type: attachment.mime_type,
            size_bytes: attachment.size_bytes,
            width: attachment.width,
            height: attachment.height,
          })),
        );
      } catch {
        setMessages((current) =>
          current.map((message) =>
            message.client_id === clientId ? { ...message, status: 'failed' } : message,
          ),
        );
      }
    },
    [deliver, userId],
  );

  const toggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      const target = messagesRef.current.find((message) => message.id === messageId);
      if (!target) return;

      const mine = target.reactions.find(
        (reaction) => reaction.user_id === userId && reaction.emoji === emoji,
      );

      const nextReactions = mine
        ? target.reactions.filter((reaction) => reaction !== mine)
        : [
            ...target.reactions,
            { message_id: messageId, user_id: userId, emoji, created_at: new Date().toISOString() },
          ];

      const apply = (reactions: MessageReaction[]) =>
        setMessages((current) =>
          current.map((message) =>
            message.id === messageId ? { ...message, reactions } : message,
          ),
        );

      apply(nextReactions);

      try {
        if (mine) {
          await removeReaction(messageId, userId, emoji);
        } else {
          await addReaction(messageId, userId, emoji);
        }
      } catch {
        // Put the old reaction back: the server refused it.
        apply(target.reactions);
      }
    },
    [userId],
  );

  // Live updates for the open conversation. Realtime is a hint, never the history:
  // PostgreSQL stays the source of truth and every row is keyed by id. After a
  // dropped socket the thread is re-read once so nothing said offline is missed.
  useEffect(() => {
    const client = requireSupabase();
    let joinedBefore = false;
    setLive('connecting');

    const channel = client
      .channel(`golpo:messages:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as Message;
          setMessages((current) => upsertMessage(current, fromRealtime(row)));
          // A row from Realtime carries no attachments, quote or reactions.
          if (row.attachment_count > 0 || row.reply_to_id) void hydrate(row.id);
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'message_reactions' },
        (payload) => {
          const reaction = payload.new as MessageReaction;
          setMessages((current) =>
            current.map((message) =>
              message.id === reaction.message_id &&
              !message.reactions.some(
                (item) => item.user_id === reaction.user_id && item.emoji === reaction.emoji,
              )
                ? { ...message, reactions: [...message.reactions, reaction] }
                : message,
            ),
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'message_reactions' },
        (payload) => {
          const gone = payload.old as Partial<MessageReaction>;
          if (!gone?.message_id || !gone.user_id || !gone.emoji) return;
          setMessages((current) =>
            current.map((message) =>
              message.id === gone.message_id
                ? {
                    ...message,
                    reactions: message.reactions.filter(
                      (item) => !(item.user_id === gone.user_id && item.emoji === gone.emoji),
                    ),
                  }
                : message,
            ),
          );
        },
      )
      .subscribe((nextStatus) => {
        if (nextStatus === 'SUBSCRIBED') {
          setLive('live');
          if (joinedBefore) void loadLatest(true);
          joinedBefore = true;
        } else if (nextStatus === 'CHANNEL_ERROR' || nextStatus === 'TIMED_OUT') {
          setLive('interrupted');
        }
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [conversationId, loadLatest, hydrate]);

  // The browser knows about a dead connection before the socket does.
  useEffect(() => {
    const catchUp = () => {
      if (navigator.onLine) void loadLatest(true);
    };
    window.addEventListener('online', catchUp);
    return () => window.removeEventListener('online', catchUp);
  }, [loadLatest]);

  return {
    messages,
    status,
    hasMore,
    loadingOlder,
    live,
    loadOlder,
    send,
    retry,
    toggleReaction,
    reload: () => void loadLatest(),
  };
}
