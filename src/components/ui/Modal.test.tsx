import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Modal } from './Modal';

function renderModal(onClose: () => void = () => {}) {
  render(
    <Modal open title="New conversation" onClose={onClose}>
      <button type="button">First</button>
      <button type="button">Last</button>
    </Modal>,
  );
}

describe('Modal', () => {
  it('closes when Escape is pressed', () => {
    const onClose = vi.fn();
    renderModal(onClose);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('moves focus into the dialog when it opens', () => {
    renderModal();

    expect(document.activeElement).toBe(screen.getByRole('dialog'));
  });

  it('wraps Tab from the last control back to the first', () => {
    renderModal();
    const close = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByRole('button', { name: 'Last' });

    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });

    expect(document.activeElement).toBe(close);
  });

  it('wraps Shift+Tab from the first control to the last', () => {
    renderModal();
    const close = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByRole('button', { name: 'Last' });

    close.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });

    expect(document.activeElement).toBe(last);
  });

  it('hands focus back to the page after closing', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Open';
    document.body.append(trigger);
    trigger.focus();

    const { rerender } = render(
      <Modal open title="New conversation" onClose={() => {}}>
        <button type="button">First</button>
      </Modal>,
    );
    expect(document.activeElement).toBe(screen.getByRole('dialog'));

    rerender(
      <Modal open={false} title="New conversation" onClose={() => {}}>
        <button type="button">First</button>
      </Modal>,
    );

    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });
});
