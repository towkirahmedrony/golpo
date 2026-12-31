import { Monitor, Moon, Sun } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useTheme, type ThemeMode } from '../../hooks/useTheme';
import { StudioPage } from './StudioBits';

const THEMES: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

const ROLE_ROWS = [
  {
    role: 'Admin',
    can: 'Work the inbox, assign conversations to anyone, manage users and the team, see analytics and change these settings.',
  },
  {
    role: 'Moderator',
    can: 'Work the inbox, reply, change status, keep internal notes, and assign a free conversation to themselves or release it.',
  },
];

/** Administration settings for Studio. Only what the app can actually honour. */
export function StudioSettings() {
  const { mode, setMode } = useTheme();

  return (
    <StudioPage>
      <div className="flex flex-col gap-5">
        <section aria-label="Appearance" className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-ink">Appearance</h2>
          <div className="flex gap-2 rounded-2xl border border-border bg-surface p-3">
            {THEMES.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={mode === option.value}
                onClick={() => setMode(option.value)}
                className={cn(
                  'flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border text-sm transition-colors duration-150',
                  mode === option.value
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-muted hover:bg-surface-2 hover:text-ink',
                )}
              >
                <option.icon size={16} aria-hidden="true" />
                {option.label}
              </button>
            ))}
          </div>
        </section>

        <section aria-label="Roles" className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-ink">Roles</h2>
          <dl className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {ROLE_ROWS.map((row) => (
              <div key={row.role} className="flex flex-col gap-1 px-4 py-3">
                <dt className="text-sm font-medium text-ink">{row.role}</dt>
                <dd className="text-sm text-muted">{row.can}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted">
            The database enforces these rules, not the screen. The first admin is created by running
            supabase/bootstrap_first_admin.sql in the Supabase SQL Editor.
          </p>
        </section>
      </div>
    </StudioPage>
  );
}
