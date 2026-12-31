/** Row types mirror the SQL schema in supabase/migrations. */

export type Profile = {
  id: string;
  display_name: string;
  avatar_path: string | null;
  created_at: string;
  updated_at: string;
};

export type MessageAttachment = {
  id: string;
  message_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
};

export type MessageReaction = {
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
};

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_id: string;
  body: string;
  created_at: string;
  updated_at: string | null;
  deleted_at: string | null;
  reply_to_id: string | null;
  attachment_count: number;
};

/** The quoted message a reply points at. */
export type ReplyPreview = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  attachment_count: number;
  attachments: MessageAttachment[];
};

/** A message as the database returns it, with its relations embedded. */
export type MessageRow = Message & {
  message_attachments: MessageAttachment[];
  message_reactions: MessageReaction[];
  reply_to: ReplyPreview | null;
};

/** One row of the `list_conversations()` SQL function. */
export type ConversationSummary = {
  id: string;
  type: 'direct';
  updated_at: string;
  other_user_id: string;
  other_display_name: string;
  other_avatar_path: string | null;
  last_message_body: string | null;
  last_message_at: string | null;
  last_message_sender_id: string | null;
  last_message_attachment_count: number;
  unread_count: number;
  other_last_read_at: string | null;
};

/** A message in the UI: server rows plus optimistic ones waiting for the server. */
export type ChatMessage = Message & {
  status: 'sent' | 'pending' | 'failed';
  attachments: MessageAttachment[];
  reactions: MessageReaction[];
  replyTo: ReplyPreview | null;
};
