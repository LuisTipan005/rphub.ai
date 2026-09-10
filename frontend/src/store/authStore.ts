import { create } from 'zustand';
import type { UserRead } from '../types/user';

interface AuthState {
  accessToken: string | null;
  user: UserRead | null;
  status: 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

  setAccessToken: (token: string | null) => void;
  setUser: (user: UserRead | null) => void;
  setStatus: (status: 'idle' | 'loading' | 'authenticated' | 'unauthenticated') => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  status: 'loading', // Initial status is loading to prevent redirect flashes on mount

  setAccessToken: (token) => set({ accessToken: token }),
  setUser: (user) => set({ user }),
  setStatus: (status) => set({ status }),
  logout: () => set({ accessToken: null, user: null, status: 'unauthenticated' }),
}));
