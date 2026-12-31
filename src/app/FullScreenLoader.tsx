import { BrandMark } from '../components/layout/Brand';

export function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-live="polite">
      <BrandMark className="h-10 w-10 animate-pulse" />
      <span className="sr-only">Loading Golpo</span>
    </div>
  );
}
