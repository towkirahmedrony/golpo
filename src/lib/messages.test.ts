import { describe, expect, it } from 'vitest';
import { isStartsNewDay, sortMessages, upsertMessage } from './messages';
import type { ChatMessage } from '../types/db';

function message(overrides: Partial<ChatMessage> & Pick<ChatMessage, 'id' | 'created_at'>): ChatMessage {
  return {
    conversation_id: 'c1',
    sender_id: 'u1',
    sender_role: 'user',
    client_id: overrides.id,
    body: 'hello',
    updated_at: null,
    deleted_at: null,
    reply_to_id: null,
    attachment_count: 0,
    status: 'sent',
    attachments: [],
    reactions: [],
    replyTo: null,
    ...overrides,
  };
}

describe('upsertMessage', () => {
  it('adds a message that is not in the list', () => {
    const list = [message({ id: 'a', created_at: '2026-01-01T10:00:00Z' })];
    const next = upsertMessage(list, message({ id: 'b', created_at: '2026-01-01T10:01:00Z' }));

    expect(next.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('replaces the optimistic row when the server copy arrives by client id', () => {
    const pending = message({
      id: 'pending-1',
      client_id: 'client-1',
      created_at: '2026-01-01T10:00:00Z',
      status: 'pending',
    });
    const saved = message({
      id: 'server-1',
      client_id: 'client-1',
      created_at: '2026-01-01T10:00:01Z',
      status: 'sent',
    });

    const next = upsertMessage([pending], saved);

    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ id: 'server-1', status: 'sent', client_id: 'client-1' });
  });

  it('ignores a duplicate Realtime event for a message already in the list', () => {
    const row = message({ id: 'server-1', client_id: 'client-1', created_at: '2026-01-01T10:00:00Z' });
    const next = upsertMessage([row], { ...row });

    expect(next).toHaveLength(1);
  });

  it('keeps messages from two senders separate even with the same text', () => {
    const mine = message({ id: 'a', client_id: 'x', sender_id: 'u1', created_at: '2026-01-01T10:00:00Z' });
    const theirs = message({ id: 'b', client_id: 'x', sender_id: 'u2', created_at: '2026-01-01T10:00:01Z' });

    const next = upsertMessage([mine], theirs);

    expect(next.map((item) => item.id)).toEqual(['a', 'b']);
  });
});

describe('sortMessages', () => {
  it('orders by timestamp and keeps a stable tie-breaker on id', () => {
    const later = message({ id: 'b', created_at: '2026-01-01T10:02:00Z' });
    const first = message({ id: 'a', created_at: '2026-01-01T10:00:00Z' });
    const sameTime = message({ id: 'c', created_at: '2026-01-01T10:00:00Z' });

    expect(sortMessages([later, sameTime, first]).map((item) => item.id)).toEqual(['a', 'c', 'b']);
  });
});

describe('isStartsNewDay', () => {
  it('is true for the first message', () => {
    expect(isStartsNewDay(undefined, message({ id: 'a', created_at: '2026-01-01T10:00:00Z' }))).toBe(true);
  });

  it('is false inside the same day and true across midnight', () => {
    // Built from local time so the assertion holds in every timezone.
    const morning = message({ id: 'a', created_at: new Date(2026, 0, 1, 8, 0).toISOString() });
    const evening = message({ id: 'b', created_at: new Date(2026, 0, 1, 20, 0).toISOString() });
    const nextDay = message({ id: 'c', created_at: new Date(2026, 0, 2, 9, 0).toISOString() });

    expect(isStartsNewDay(morning, evening)).toBe(false);
    expect(isStartsNewDay(evening, nextDay)).toBe(true);
  });
});
