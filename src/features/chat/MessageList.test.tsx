import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MessageList } from './MessageList';
import type { ChatMessage } from '../../types/db';

function build(overrides: Partial<ChatMessage>): ChatMessage {
  return {
    id: 'm1',
    conversation_id: 'c1',
    sender_id: 'me',
    sender_role: 'user',
    client_id: 'client-1',
    body: 'hello',
    // Same local day as the test run, so the day divider reads "Today".
    created_at: new Date().toISOString(),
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

const baseProps = {
  userId: 'me',
  resolveName: () => 'Tarik',
  otherLastReadAt: null,
  onRetry: vi.fn(),
  onReact: vi.fn(),
  onReply: vi.fn(),
  onOpenImage: vi.fn(),
  onJumpTo: vi.fn(),
};

describe('MessageList', () => {
  it('renders sent and received messages with their text', () => {
    render(
      <MessageList
        {...baseProps}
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

  it('names the sender of a received message', () => {
    render(
      <MessageList
        {...baseProps}
        messages={[build({ id: 'm1', sender_id: 'you', sender_role: 'staff', body: 'On it.' })]}
      />,
    );

    expect(screen.getByText('Tarik')).toBeTruthy();
  });

  it('offers a retry for a failed message and calls back with its client id', () => {
    const onRetry = vi.fn();
    render(
      <MessageList
        {...baseProps}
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
        {...baseProps}
        messages={[build({ id: 'pending-1', status: 'pending', body: 'One moment' })]}
      />,
    );

    expect(screen.getByText('Sending')).toBeTruthy();
  });

  it('shows a sent tick, and a read tick once the other person has read it', () => {
    const now = new Date().toISOString();
    const { rerender } = render(
      <MessageList {...baseProps} messages={[build({ id: 'm1', created_at: now })]} />,
    );
    expect(screen.getByText('Sent')).toBeTruthy();

    rerender(
      <MessageList
        {...baseProps}
        otherLastReadAt={new Date(Date.now() + 1000).toISOString()}
        messages={[build({ id: 'm1', created_at: now })]}
      />,
    );
    expect(screen.getByText('Read')).toBeTruthy();
  });

  it('counts reactions and calls back when one is tapped', () => {
    const onReact = vi.fn();
    render(
      <MessageList
        {...baseProps}
        onReact={onReact}
        messages={[
          build({
            id: 'm1',
            reactions: [
              { message_id: 'm1', user_id: 'you', emoji: '👍', created_at: new Date().toISOString() },
            ],
          }),
        ]}
      />,
    );

    const chip = screen.getByRole('button', { name: /👍 1\. Tarik/ });
    chip.click();
    expect(onReact).toHaveBeenCalledWith('m1', '👍');
  });

  it('opens the picker and reacts with the chosen emoji', () => {
    const onReact = vi.fn();
    render(
      <MessageList {...baseProps} onReact={onReact} messages={[build({ id: 'm1' })]} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'React to this message' }));
    fireEvent.click(screen.getByRole('button', { name: 'React with ❤️' }));

    expect(onReact).toHaveBeenCalledWith('m1', '❤️');
  });

  it('shows the quoted message in a reply and jumps to it when clicked', () => {
    const onJumpTo = vi.fn();
    render(
      <MessageList
        {...baseProps}
        onJumpTo={onJumpTo}
        messages={[
          build({
            id: 'm2',
            body: 'Yes, after eight.',
            reply_to_id: 'm1',
            replyTo: {
              id: 'm1',
              sender_id: 'you',
              body: 'Are you free later?',
              created_at: new Date().toISOString(),
              attachment_count: 0,
              attachments: [],
            },
          }),
        ]}
      />,
    );

    const quote = screen.getByRole('button', { name: /Are you free later\?/ });
    quote.click();
    expect(onJumpTo).toHaveBeenCalledWith('m1');
  });

  it('offers reply on a message and passes the whole message back', () => {
    const onReply = vi.fn();
    const message = build({ id: 'm1', body: 'hello' });
    render(<MessageList {...baseProps} onReply={onReply} messages={[message]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Reply to this message' }));
    expect(onReply).toHaveBeenCalledWith(message);
  });
});
