import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import { getStorageMode, type StorageMode } from '@/lib/config';

interface AuthState {
  user: { id: string; email?: string } | null;
  loading: boolean;
  isAnonymous: boolean;
  storageMode: StorageMode;
}

interface AuthContextValue extends AuthState {
  signInWithEmail: (email: string, password: string) => Promise<{ error: string | null }>;
  signUpWithEmail: (email: string, password: string) => Promise<{ error: string | null }>;
  signInAnonymously: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    isAnonymous: false,
    storageMode: 'local',
  });

  useEffect(() => {
    getStorageMode().then(async (mode) => {
      if (mode === 'local') {
        setState({
          user: { id: 'local-user' },
          loading: false,
          isAnonymous: false,
          storageMode: 'local',
        });
      } else {
        try {
          const { supabase } = await import('@/lib/supabase');
          const { data: { session } } = await supabase.auth.getSession();
          setState({
            user: session?.user ? { id: session.user.id, email: session.user.email } : null,
            loading: false,
            isAnonymous: session?.user?.is_anonymous ?? false,
            storageMode: 'cloud',
          });

          supabase.auth.onAuthStateChange((_event, session) => {
            setState(prev => ({
              ...prev,
              user: session?.user ? { id: session.user.id, email: session.user.email } : null,
              loading: false,
              isAnonymous: session?.user?.is_anonymous ?? false,
            }));
          });
        } catch {
          setState({ user: null, loading: false, isAnonymous: false, storageMode: 'cloud' });
        }
      }
    });
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (state.storageMode === 'local') return { error: 'Local mode does not support email login' };
    const { supabase } = await import('@/lib/supabase');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  }, [state.storageMode]);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    if (state.storageMode === 'local') return { error: 'Local mode does not support email signup' };
    const { supabase } = await import('@/lib/supabase');
    const { error } = await supabase.auth.signUp({ email, password });
    return { error: error?.message ?? null };
  }, [state.storageMode]);

  const signInAnonymously = useCallback(async () => {
    if (state.storageMode === 'local') return { error: 'Local mode does not need login' };
    const { supabase } = await import('@/lib/supabase');
    const { error } = await supabase.auth.signInAnonymously();
    return { error: error?.message ?? null };
  }, [state.storageMode]);

  const signOut = useCallback(async () => {
    if (state.storageMode === 'cloud') {
      const { supabase } = await import('@/lib/supabase');
      await supabase.auth.signOut();
    }
  }, [state.storageMode]);

  return (
    <AuthContext.Provider
      value={{ ...state, signInWithEmail, signUpWithEmail, signInAnonymously, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
