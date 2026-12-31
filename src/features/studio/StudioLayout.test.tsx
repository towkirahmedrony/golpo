import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '../../hooks/useTheme';
import { ToastProvider } from '../../components/ui/Toast';
import { StudioLayout } from './StudioLayout';
import { AdminOnly } from './StudioGuard';
import type { StaffRole } from '../../types/db';

const state: { role: StaffRole | null; loading: boolean } = { role: 'moderator', loading: false };

vi.mock('../support/useStaffRole', () => ({
  useStaffRole: () => state,
}));

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'signed-in',
    userId: '11111111-1111-4111-8111-111111111111',
    email: 'desk@test.local',
    profile: { id: 'desk', display_name: 'Desk Person', avatar_path: null },
    refreshProfile: async () => {},
    signOut: async () => {},
  }),
}));

function renderAt(path: string) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={<p>user support chat</p>} />
            <Route path="/studio" element={<StudioLayout />}>
              <Route index element={<p>studio overview</p>} />
              <Route
                path="users"
                element={
                  <AdminOnly>
                    <p>account list</p>
                  </AdminOnly>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe('Studio access', () => {
  it('sends a non-staff account back to its own support chat', () => {
    state.role = null;
    renderAt('/studio');
    expect(screen.getByText('user support chat')).toBeTruthy();
  });

  it('shows a moderator the inbox and no admin section', () => {
    state.role = 'moderator';
    renderAt('/studio');
    expect(screen.getByText('studio overview')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Inbox' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
  });

  it('refuses an admin screen to a moderator', () => {
    state.role = 'moderator';
    renderAt('/studio/users');
    expect(screen.getByText('This part of Studio is for admins')).toBeTruthy();
    expect(screen.queryByText('account list')).toBeNull();
  });

  it('lets an admin reach the admin screens', () => {
    state.role = 'admin';
    renderAt('/studio/users');
    expect(screen.getByText('account list')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Users' }).length).toBeGreaterThan(0);
  });
});
