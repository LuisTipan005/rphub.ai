import { client } from './client';
export type ResourceAction = { href: string; method: 'POST' | 'PATCH' | 'DELETE' };

export function executeResourceAction<T>(action: ResourceAction, data?: unknown) {
  const base = new URL(client.getUri({ url: '/' }), window.location.href);
  const target = new URL(action.href, base);
  if (target.origin !== base.origin || !target.pathname.startsWith(base.pathname) || target.username || target.password) {
    throw new Error('Enlace de acción inválido');
  }
  return client.request<T>({ url: target.href, method: action.method, data });
}
