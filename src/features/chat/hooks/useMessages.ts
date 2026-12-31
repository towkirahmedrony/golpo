import { useCallback, useEffect, useRef, useState } from 'react';
import { requireSupabase } from '../../../lib/supabase';
import { sortMessages, toSent, upsertMessage } from '../../../lib/messages';
import { newClientId } from '../../../lib/uuid';
import type { ChatMessage, Message } from '../../../types/db';
import { MESSAGE_PAGE_SIZE, fetchMessages, sendMessage } from '../services/chat';

type Status = 'loading' | 'ready' | 'error';

export type MessagesState = {
  messages: ChatMessage[];
  status: Status;
  hasMore: boolean;
  loadingOlder: boolean;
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

  const messagesRef = useRef(messages);
  const loadingOlderRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const loadLatest = useCallback(async () => {
    setStatus('loading');
    try {
      const rows = await fetchMessages(conversationId, null);
      setMessages(rows.map(toSent));
      setHasMore(rows.length === MESSAGE_PAGE_SIZE);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [conversationId]);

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

    void fetchMessages(conversationId, { created_at: oldest.created_at })
      .then((rows) => {
        if (rows.length > 0) {
          setMessages((current) => sortMessages([...rows.map(toSent), ...current]));
        }
        setHasMore(rows.length === MESSAGE_PAGE_SIZE);
      })
      .catch(() => {
        // The page of older messages stays available to try again.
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
        current.map((message) => (message.id === optimisticId ? { ...message, status: 'pending' } : message)),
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
          current.map((message) => (message.id === optimisticId ? { ...message, status: 'failed' } : message)),
        );
      }
    },
    [conversationId, userId],
  );

  // Live inserts for the open conversation. Realtime is a hint, never the history:
  // PostgreSQL stays the source of truth and every row is keyed by id.
  useEffect(() => {
    const client = requireSupabase();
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
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [conversationId]);

  return {
    messages,
    status,
    hasMore,
    loadingOlder,
    loadOlder,
    send,
    retry,
    reload: () => void loadLatest(),
  };
}
