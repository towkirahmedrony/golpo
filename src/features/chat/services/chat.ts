import { requireSupabase } from '../../../lib/supabase';
import { supabaseAnonKey, supabaseUrl } from '../../../lib/env';
import { ATTACHMENT_BUCKET, extensionFor, imageSize } from '../../../lib/attachments';
import { newClientId } from '../../../lib/uuid';
import type { ConversationSummary, MessageAttachment, MessageRow, Profile } from '../../../types/db';

export const MESSAGE_PAGE_SIZE = 30;

/**
 * Everything the chat shows about a message in one request: its attachments,
 * its reactions, and the message it quotes.
 */
const MESSAGE_SELECT = `
  id, conversation_id, sender_id, client_id, body, created_at, updated_at, deleted_at,
  reply_to_id, attachment_count,
  message_attachments (id, message_id, storage_path, file_name, mime_type, size_bytes, width, height, created_at),
  message_reactions (message_id, user_id, emoji, created_at),
  reply_to:messages!messages_reply_to_id_fkey (
    id, sender_id, body, created_at, attachment_count,
    message_attachments (id, message_id, storage_path, file_name, mime_type, size_bytes, width, height, created_at)
  )
`;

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
): Promise<MessageRow[]> {
  let request = requireSupabase()
    .from('messages')
    .select(MESSAGE_SELECT)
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
  return ((data ?? []) as unknown as MessageRow[]).reverse();
}

/** One message with its attachments, quote and reactions. */
export async function fetchMessage(messageId: string): Promise<MessageRow | null> {
  const { data, error } = await requireSupabase()
    .from('messages')
    .select(MESSAGE_SELECT)
    .eq('id', messageId)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as MessageRow | null) ?? null;
}

/** Attachments for messages that arrived over Realtime, which carries no relations. */
export async function fetchAttachmentsFor(messageIds: string[]): Promise<MessageAttachment[]> {
  if (messageIds.length === 0) return [];
  const { data, error } = await requireSupabase()
    .from('message_attachments')
    .select('id, message_id, storage_path, file_name, mime_type, size_bytes, width, height, created_at')
    .in('message_id', messageIds);
  if (error) throw error;
  return (data ?? []) as MessageAttachment[];
}

export type PendingAttachment = {
  /** Local id, used as the React key before the server assigns one. */
  key: string;
  file: File;
};

export type UploadedAttachment = {
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
};

/**
 * Upload one file into the conversation's folder in the private bucket.
 * The folder is the conversation id, which is what the storage policies check.
 */
export async function uploadAttachment(
  conversationId: string,
  file: File,
): Promise<UploadedAttachment> {
  const path = `${conversationId}/${newClientId()}.${extensionFor(file.type, file.name)}`;
  const { error } = await requireSupabase()
    .storage.from(ATTACHMENT_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;

  const { width, height } = await imageSize(file);
  return {
    storage_path: path,
    file_name: file.name.slice(0, 200),
    mime_type: file.type,
    size_bytes: file.size,
    width,
    height,
  };
}

/** Remove files that were uploaded for a message that never made it. */
export async function discardUploads(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await requireSupabase().storage.from(ATTACHMENT_BUCKET).remove(paths);
  } catch {
    // Leftover objects are private and harmless; the send itself already failed.
  }
}

export type SendMessageInput = {
  conversationId: string;
  clientId: string;
  body: string;
  replyToId?: string | null;
  attachments?: UploadedAttachment[];
};

/**
 * Write the message and its attachments in one trusted call. The database
 * function checks membership, the reply target and the attachment folder, and
 * writes both rows together.
 */
export async function sendMessage(input: SendMessageInput): Promise<MessageRow> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('send_message', {
    p_conversation: input.conversationId,
    p_client_id: input.clientId,
    p_body: input.body,
    p_attachments: input.attachments ?? [],
    p_reply_to: input.replyToId ?? null,
  });

  if (error) throw error;

  const saved = (Array.isArray(data) ? data[0] : data) as { id?: string } | null;
  if (!saved?.id) throw new Error('Message was not saved.');

  const row = await fetchMessage(saved.id);
  if (!row) throw new Error('Message was not saved.');
  return row;
}

export async function addReaction(messageId: string, userId: string, emoji: string): Promise<void> {
  const { error } = await requireSupabase()
    .from('message_reactions')
    .insert({ message_id: messageId, user_id: userId, emoji });
  // 23505: this person already reacted with this emoji, which is the end state we want.
  if (error && !('code' in error && error.code === '23505')) throw error;
}

export async function removeReaction(messageId: string, userId: string, emoji: string): Promise<void> {
  const { error } = await requireSupabase()
    .from('message_reactions')
    .delete()
    .eq('message_id', messageId)
    .eq('user_id', userId)
    .eq('emoji', emoji);
  if (error) throw error;
}

export async function markConversationRead(conversationId: string, userId: string): Promise<void> {
  const { error } = await requireSupabase()
    .from('conversation_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);
  if (error) throw error;
}
