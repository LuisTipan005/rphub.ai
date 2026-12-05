import { useSyncExternalStore } from 'react';
import { useAuthStore } from '../store/authStore';

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};

export function useMutedWords() {
  const userId = useAuthStore(state => state.user?.id);
  const key = `rphub.muted-words.${userId}`;
  const value = useSyncExternalStore(subscribe, () => {
    if (!userId) return '';
    try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
  }, () => '');

  const terms = value.split('\n').map(normalize).filter(Boolean);
  return {
    value,
    isMuted: (...fields: (string | null | undefined)[]) => terms.length > 0 && fields.some(field => {
      const text = normalize(field ?? '');
      return terms.some(term => text.includes(term));
    }),
    save: (input: string) => {
      if (!userId) return false;
      try {
        const cleaned = [...new Set(input.split(/[,\n]/).map(term => term.trim()).filter(Boolean))].join('\n');
        if (cleaned) localStorage.setItem(key, cleaned);
        else localStorage.removeItem(key);
        listeners.forEach(listener => listener());
        return true;
      } catch {
        return false;
      }
    },
  };
}

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}
