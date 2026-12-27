import { useMemo } from "react";
import { useInfiniteQuery, type QueryKey } from "@tanstack/react-query";
import { client } from "../lib/api/client";

/** Igual que DEFAULT_PAGE_SIZE en backend/app/core/pagination.py */
export const PAGE_SIZE = 50;

type Params = Record<string, string | number | boolean | undefined>;

interface Options<T> {
  enabled?: boolean;
  staleTime?: number;
  pageSize?: number;
  followLinks?: boolean;
  /** Identificador de cada elemento, para descartar duplicados. Por defecto, `id`. */
  getKey?: (item: T) => string;
}

export interface PaginatedList<T> {
  items: T[];
  isLoading: boolean;
  isError: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
}

function nextLink(header: unknown, collection: URL): string | undefined {
  if (typeof header !== "string") return undefined;
  // Commas inside URI references or quoted parameters do not delimit links.
  for (const link of header.matchAll(/<([^>]*)>((?:[^,<"]|"[^"]*")*)/g)) {
    const relation = /;\s*rel\s*=\s*(?:"([^"]*)"|([^;\s]+))/i.exec(link[2]);
    if (!(relation?.[1] ?? relation?.[2])?.split(/\s+/).includes("next")) continue;
    try {
      const target = new URL(link[1], collection);
      if (target.origin === collection.origin && target.pathname === collection.pathname &&
          !target.username && !target.password) return target.href;
    } catch {
      return undefined;
    }
  }
}

/**
 * Listado paginado con limit/offset. Empieza con una página y pide la siguiente con
 * `loadMore()` mientras la última haya llegado llena.
 *
 * La clave de caché es `[...queryKey, params, pageSize]`: invalidar `queryKey` (por
 * ejemplo `["characters"]`) refresca todos los listados de ese recurso.
 * Los parámetros `undefined` no se envían.
 */
export function usePaginatedList<T>(
  queryKey: QueryKey,
  url: string,
  params: Params = {},
  { enabled, staleTime, pageSize = PAGE_SIZE, followLinks = false, getKey = (item) => (item as { id: string }).id }: Options<T> = {},
): PaginatedList<T> {
  const query = useInfiniteQuery({
    queryKey: [...queryKey, params, pageSize],
    queryFn: async ({ pageParam }) => {
      const response = typeof pageParam === "string"
        ? await client.get<T[]>(pageParam)
        : await client.get<T[]>(url, { params: { ...params, limit: pageSize, offset: pageParam } });
      const next = followLinks
        ? nextLink(response.headers?.link, new URL(client.getUri({ url: typeof pageParam === "string" ? pageParam : url }), window.location.href))
        : undefined;
      return { items: response.data, next };
    },
    initialPageParam: 0 as number | string,
    getNextPageParam: (lastPage, pages) => {
      if (followLinks) return lastPage.next;
      return lastPage.items.length < pageSize ? undefined : pages.length * pageSize;
    },
    enabled,
    staleTime,
  });

  // Con offset, si se crea un elemento entre una página y la siguiente, el último de
  // una página puede repetirse al principio de la otra: se descartan los duplicados.
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (query.data?.pages.flatMap(page => page.items) ?? []).filter((item) => {
      const key = getKey(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // getKey suele ser una función nueva en cada render; el resultado solo depende de los datos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data]);

  return {
    items,
    isLoading: query.isLoading,
    isError: query.isError,
    hasMore: query.hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
  };
}
