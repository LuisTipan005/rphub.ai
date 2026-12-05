import axios from "axios";
import { getTabAccount, useAuthStore } from "../../store/authStore";

export const client = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL}/api`,
  withCredentials: true,
});

function tokenClaims(token: string | null) {
  try {
    const encoded = token?.split('.')[1];
    if (!encoded) return null;
    return JSON.parse(atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))) as { sub?: string; exp?: number };
  } catch {
    return null;
  }
}

function expectedAccount() {
  const auth = useAuthStore.getState();
  return auth.user?.id ?? tokenClaims(auth.accessToken)?.sub ?? getTabAccount();
}

const accountChangedNotice = 'Esta pestaña tenía otra cuenta. Vuelve a iniciar sesión con la cuenta que quieres usar.';

export function sessionConflictNotice(error: unknown): string | undefined {
  if (error instanceof SessionAccountChanged || (axios.isAxiosError(error) && error.response?.data?.error?.code === 'SESSION_ACCOUNT_CHANGED')) {
    return accountChangedNotice;
  }
}

class SessionAccountChanged extends Error {}

function checkTokenAccount(token: string, expected: string | null) {
  if (expected && tokenClaims(token)?.sub !== expected) {
    throw new SessionAccountChanged(accountChangedNotice);
  }
}

export async function restoreAccessToken(): Promise<string | null> {
  const expected = getTabAccount();
  const response = await axios.post<{ access_token: string }>(
    "/auth/refresh",
    {},
    { baseURL: client.defaults.baseURL, withCredentials: true, params: { optional: true, expected_user_id: expected ?? undefined } },
  );
  if (response.status === 204) return null;
  checkTokenAccount(response.data.access_token, expected);
  return response.data.access_token;
}

let renewal: { token: string | null; promise: Promise<string> } | null = null;

function refreshCurrentAccessToken(): Promise<string> {
  const auth = useAuthStore.getState();
  const previous = auth.accessToken;
  if (renewal && renewal.token === previous) return renewal.promise;

  const expected = expectedAccount();
  const pending = axios.post<{ access_token: string }>(
    `${import.meta.env.VITE_API_URL}/api/auth/refresh`,
    {},
    { withCredentials: true, params: { expected_user_id: expected ?? undefined } },
  ).then(({ data }) => {
    if (useAuthStore.getState().accessToken !== previous) {
      throw new Error('La sesión cambió antes de terminar la renovación.');
    }
    checkTokenAccount(data.access_token, expected);
    useAuthStore.getState().setAccessToken(data.access_token);
    return data.access_token;
  }).catch(error => {
    if (useAuthStore.getState().accessToken === previous) useAuthStore.getState().logout(sessionConflictNotice(error));
    throw error;
  }).finally(() => {
    if (renewal?.promise === pending) renewal = null;
  });
  renewal = { token: previous, promise: pending };
  return pending;
}

export async function getFreshToken(): Promise<string> {
  const token = useAuthStore.getState().accessToken;
  if (!token) throw new Error('No hay una sesión activa.');
  const expires = tokenClaims(token)?.exp;
  return expires && expires * 1000 - Date.now() < 30_000 ? refreshCurrentAccessToken() : token;
}

client.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    const status = error.response?.status;
    // Las denegaciones de la aplicación tienen un código y renovar el token no cambia el permiso.
    const unstructuredForbidden = status === 403 && !error.response?.data?.error?.code;
    if (originalRequest && !originalRequest._retry && (status === 401 || unstructuredForbidden)) {
      const requestHeader = originalRequest.headers?.Authorization;
      const requestAccount = typeof requestHeader === 'string' ? tokenClaims(requestHeader.replace(/^Bearer /, ''))?.sub : null;
      if (useAuthStore.getState().status === 'unauthenticated' || (requestAccount && requestAccount !== expectedAccount())) {
        return Promise.reject(error);
      }
      originalRequest._retry = true;

      try {
        const newToken = await refreshCurrentAccessToken();
        if (useAuthStore.getState().accessToken !== newToken) return Promise.reject(error);
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return client(originalRequest);
      } catch (e) {
        return Promise.reject(e);
      }
    }

    return Promise.reject(error);
  }
);
