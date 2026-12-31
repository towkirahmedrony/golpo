import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { requireSupabase } from '../../lib/supabase';
import type { ConversationSummary, Message } from '../../types/db';

type Status = 'loading' | 'ready' | 'error';

type ConversationsValue = {
  conversations: ConversationSummary[];
  status: Status;
  error: string | null;
  refresh: () => Promise<void>;
  clearUnread: (conversationId: string) => void;
};

const ConversationsContext = createContext<ConversationsValue | null>(null);

const LOAD_ERROR = 'Golpo could not load your conversations.';

type ProviderProps = {
  userId: string;
  activeConversationId: string | null;
  children: ReactNode;
};

export function ConversationsProvider({ userId, activeConversationId, children }: ProviderProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);

  const activeRef = useRef(activeConversationId);
  const knownRef = useRef<ConversationSummary[]>([]);

  useEffect(() => {
    activeRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    knownRef.current = conversations;
  }, [conversations]);

  const refresh = useCallback(async () => {
    try {
      const list = await fetchConversationsSafe();
      setConversations(list);
      setStatus('ready');
      setError(null);
    } catch {
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
      setError(LOAD_ERROR);
    }
  }, []);

  // Initial load.
  useEffect(() => {
    void refresh();
  }, [refresh, userId]);

  // Live updates: every message the user can see arrives here, including for
  // conversations that are not open. Realtime respects the table's RLS policies.
  useEffect(() => {
    const client = requireSupabase();
    const channel = client
      .channel('golpo:conversation-list')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const row = payload.new as Message;
          const known = knownRef.current;
          const index = known.findIndex((item) => item.id === row.conversation_id);

          if (index === -1) {
            void refresh();
            return;
          }

          const existing = known[index];
          if (!existing) return;

          const isMine = row.sender_id === userId;
          const isOpen = activeRef.current === row.conversation_id;

          const updated: ConversationSummary = {
            ...existing,
            last_message_body: row.body,
            last_message_at: row.created_at,
            last_message_sender_id: row.sender_id,
            last_message_attachment_count: row.attachment_count,
            updated_at: row.created_at,
            unread_count: isMine || isOpen ? existing.unread_count : existing.unread_count + 1,
          };

          setConversations((current) => [
            updated,
            ...current.filter((item) => item.id !== row.conversation_id),
          ]);
        },
      )
      // The other reader moving their cursor is a read receipt: re-read the list
      // so the ticks and the unread count follow along.
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversation_members' },
        () => {
          void refresh();
        },
      )
      .subscribe((nextStatus) => {
        // Fires after the first connect and again after every reconnect.
        if (nextStatus === 'SUBSCRIBED') void refresh();
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [refresh, userId]);

  const clearUnread = useCallback((conversationId: string) => {
    setConversations((current) =>
      current.map((item) =>
        item.id === conversationId && item.unread_count > 0 ? { ...item, unread_count: 0 } : item,
      ),
    );
  }, []);

  const value = useMemo<ConversationsValue>(
    () => ({ conversations, status, error, refresh, clearUnread }),
    [conversations, status, error, refresh, clearUnread],
  );

  return <ConversationsContext.Provider value={value}>{children}</ConversationsContext.Provider>;
}

async function fetchConversationsSafe(): Promise<ConversationSummary[]> {
  const { data, error } = await requireSupabase().rpc('list_conversations');
  if (error) throw error;
  return (data ?? []) as ConversationSummary[];
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConversationsContext(): ConversationsValue {
  const value = useContext(ConversationsContext);
  if (!value) throw new Error('useConversationsContext must be used inside ConversationsProvider');
  return value;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConversationSummary(conversationId: string | undefined): ConversationSummary | null {
  const { conversations } = useConversationsContext();
  if (!conversationId) return null;
  return conversations.find((item) => item.id === conversationId) ?? null;
}
