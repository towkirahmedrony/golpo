import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import type { Profile } from '../../types/db';
import { clearSessionEnded, markSessionEnded } from './sessionNotice';

type AuthStatus = 'loading' | 'signed-out' | 'signed-in';

type AuthValue = {
  status: AuthStatus;
  userId: string | null;
  email: string | null;
  profile: Profile | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

async function loadProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_path, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) return null;
  return (data as Profile | null) ?? null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const signingOutRef = useRef(false);

  const refreshProfile = useCallback(async () => {
    const userId = session?.user.id;
    if (!userId) {
      setProfile(null);
      return;
    }
    setProfile(await loadProfile(userId));
  }, [session?.user.id]);

  // Restore the stored session, then follow every auth change for the life of the app.
  useEffect(() => {
    if (!supabase) {
      setStatus('signed-out');
      return;
    }

    let active = true;
    let wasSignedIn = false;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      wasSignedIn = Boolean(data.session);
      setSession(data.session);
      setStatus(data.session ? 'signed-in' : 'signed-out');
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT' && wasSignedIn && !signingOutRef.current) {
        // The session ran out on its own, so the sign-in screen can say why.
        markSessionEnded();
      }
      if (nextSession) {
        wasSignedIn = true;
        clearSessionEnded();
      }
      setSession(nextSession);
      setStatus(nextSession ? 'signed-in' : 'signed-out');
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      return;
    }
    let active = true;
    void loadProfile(userId).then((next) => {
      if (active) setProfile(next);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    signingOutRef.current = true;
    try {
      await supabase.auth.signOut();
    } finally {
      signingOutRef.current = false;
    }
    setProfile(null);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      userId,
      email: session?.user.email ?? null,
      profile,
      refreshProfile,
      signOut,
    }),
    [status, userId, session?.user.email, profile, refreshProfile, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
