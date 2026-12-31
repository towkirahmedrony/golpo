import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { requireSupabase } from '../../lib/supabase';
import { fetchInbox, fetchStaffRoster } from '../chat/services/support';
import type { InboxConversation, StaffMember, StaffRole } from '../../types/db';

type Status = 'loading' | 'ready' | 'error';

type InboxValue = {
  conversations: InboxConversation[];
  roster: StaffMember[];
  role: StaffRole;
  status: Status;
  error: string | null;
  refresh: () => Promise<void>;
  clearUnread: (conversationId: string) => void;
};

const InboxContext = createContext<InboxValue | null>(null);

const LOAD_ERROR = 'Golpo could not load the inbox.';

type ProviderProps = {
  userId: string;
  role: StaffRole;
  children: ReactNode;
};

/**
 * The shared staff inbox. Every staff member reads the same list, so the whole
 * list is re-read whenever a message or a conversation changes rather than
 * patched row by row: at this size that is one small query and no drift.
 */
export function InboxProvider({ userId, role, children }: ProviderProps) {
  const [conversations, setConversations] = useState<InboxConversation[]>([]);
  const [roster, setRoster] = useState<StaffMember[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, staff] = await Promise.all([fetchInbox(), fetchStaffRoster()]);
      setConversations(list);
      setRoster(staff);
      setStatus('ready');
      setError(null);
    } catch {
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
      setError(LOAD_ERROR);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, userId]);

  useEffect(() => {
    const client = requireSupabase();
    const changed = () => void refresh();

    const channel = client
      .channel('golpo:support-inbox')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, changed)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversations' }, changed)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations' }, changed)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_reads' }, changed)
      .subscribe((nextStatus) => {
        if (nextStatus === 'SUBSCRIBED') void refresh();
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [refresh]);

  const clearUnread = useCallback((conversationId: string) => {
    setConversations((current) =>
      current.map((item) =>
        item.id === conversationId && item.unread_count > 0 ? { ...item, unread_count: 0 } : item,
      ),
    );
  }, []);

  const value = useMemo<InboxValue>(
    () => ({ conversations, roster, role, status, error, refresh, clearUnread }),
    [conversations, roster, role, status, error, refresh, clearUnread],
  );

  return <InboxContext.Provider value={value}>{children}</InboxContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useInbox(): InboxValue {
  const value = useContext(InboxContext);
  if (!value) throw new Error('useInbox must be used inside InboxProvider');
  return value;
}
