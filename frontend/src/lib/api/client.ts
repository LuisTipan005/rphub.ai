import axios from "axios";
import { useAuthStore } from "../../store/authStore";

export const client = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL}/api`,
  withCredentials: true,
});

export async function restoreAccessToken(): Promise<string | null> {
  const response = await axios.post<{ access_token: string }>(
    "/auth/refresh",
    {},
    { baseURL: client.defaults.baseURL, withCredentials: true, params: { optional: true } },
  );
  return response.status === 204 ? null : response.data.access_token;
}

let refreshPromise: Promise<string> | null = null;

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

    // Si recibimos 401 o 403 (FastAPI HTTPBearer arroja 403 por token faltante) y no es un reintento previo
    if ((error.response?.status === 401 || error.response?.status === 403) && !originalRequest._retry) {
      originalRequest._retry = true;

      if (!refreshPromise) {
        refreshPromise = axios.post(`${import.meta.env.VITE_API_URL}/api/auth/refresh`, {}, { withCredentials: true })
          .then(res => {
            const token = res.data.access_token;
            useAuthStore.getState().setAccessToken(token);
            return token;
          })
          .catch(err => {
            useAuthStore.getState().logout();
            throw err;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      try {
        const newToken = await refreshPromise;
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return client(originalRequest);
      } catch (e) {
        return Promise.reject(e);
      }
    }

    return Promise.reject(error);
  }
);
