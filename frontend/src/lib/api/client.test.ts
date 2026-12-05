import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../store/authStore';
import { client } from './client';

// Sustituye la capa de red de `client`: cada petición la responde `handler`.
type Handler = (config: InternalAxiosRequestConfig) => { status: number; data?: unknown };
let handler: Handler;
const seenAuthHeaders: (string | undefined)[] = [];
const originalAdapter = client.defaults.adapter;

function respond(config: InternalAxiosRequestConfig, status: number, data: unknown = {}) {
  const response = { status, statusText: '', headers: {}, config, data } as AxiosResponse;
  if (status >= 400) {
    throw new AxiosError(`status ${status}`, 'ERR_BAD_RESPONSE', config, null, response);
  }
  return response;
}

beforeEach(() => {
  seenAuthHeaders.length = 0;
  client.defaults.adapter = async (config) => {
    seenAuthHeaders.push(config.headers.Authorization as string | undefined);
    const { status, data } = handler(config);
    return respond(config, status, data);
  };
  useAuthStore.setState({ accessToken: 'token-viejo', status: 'authenticated' });
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

/** El backend acepta solo el token nuevo. */
const acceptsOnly = (token: string): Handler => (config) =>
  config.headers.Authorization === `Bearer ${token}` ? { status: 200, data: { ok: true } } : { status: 401 };

describe('interceptor de renovación de sesión', () => {
  it('ante un 401 renueva el token y repite la petición', async () => {
    handler = acceptsOnly('token-nuevo');
    const refresh = vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: 'token-nuevo' } });

    const res = await client.get('/users/me');

    expect(res.data).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.calls[0][0]).toBe('http://api.test/api/auth/refresh');
    expect(seenAuthHeaders).toEqual(['Bearer token-viejo', 'Bearer token-nuevo']);
    expect(useAuthStore.getState().accessToken).toBe('token-nuevo');
  });

  it('varias peticiones con 401 a la vez comparten UNA sola renovación', async () => {
    // Con la rotación del refresh token, dos renovaciones simultáneas se pisarían
    handler = acceptsOnly('token-nuevo');
    let finishRefresh!: (value: unknown) => void;
    const refresh = vi.spyOn(axios, 'post').mockReturnValue(new Promise((resolve) => { finishRefresh = resolve; }));

    const requests = Promise.all([client.get('/chats/'), client.get('/characters/'), client.get('/personas/')]);
    await vi.waitFor(() => expect(seenAuthHeaders).toHaveLength(3));
    finishRefresh({ data: { access_token: 'token-nuevo' } });

    const results = await requests;
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('también renueva ante un 403 (FastAPI responde así si falta el token)', async () => {
    handler = (config) => (config.headers.Authorization === 'Bearer token-nuevo' ? { status: 200 } : { status: 403 });
    vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: 'token-nuevo' } });

    await expect(client.get('/users/me')).resolves.toMatchObject({ status: 200 });
  });

  it('si la renovación falla, cierra la sesión y propaga el error', async () => {
    handler = () => ({ status: 401 });
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('refresh 401'));

    await expect(client.get('/users/me')).rejects.toThrow('refresh 401');

    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, status: 'unauthenticated' });
  });

  it('no entra en bucle: si tras renovar sigue el 401, se rinde', async () => {
    handler = () => ({ status: 401 });
    const refresh = vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: 'token-nuevo' } });

    await expect(client.get('/users/me')).rejects.toMatchObject({ response: { status: 401 } });

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(seenAuthHeaders).toHaveLength(2);
  });

  it('no renueva ante otros errores', async () => {
    handler = () => ({ status: 404 });
    const refresh = vi.spyOn(axios, 'post');

    await expect(client.get('/chats/nada')).rejects.toMatchObject({ response: { status: 404 } });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('tras una renovación fallida, la siguiente vuelve a intentarlo (no se queda colgada)', async () => {
    handler = acceptsOnly('token-nuevo');
    const refresh = vi.spyOn(axios, 'post')
      .mockRejectedValueOnce(new Error('caída momentánea'))
      .mockResolvedValueOnce({ data: { access_token: 'token-nuevo' } });

    await expect(client.get('/users/me')).rejects.toThrow('caída momentánea');
    useAuthStore.setState({ accessToken: 'token-viejo', status: 'authenticated' });
    await expect(client.get('/users/me')).resolves.toMatchObject({ status: 200 });

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('descarta una renovación de otra cuenta y conserva la identidad esperada de la pestaña', async () => {
    const token = (sub: string) => `header.${btoa(JSON.stringify({ sub, exp: 1 }))}.signature`;
    sessionStorage.setItem('rphub.tab-account-id', 'alice');
    useAuthStore.setState({ accessToken: token('alice') });
    handler = () => ({ status: 401 });
    const refresh = vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: token('bob') } });

    await expect(client.get('/personas/')).rejects.toThrow('Esta pestaña tenía otra cuenta');
    expect(refresh.mock.calls[0][2]).toMatchObject({ params: { expected_user_id: 'alice' } });
    expect(seenAuthHeaders).toEqual([`Bearer ${token('alice')}`]);
    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, status: 'unauthenticated' });
    expect(sessionStorage.getItem('rphub.tab-account-id')).toBe('alice');
    sessionStorage.removeItem('rphub.tab-account-id');
  });
});
