import { useEffect, useState } from 'react';
import { fetchStaffRole } from '../chat/services/support';
import type { StaffRole } from '../../types/db';

type StaffRoleState = {
  role: StaffRole | null;
  loading: boolean;
};

/**
 * The signed-in account's staff role, read from `staff_members`. The database
 * enforces every staff permission, so this only decides which screen to show:
 * a user opening `/inbox` still gets nothing back from the server.
 */
export function useStaffRole(userId: string | null): StaffRoleState {
  const [state, setState] = useState<StaffRoleState>({ role: null, loading: true });

  useEffect(() => {
    if (!userId) {
      setState({ role: null, loading: false });
      return;
    }

    let active = true;
    setState((current) => ({ ...current, loading: true }));

    fetchStaffRole(userId)
      .then((role) => {
        if (active) setState({ role, loading: false });
      })
      .catch(() => {
        // A failed lookup is treated as "not staff": the inbox is behind it.
        if (active) setState({ role: null, loading: false });
      });

    return () => {
      active = false;
    };
  }, [userId]);

  return state;
}
