import { create } from 'zustand';
import type { UserRead } from '../types/user';

const tabAccountKey = 'rphub.tab-account-id';

export function getTabAccount(): string | null {
  try { return sessionStorage.getItem(tabAccountKey); } catch { return null; }
}

interface AuthState {
  accessToken: string | null;
  user: UserRead | null;
  status: 'idle' | 'loading' | 'authenticated' | 'unauthenticated';
  sessionNotice: string | null;

  setAccessToken: (token: string | null) => void;
  setUser: (user: UserRead | null) => void;
  setStatus: (status: 'idle' | 'loading' | 'authenticated' | 'unauthenticated') => void;
  logout: (notice?: string) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  sessionNotice: null,
  status: 'loading', // Initial status is loading to prevent redirect flashes on mount

  setAccessToken: (token) => set({ accessToken: token }),
  setUser: (user) => {
    if (user) {
      try { sessionStorage.setItem(tabAccountKey, user.id); } catch { /* La pestaña puede bloquear el almacenamiento. */ }
    }
    set({ user, sessionNotice: null });
  },
  setStatus: (status) => set({ status }),
  logout: notice => set({ accessToken: null, user: null, status: 'unauthenticated', sessionNotice: notice ?? null }),
}));
