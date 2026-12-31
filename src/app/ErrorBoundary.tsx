import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BrandMark } from '../components/layout/Brand';
import { Button } from '../components/ui/Button';

type Props = { children: ReactNode };
type State = { failed: boolean };

/**
 * Last line of defence: if a screen throws while rendering, the person gets a
 * way back instead of a blank page.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // The message, not the stack: no tokens or personal data land in the console.
    console.error('Golpo could not render this screen:', error.message, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;

    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <BrandMark className="h-11 w-11" />
        <h1 className="font-display text-xl font-semibold text-ink">Golpo hit a snag</h1>
        <p className="max-w-xs text-sm text-muted">
          Something on this screen broke while drawing. Reloading usually brings it back.
        </p>
        <Button size="sm" onClick={() => window.location.reload()}>
          Reload Golpo
        </Button>
      </main>
    );
  }
}
