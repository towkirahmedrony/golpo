import type { ChatMessage, Message } from '../types/db';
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

export function toSent(row: Message): ChatMessage {
  return { ...row, status: 'sent' };
}

export function isStartsNewDay(previous: ChatMessage | undefined, current: ChatMessage): boolean {
  if (!previous) return true;
  return !isSameDay(previous.created_at, current.created_at);
}
