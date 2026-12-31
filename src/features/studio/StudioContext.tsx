import { createContext, useContext, type ReactNode } from 'react';
import type { StaffRole } from '../../types/db';

type StudioValue = {
  userId: string;
  role: StaffRole;
  /** Admins manage people and settings; moderators work the inbox. */
  isAdmin: boolean;
};

const StudioContext = createContext<StudioValue | null>(null);

export function StudioProvider({
  userId,
  role,
  children,
}: {
  userId: string;
  role: StaffRole;
  children: ReactNode;
}) {
  return (
    <StudioContext.Provider value={{ userId, role, isAdmin: role === 'admin' }}>
      {children}
    </StudioContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStudio(): StudioValue {
  const value = useContext(StudioContext);
  if (!value) throw new Error('useStudio must be used inside StudioProvider');
  return value;
}
