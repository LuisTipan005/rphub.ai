import { useMemo } from "react";
import { useInfiniteQuery, type QueryKey } from "@tanstack/react-query";
import { client } from "../lib/api/client";

/** Igual que DEFAULT_PAGE_SIZE en backend/app/core/pagination.py */
export const PAGE_SIZE = 50;

type Params = Record<string, string | number | boolean | undefined>;

interface Options {
  enabled?: boolean;
  staleTime?: number;
  pageSize?: number;
}

export interface PaginatedList<T> {
  items: T[];
  isLoading: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
}

/**
 * Listado paginado con limit/offset. Empieza con una página y pide la siguiente con
 * `loadMore()` mientras la última haya llegado llena.
 *
 * La clave de caché es `[...queryKey, params, pageSize]`: invalidar `queryKey` (por
 * ejemplo `["characters"]`) refresca todos los listados de ese recurso.
 * Los parámetros `undefined` no se envían.
 */
export function usePaginatedList<T extends { id: string }>(
  queryKey: QueryKey,
  url: string,
  params: Params = {},
  { enabled, staleTime, pageSize = PAGE_SIZE }: Options = {},
): PaginatedList<T> {
  const query = useInfiniteQuery({
    queryKey: [...queryKey, params, pageSize],
    queryFn: async ({ pageParam }) => {
      const { data } = await client.get<T[]>(url, {
        params: { ...params, limit: pageSize, offset: pageParam },
      });
      return data;
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => (lastPage.length < pageSize ? undefined : pages.length * pageSize),
    enabled,
    staleTime,
  });

  // Con offset, si se crea un elemento entre una página y la siguiente, el último de
  // una página puede repetirse al principio de la otra: se descartan los duplicados.
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (query.data?.pages.flat() ?? []).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [query.data]);

  return {
    items,
    isLoading: query.isLoading,
    hasMore: query.hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
  };
}
