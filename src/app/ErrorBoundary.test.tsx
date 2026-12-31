import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

function Explode(): never {
  throw new Error('render failed');
}

describe('ErrorBoundary', () => {
  it('shows a way back instead of a blank screen', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Explode />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('button', { name: 'Reload Golpo' })).toBeTruthy();
    logged.mockRestore();
  });

  it('renders children untouched while nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>All good</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText('All good')).toBeTruthy();
  });
});
