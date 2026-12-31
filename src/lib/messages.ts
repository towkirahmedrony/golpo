import type { ChatMessage, Message, MessageRow, ReplyPreview } from '../types/db';
import { isSameDay } from './time';

export function compareMessages(a: ChatMessage, b: ChatMessage): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function sortMessages(messages: ChatMessage[]): ChatMessage[] {
  return [...messages].sort(compareMessages);
}

/**
 * Insert or replace a message. Two rows are the same message when they share a
 * server id, or when the same sender used the same client id (the optimistic row
 * and the row that comes back from the server or from Realtime).
 */
export function upsertMessage(messages: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  const index = messages.findIndex(
    (message) =>
      message.id === incoming.id ||
      (message.sender_id === incoming.sender_id && message.client_id === incoming.client_id),
  );

  if (index === -1) return sortMessages([...messages, incoming]);

  const next = [...messages];
  next[index] = incoming;
  return sortMessages(next);
}

/** A message row from the database, with its attachments, reactions and quote. */
export function toSent(row: MessageRow): ChatMessage {
  return {
    ...row,
    status: 'sent',
    attachments: row.message_attachments ?? [],
    reactions: row.message_reactions ?? [],
    replyTo: row.reply_to ?? null,
  };
}

/** A row that arrived over Realtime, which carries no embedded relations. */
export function fromRealtime(row: Message): ChatMessage {
  return {
    ...row,
    status: 'sent',
    attachments: [],
    reactions: [],
    replyTo: null,
  };
}

/** The quote shown above a reply, built from a message already on screen. */
export function replyPreviewOf(message: ChatMessage): ReplyPreview {
  return {
    id: message.id,
    sender_id: message.sender_id,
    body: message.body,
    created_at: message.created_at,
    attachment_count: message.attachments.length,
    attachments: message.attachments,
  };
}

export function isStartsNewDay(previous: ChatMessage | undefined, current: ChatMessage): boolean {
  if (!previous) return true;
  return !isSameDay(previous.created_at, current.created_at);
}

/** One line summary of a quoted message: its text, or what kind of file it is. */
export function quoteSummary(reply: ReplyPreview): string {
  const text = reply.body.trim();
  if (text) return text;
  const first = reply.attachments[0];
  if (!first) return 'Message';
  return first.mime_type.startsWith('image/') ? 'Photo' : first.file_name;
}
