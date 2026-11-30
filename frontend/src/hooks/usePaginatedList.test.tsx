import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { client } from '../lib/api/client';
import { withQueryClient } from '../test/utils';
import { usePaginatedList } from './usePaginatedList';

type Item = { id: string };
const items = (from: number, to: number): Item[] => Array.from({ length: to - from }, (_, i) => ({ id: `i${from + i}` }));

/** Simula el backend: devuelve el trozo [offset, offset+limit) de `all`. */
function serve(all: Item[]) {
  return vi.spyOn(client, 'get').mockImplementation(async (_url, config) => {
    const { limit, offset } = config!.params as { limit: number; offset: number };
    return { data: all.slice(offset, offset + limit) };
  });
}

describe('usePaginatedList', () => {
  it('pide la primera página con limit/offset y los filtros', async () => {
    const get = serve(items(0, 3));

    const { result } = renderHook(
      () => usePaginatedList<Item>(['things'], '/things/', { q: 'faro', mine: undefined }, { pageSize: 2 }),
      { wrapper: withQueryClient() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(get).toHaveBeenCalledWith('/things/', { params: { q: 'faro', mine: undefined, limit: 2, offset: 0 } });
    expect(result.current.items.map((i) => i.id)).toEqual(['i0', 'i1']);
    expect(result.current.hasMore).toBe(true);
  });

  it('loadMore añade la página siguiente y se detiene cuando llega una incompleta', async () => {
    const get = serve(items(0, 5));
    const { result } = renderHook(() => usePaginatedList<Item>(['things'], '/things/', {}, { pageSize: 2 }), {
      wrapper: withQueryClient(),
    });
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items).toHaveLength(4));
    expect(result.current.hasMore).toBe(true);

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items).toHaveLength(5));
    expect(result.current.hasMore).toBe(false);

    expect(get.mock.calls.map(([, config]) => (config!.params as { offset: number }).offset)).toEqual([0, 2, 4]);
  });

  it('con una lista que llena justo la página, la siguiente vacía marca el final', async () => {
    serve(items(0, 2));
    const { result } = renderHook(() => usePaginatedList<Item>(['things'], '/things/', {}, { pageSize: 2 }), {
      wrapper: withQueryClient(),
    });
    await waitFor(() => expect(result.current.hasMore).toBe(true));

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.hasMore).toBe(false));
    expect(result.current.items).toHaveLength(2);
  });

  it('descarta duplicados si un elemento se repite entre páginas', async () => {
    // Pasa con offset si se crea un elemento entre una página y la siguiente
    vi.spyOn(client, 'get')
      .mockResolvedValueOnce({ data: [{ id: 'a' }, { id: 'b' }] })
      .mockResolvedValueOnce({ data: [{ id: 'b' }, { id: 'c' }] })
      .mockResolvedValue({ data: [] });
    const { result } = renderHook(() => usePaginatedList<Item>(['things'], '/things/', {}, { pageSize: 2 }), {
      wrapper: withQueryClient(),
    });
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual(['a', 'b', 'c']));
  });

  it('con enabled=false no hace ninguna petición', async () => {
    const get = serve(items(0, 3));
    renderHook(() => usePaginatedList<Item>(['things'], '/things/', {}, { enabled: false }), {
      wrapper: withQueryClient(),
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(get).not.toHaveBeenCalled();
  });
});
