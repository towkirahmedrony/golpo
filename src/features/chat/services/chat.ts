import { requireSupabase } from '../../../lib/supabase';
import { supabaseAnonKey, supabaseUrl } from '../../../lib/env';
import type { ConversationSummary, Message, Profile } from '../../../types/db';

export const MESSAGE_PAGE_SIZE = 30;

export async function fetchConversations(): Promise<ConversationSummary[]> {
  const { data, error } = await requireSupabase().rpc('list_conversations');
  if (error) throw error;
  return (data ?? []) as ConversationSummary[];
}

export async function fetchConversation(conversationId: string): Promise<ConversationSummary | null> {
  const list = await fetchConversations();
  return list.find((item) => item.id === conversationId) ?? null;
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await requireSupabase()
    .from('profiles')
    .select('id, display_name, avatar_path, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data as Profile | null) ?? null;
}

/** Escape the characters that carry meaning inside a PostgREST `ilike` filter. */
function likePattern(query: string): string {
  const cleaned = query.replace(/[,()*\\]/g, ' ').trim();
  return `%${cleaned.replace(/[%_]/g, (char) => `\\${char}`)}%`;
}

export async function searchProfiles(query: string, excludeUserId: string): Promise<Profile[]> {
  let request = requireSupabase()
    .from('profiles')
    .select('id, display_name, avatar_path, created_at, updated_at')
    .neq('id', excludeUserId)
    .order('display_name', { ascending: true })
    .limit(20);

  const trimmed = query.trim();
  if (trimmed.length > 0) {
    request = request.ilike('display_name', likePattern(trimmed));
  }

  const { data, error } = await request;
  if (error) throw error;
  return (data ?? []) as Profile[];
}

/**
 * Start (or reopen) a one-to-one conversation.
 *
 * The trusted Edge Function is asked first; if it is not deployed the same
 * operation falls back to the SQL function, which enforces the same rules.
 */
export async function startConversation(otherUserId: string): Promise<string> {
  const client = requireSupabase();

  if (supabaseUrl) {
    const { data: sessionData } = await client.auth.getSession();
    const token = sessionData.session?.access_token ?? null;
    if (token) {
      try {
        const response = await fetch(`${supabaseUrl}/functions/v1/create-conversation`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            apikey: supabaseAnonKey,
          },
          body: JSON.stringify({ userId: otherUserId }),
        });
        if (response.ok) {
          const payload = (await response.json()) as { conversationId?: string };
          if (payload.conversationId) return payload.conversationId;
        }
      } catch {
        // Offline or function not deployed: the database function below is the same operation.
      }
    }
  }

  const { data, error } = await client.rpc('get_or_create_direct_conversation', {
    p_other_user: otherUserId,
  });
  if (error) throw error;
  return data as string;
}

export async function fetchMessages(
  conversationId: string,
  before: { created_at: string; id: string } | null,
  limit = MESSAGE_PAGE_SIZE,
): Promise<Message[]> {
  let request = requireSupabase()
    .from('messages')
    .select('id, conversation_id, sender_id, client_id, body, created_at, updated_at, deleted_at')
    .eq('conversation_id', conversationId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);

  // Keyset pagination: two messages can share a timestamp, so the id breaks the
  // tie exactly the way the ORDER BY above does. A plain `created_at <` bound
  // would drop the older row of such a pair.
  if (before) {
    request = request.or(
      `created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`,
    );
  }

  const { data, error } = await request;
  if (error) throw error;
  return ((data ?? []) as Message[]).reverse();
}

export type SendMessageInput = {
  conversationId: string;
  senderId: string;
  body: string;
  clientId: string;
};

export async function sendMessage(input: SendMessageInput): Promise<Message> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('messages')
    .insert({
      conversation_id: input.conversationId,
      sender_id: input.senderId,
      body: input.body,
      client_id: input.clientId,
    })
    .select('id, conversation_id, sender_id, client_id, body, created_at, updated_at, deleted_at')
    .single();

  if (error) {
    // 23505 means an earlier attempt of this same send already succeeded.
    if ('code' in error && error.code === '23505') {
      const { data: existing, error: fetchError } = await client
        .from('messages')
        .select('id, conversation_id, sender_id, client_id, body, created_at, updated_at, deleted_at')
        .eq('sender_id', input.senderId)
        .eq('client_id', input.clientId)
        .maybeSingle();
      if (!fetchError && existing) return existing as Message;
    }
    throw error;
  }

  return data as Message;
}

export async function markConversationRead(conversationId: string, userId: string): Promise<void> {
  const { error } = await requireSupabase()
    .from('conversation_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);
  if (error) throw error;
}
