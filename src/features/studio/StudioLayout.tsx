import { useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ChartColumn,
  Inbox,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  UserCog,
  X,
} from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { BrandMark, BrandWordmark } from '../../components/layout/Brand';
import { FullScreenLoader } from '../../app/FullScreenLoader';
import { cn } from '../../lib/cn';
import { useAuth } from '../auth/AuthProvider';
import { ProfileDialog } from '../profile/ProfileDialog';
import { useStaffRole } from '../support/useStaffRole';
import { StudioProvider } from './StudioContext';

type NavItem = {
  to: string;
  label: string;
  icon: typeof Inbox;
  adminOnly?: boolean;
  end?: boolean;
};

const NAV: NavItem[] = [
  { to: '/studio', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/studio/inbox', label: 'Inbox', icon: Inbox },
  { to: '/studio/users', label: 'Users', icon: Users, adminOnly: true },
  { to: '/studio/team', label: 'Team', icon: UserCog, adminOnly: true },
  { to: '/studio/analytics', label: 'Analytics', icon: ChartColumn, adminOnly: true },
  { to: '/studio/settings', label: 'Settings', icon: Settings, adminOnly: true },
];

/**
 * The Studio shell: its own sidebar, header and account menu, apart from the
 * user's support chat. The sidebar and the drawer are the same links, so a
 * phone and a desktop reach every screen the same way.
 */
export function StudioLayout() {
  const { userId, profile } = useAuth();
  const { role, loading } = useStaffRole(userId);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const location = useLocation();

  // Any navigation closes the drawer, so the next screen is never hidden behind it.
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  if (!userId) return null;
  if (loading) return <FullScreenLoader />;
  if (!role) return <Navigate to="/" replace />;

  const items = NAV.filter((item) => !item.adminOnly || role === 'admin');
  const current = [...items]
    .sort((a, b) => b.to.length - a.to.length)
    .find((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`));

  const links = (
    <nav className="flex flex-col gap-0.5 px-3" aria-label="Studio">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            cn(
              'flex h-10 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors duration-150',
              isActive
                ? 'bg-accent-soft font-medium text-accent'
                : 'text-muted hover:bg-surface-2 hover:text-ink',
            )
          }
        >
          <item.icon size={17} aria-hidden="true" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <StudioProvider userId={userId} role={role}>
      <div className="flex h-dvh overflow-hidden bg-bg">
        <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface lg:flex">
          <div className="flex items-baseline gap-2 px-5 pt-5 pb-4">
            <BrandWordmark showBengali={false} />
            <span className="text-[11px] font-medium tracking-wide text-muted uppercase">Studio</span>
          </div>
          {links}
          <div className="mt-auto flex items-center gap-2 border-t border-border px-5 py-4">
            <ShieldCheck size={15} className="shrink-0 text-muted" aria-hidden="true" />
            <span className="min-w-0 text-xs text-muted">
              Signed in as {role === 'admin' ? 'admin' : 'moderator'}
            </span>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-surface px-3 sm:px-4">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open Studio navigation"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink lg:hidden"
            >
              <Menu size={20} aria-hidden="true" />
            </button>

            <span className="flex items-center gap-2 lg:hidden">
              <BrandMark className="h-7 w-7" />
              <span className="text-sm font-medium text-ink">Studio</span>
            </span>

            <h1 className="hidden min-w-0 truncate text-[15px] font-medium text-ink lg:block">
              {current?.label ?? 'Studio'}
            </h1>

            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="ml-auto flex h-10 items-center gap-2 rounded-full pr-1 pl-1 transition-colors duration-150 hover:bg-surface-2"
              aria-label="Account and appearance"
            >
              <Avatar name={profile?.display_name ?? '?'} path={profile?.avatar_path ?? null} size="sm" />
              <span className="hidden max-w-[10rem] truncate text-sm text-ink sm:block">
                {profile?.display_name ?? 'Staff'}
              </span>
            </button>
          </header>

          <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <Outlet />
          </main>
        </div>

        {drawerOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-ink/40"
              aria-label="Close Studio navigation"
              onClick={() => setDrawerOpen(false)}
            />
            <div className="relative flex h-full w-72 max-w-[82%] flex-col border-r border-border bg-surface pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-panel">
              <div className="flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-4">
                <span className="flex items-baseline gap-2">
                  <BrandWordmark showBengali={false} />
                  <span className="text-[11px] font-medium tracking-wide text-muted uppercase">
                    Studio
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close Studio navigation"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              {links}
              <p className="mt-auto px-5 pt-6 text-xs text-muted">
                Signed in as {role === 'admin' ? 'admin' : 'moderator'}
              </p>
            </div>
          </div>
        ) : null}

        <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
      </div>
    </StudioProvider>
  );
}
