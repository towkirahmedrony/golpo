import { useCallback, useEffect, useRef, useState } from 'react';
import { requireSupabase } from '../../../lib/supabase';
import { sortMessages, toSent, upsertMessage } from '../../../lib/messages';
import { newClientId } from '../../../lib/uuid';
import type { ChatMessage, Message } from '../../../types/db';
import { MESSAGE_PAGE_SIZE, fetchMessages, sendMessage } from '../services/chat';

type Status = 'loading' | 'ready' | 'error';

/** Where the live connection stands for this conversation. */
export type LiveStatus = 'connecting' | 'live' | 'interrupted';

export type MessagesState = {
  messages: ChatMessage[];
  status: Status;
  hasMore: boolean;
  loadingOlder: boolean;
  live: LiveStatus;
  loadOlder: () => void;
  send: (body: string) => Promise<void>;
  retry: (clientId: string) => Promise<void>;
  reload: () => void;
};

export function useMessages(conversationId: string, userId: string): MessagesState {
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

  const send = useCallback(
    async (body: string) => {
      const trimmed = body.trim();
      if (trimmed.length === 0) return;

      const clientId = newClientId();
      const optimistic: ChatMessage = {
        id: `pending-${clientId}`,
        conversation_id: conversationId,
        sender_id: userId,
        client_id: clientId,
        body: trimmed,
        created_at: new Date().toISOString(),
        updated_at: null,
        deleted_at: null,
        status: 'pending',
      };

      setMessages((current) => upsertMessage(current, optimistic));

      try {
        const saved = await sendMessage({ conversationId, senderId: userId, body: trimmed, clientId });
        setMessages((current) => upsertMessage(current, toSent(saved)));
      } catch {
        setMessages((current) =>
          current.map((message) =>
            message.client_id === clientId ? { ...message, status: 'failed' } : message,
          ),
        );
      }
    },
    [conversationId, userId],
  );

  const retry = useCallback(
    async (clientId: string) => {
      const target = messagesRef.current.find(
        (message) => message.client_id === clientId && message.sender_id === userId,
      );
      if (!target || target.status !== 'failed') return;

      const optimisticId = target.id;
      setMessages((current) =>
        current.map((message) =>
          message.id === optimisticId ? { ...message, status: 'pending' } : message,
        ),
      );

      try {
        const saved = await sendMessage({
          conversationId,
          senderId: userId,
          body: target.body,
          clientId,
        });
        setMessages((current) => upsertMessage(current, toSent(saved)));
      } catch {
        setMessages((current) =>
          current.map((message) =>
            message.id === optimisticId ? { ...message, status: 'failed' } : message,
          ),
        );
      }
    },
    [conversationId, userId],
  );

  // Live inserts for the open conversation. Realtime is a hint, never the history:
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
          setMessages((current) => upsertMessage(current, toSent(row)));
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
  }, [conversationId, loadLatest]);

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
    reload: () => void loadLatest(),
  };
}
