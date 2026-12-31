import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MessageList } from './MessageList';
import type { ChatMessage } from '../../types/db';

const base = {
  conversation_id: 'c1',
  updated_at: null,
  deleted_at: null,
};

function build(overrides: Partial<ChatMessage>): ChatMessage {
  return {
    id: 'm1',
    sender_id: 'me',
    client_id: 'client-1',
    body: 'hello',
    // Same local day as the test run, so the day divider reads "Today".
    created_at: new Date().toISOString(),
    status: 'sent',
    ...base,
    ...overrides,
  };
}

describe('MessageList', () => {
  it('renders sent and received messages with their text', () => {
    render(
      <MessageList
        userId="me"
        onRetry={vi.fn()}
        messages={[
          build({ id: 'm1', sender_id: 'me', body: 'Are you free later?' }),
          build({ id: 'm2', sender_id: 'you', body: 'Yes, after eight.' }),
        ]}
      />,
    );

    expect(screen.getByText('Are you free later?')).toBeTruthy();
    expect(screen.getByText('Yes, after eight.')).toBeTruthy();
    expect(screen.getByText('Today')).toBeTruthy();
  });

  it('offers a retry for a failed message and calls back with its client id', () => {
    const onRetry = vi.fn();
    render(
      <MessageList
        userId="me"
        onRetry={onRetry}
        messages={[build({ id: 'pending-1', status: 'failed', body: 'Did it send?' })]}
      />,
    );

    const retry = screen.getByRole('button', { name: /not sent\. retry/i });
    retry.click();
    expect(onRetry).toHaveBeenCalledWith('client-1');
  });

  it('announces a pending message as sending', () => {
    render(
      <MessageList
        userId="me"
        onRetry={vi.fn()}
        messages={[build({ id: 'pending-1', status: 'pending', body: 'One moment' })]}
      />,
    );

    expect(screen.getByText('Sending')).toBeTruthy();
  });
});
