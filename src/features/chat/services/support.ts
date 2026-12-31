import { requireSupabase } from '../../../lib/supabase';
import { ATTACHMENT_BUCKET, extensionFor, imageSize } from '../../../lib/attachments';
import { newClientId } from '../../../lib/uuid';
import type {
  ConversationStatus,
  InboxConversation,
  InternalNoteRow,
  MessageAttachment,
  MessageRow,
  StaffMember,
  StaffRole,
  SupportConversation,
} from '../../../types/db';

export const MESSAGE_PAGE_SIZE = 30;

/**
 * Everything a message shows: its attachments, its reactions, and the message it
 * quotes.
 */
const MESSAGE_SELECT = `
  id, conversation_id, sender_id, sender_role, client_id, body, created_at, updated_at,
  deleted_at, reply_to_id, attachment_count,
  message_attachments (id, message_id, storage_path, file_name, mime_type, size_bytes, width, height, created_at),
  message_reactions (message_id, user_id, emoji, created_at),
  reply_to:messages!messages_reply_to_id_fkey (
    id, sender_id, body, created_at, attachment_count,
    message_attachments (id, message_id, storage_path, file_name, mime_type, size_bytes, width, height, created_at)
  )
`;

// ---------------------------------------------------------------------------
// The user's side
// ---------------------------------------------------------------------------

/** The caller's support thread, created the first time they open it. */
export async function getMyConversationId(): Promise<string> {
  const { data, error } = await requireSupabase().rpc('get_or_create_my_conversation');
  if (error) throw error;
  if (!data) throw new Error('Conversation was not created.');
  return data as string;
}

export async function fetchMyConversation(): Promise<SupportConversation | null> {
  const { data, error } = await requireSupabase().rpc('list_my_conversation');
  if (error) throw error;
  const rows = (data ?? []) as SupportConversation[];
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// The staff side
// ---------------------------------------------------------------------------

/** The signed-in account's staff role, or null when they are an ordinary user. */
export async function fetchStaffRole(userId: string): Promise<StaffRole | null> {
  const { data, error } = await requireSupabase()
    .from('staff_members')
    .select('role')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return ((data as { role?: StaffRole } | null)?.role ?? null) as StaffRole | null;
}

/** The staff roster an admin assigns work from. */
export async function fetchStaffRoster(): Promise<StaffMember[]> {
  const { data, error } = await requireSupabase()
    .from('staff_members')
    .select('user_id, role, profile:profiles!staff_members_user_id_fkey(display_name, avatar_path)')
    .order('role', { ascending: true });
  if (error) throw error;

  return ((data ?? []) as unknown as RosterRow[]).map((row) => ({
    user_id: row.user_id,
    role: row.role,
    display_name: row.profile?.display_name ?? 'Staff',
    avatar_path: row.profile?.avatar_path ?? null,
  }));
}

type RosterRow = {
  user_id: string;
  role: StaffRole;
  profile: { display_name: string; avatar_path: string | null } | null;
};

export async function fetchInbox(): Promise<InboxConversation[]> {
  const { data, error } = await requireSupabase().rpc('list_support_inbox');
  if (error) throw error;
  return (data ?? []) as InboxConversation[];
}

/** Hand a conversation to a staff member, or clear the assignment with null. */
export async function assignConversation(
  conversationId: string,
  staffId: string | null,
): Promise<void> {
  const { error } = await requireSupabase().rpc('assign_conversation', {
    p_conversation: conversationId,
    p_staff: staffId,
  });
  if (error) throw error;
}

export async function setConversationStatus(
  conversationId: string,
  status: ConversationStatus,
): Promise<void> {
  const { error } = await requireSupabase().rpc('set_conversation_status', {
    p_conversation: conversationId,
    p_status: status,
  });
  if (error) throw error;
}

export async function fetchInternalNotes(conversationId: string): Promise<InternalNoteRow[]> {
  const { data, error } = await requireSupabase()
    .from('conversation_internal_notes')
    .select('id, conversation_id, author_id, body, created_at, author:profiles!conversation_internal_notes_author_id_fkey(display_name)')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });
  if (error) throw error;

  return ((data ?? []) as unknown as NoteRow[]).map((row) => ({
    id: row.id,
    conversation_id: row.conversation_id,
    author_id: row.author_id,
    body: row.body,
    created_at: row.created_at,
    author_name: row.author?.display_name ?? 'Staff',
  }));
}

type NoteRow = {
  id: string;
  conversation_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author: { display_name: string } | null;
};

export async function addInternalNote(
  conversationId: string,
  authorId: string,
  body: string,
): Promise<InternalNoteRow> {
  const { data, error } = await requireSupabase()
    .from('conversation_internal_notes')
    .insert({ conversation_id: conversationId, author_id: authorId, body })
    .select('id, conversation_id, author_id, body, created_at')
    .single();
  if (error) throw error;
  const row = data as Omit<InternalNoteRow, 'author_name'>;
  return { ...row, author_name: 'You' };
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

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
 * function decides the sender's role from the account, checks the reply target
 * and the attachment folder, and writes both rows together.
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

/** Display names for the accounts in this workspace, used to label who wrote a reply. */
export async function fetchProfileNames(): Promise<Record<string, string>> {
  const { data, error } = await requireSupabase().from('profiles').select('id, display_name');
  if (error) throw error;
  return Object.fromEntries(
    ((data ?? []) as { id: string; display_name: string }[]).map((row) => [row.id, row.display_name]),
  );
}

/** Move the caller's read cursor to now. Staff and the conversation's user both use this. */
export async function markConversationRead(conversationId: string, userId: string): Promise<void> {
  const { error } = await requireSupabase()
    .from('conversation_reads')
    .upsert(
      { conversation_id: conversationId, user_id: userId, last_read_at: new Date().toISOString() },
      { onConflict: 'conversation_id,user_id' },
    );
  if (error) throw error;
}
