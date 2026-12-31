/** Row types mirror the SQL schema in supabase/migrations. */

export type Profile = {
  id: string;
  display_name: string;
  avatar_path: string | null;
  created_at: string;
  updated_at: string;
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
  unread_count: number;
};

/** A message in the UI: server rows plus optimistic ones waiting for the server. */
export type ChatMessage = Message & {
  status: 'sent' | 'pending' | 'failed';
};
