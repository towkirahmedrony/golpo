import { useCallback, useEffect, useState } from 'react';
import { requireSupabase } from '../../lib/supabase';
import { fetchMyConversation, getMyConversationId } from '../chat/services/support';
import type { SupportConversation } from '../../types/db';

type Status = 'loading' | 'ready' | 'error';

export type MyConversation = {
  conversation: SupportConversation | null;
  status: Status;
  refresh: () => Promise<void>;
  reload: () => void;
  clearUnread: () => void;
};

/**
 * The signed-in user's single support thread. It is created on first open, and
 * the summary follows the server so the status and unread count stay honest.
 */
export function useMyConversation(userId: string | null): MyConversation {
  const [conversation, setConversation] = useState<SupportConversation | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const summary = await fetchMyConversation();
      setConversation(summary);
      setStatus(summary ? 'ready' : 'error');
    } catch {
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    setStatus('loading');
    (async () => {
      try {
        await getMyConversationId();
        if (!active) return;
        await refresh();
      } catch {
        if (active) setStatus('error');
      }
    })();

    return () => {
      active = false;
    };
  }, [userId, refresh, attempt]);

  // Follow the conversation row: a status change or an assignment shows up here.
  const conversationId = conversation?.id ?? null;
  useEffect(() => {
    if (!conversationId) return;
    const client = requireSupabase();
    const channel = client
      .channel(`golpo:my-conversation:${conversationId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversations', filter: `id=eq.${conversationId}` },
        () => void refresh(),
      )
      .subscribe((nextStatus) => {
        if (nextStatus === 'SUBSCRIBED') void refresh();
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [conversationId, refresh]);

  const clearUnread = useCallback(() => {
    setConversation((current) =>
      current && current.unread_count > 0 ? { ...current, unread_count: 0 } : current,
    );
  }, []);

  return {
    conversation,
    status,
    refresh,
    reload: () => setAttempt((value) => value + 1),
    clearUnread,
  };
}
