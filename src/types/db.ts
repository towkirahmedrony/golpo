/** Row types mirror the SQL schema in supabase/migrations. */

export type Profile = {
  id: string;
  display_name: string;
  avatar_path: string | null;
  created_at: string;
  updated_at: string;
};

export type StaffRole = 'admin' | 'moderator';

export type StaffMember = {
  user_id: string;
  role: StaffRole;
  display_name: string;
  avatar_path: string | null;
};

export type ConversationStatus = 'open' | 'pending' | 'resolved';

/** Who wrote a message, decided by the database and never by the browser. */
export type SenderRole = 'user' | 'staff';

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
  sender_role: SenderRole;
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

/** One row of the `list_my_conversation()` SQL function: the user's own thread. */
export type SupportConversation = {
  id: string;
  status: ConversationStatus;
  updated_at: string;
  last_message_at: string | null;
  last_message_body: string | null;
  last_message_sender_id: string | null;
  last_message_sender_role: SenderRole | null;
  last_message_attachment_count: number;
  unread_count: number;
  /** The latest moment any staff member read the thread. */
  staff_last_read_at: string | null;
};

/** One row of the `list_support_inbox()` SQL function: a conversation in the staff inbox. */
export type InboxConversation = {
  id: string;
  user_id: string;
  user_display_name: string;
  user_avatar_path: string | null;
  status: ConversationStatus;
  assigned_staff_id: string | null;
  assigned_staff_name: string | null;
  last_message_body: string | null;
  last_message_at: string | null;
  last_message_sender_id: string | null;
  last_message_sender_role: SenderRole | null;
  last_message_attachment_count: number;
  updated_at: string;
  unread_count: number;
};

export type InternalNote = {
  id: string;
  conversation_id: string;
  author_id: string;
  body: string;
  created_at: string;
};

/** An internal note with the name of the staff member who wrote it. */
export type InternalNoteRow = InternalNote & {
  author_name: string;
};

/** A message in the UI: server rows plus optimistic ones waiting for the server. */
export type ChatMessage = Message & {
  status: 'sent' | 'pending' | 'failed';
  attachments: MessageAttachment[];
  reactions: MessageReaction[];
  replyTo: ReplyPreview | null;
};
