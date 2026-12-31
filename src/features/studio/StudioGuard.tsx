import type { ReactNode } from 'react';
import { StudioPage } from './StudioBits';
import { useStudio } from './StudioContext';

/**
 * Hides an admin screen from a moderator. This is a convenience, not the
 * security boundary: every admin call is refused by the database.
 */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useStudio();

  if (!isAdmin) {
    return (
      <StudioPage>
        <div className="rounded-2xl border border-border bg-surface px-5 py-8 text-center">
          <p className="text-sm font-medium text-ink">This part of Studio is for admins</p>
          <p className="mt-1 text-sm text-muted">
            Your account can work the inbox. Ask an admin if you need more.
          </p>
        </div>
      </StudioPage>
    );
  }

  return <>{children}</>;
}
