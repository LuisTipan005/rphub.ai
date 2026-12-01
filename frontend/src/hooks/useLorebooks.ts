import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { usePaginatedList } from "./usePaginatedList";
import { client } from "../lib/api/client";
import type { 
  LorebookRead, 
  LorebookCreate, 
  LorebookEntryRead, 
  LorebookEntryCreate, 
  LorebookEntryUpdate 
} from "../types/lorebook";

// includePublic: añade los lorebooks públicos de otros usuarios (para vincularlos).
// La clave empieza por "lorebooks", así que las invalidaciones existentes también la refrescan.
/** Tus lorebooks por nombre, paginados. Con `includePublic`, también los públicos de otros. */
/**
 * Pestañas de la página de Lorebooks: `mine` (los tuyos), `linked` (los tuyos que usa
 * algún personaje) y `public` (los públicos de todos).
 */
export type LorebookScope = "mine" | "linked" | "public";

export const useLorebooks = ({ includePublic = false, q, scope, enabled, pageSize }: {
  includePublic?: boolean;
  q?: string;
  scope?: LorebookScope;
  enabled?: boolean;
  pageSize?: number;
} = {}) =>
  usePaginatedList<LorebookRead>(
    ["lorebooks", "list"],
    "/lorebooks/",
    { include_public: includePublic || undefined, q: q?.trim() || undefined, scope },
    { enabled, pageSize, staleTime: 5 * 60 * 1000 },
  );

export const useCreateLorebook = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: LorebookCreate) => {
      const res = await client.post("/lorebooks/", data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lorebooks"] });
    },
  });
};

export const useUpdateLorebook = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: import("../types/lorebook").LorebookUpdate }) => {
      const res = await client.patch(`/lorebooks/${id}`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lorebooks"] });
    },
  });
};

export const useDeleteLorebook = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await client.delete(`/lorebooks/${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lorebooks"] });
    },
  });
};

export const useLorebookEntries = (lorebookId: string) => {
  return useQuery<LorebookEntryRead[]>({
    queryKey: ["lorebooks", lorebookId, "entries"],
    queryFn: async () => {
      const res = await client.get(`/lorebooks/${lorebookId}/entries`);
      return res.data;
    },
    enabled: !!lorebookId,
    staleTime: 5 * 60 * 1000,
  });
};

export const useCreateLorebookEntry = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lorebookId, data }: { lorebookId: string; data: LorebookEntryCreate }) => {
      const res = await client.post(`/lorebooks/${lorebookId}/entries`, data);
      return res.data;
    },
    onSuccess: (_, { lorebookId }) => {
      queryClient.invalidateQueries({ queryKey: ["lorebooks", lorebookId, "entries"] });
    },
  });
};

export const useUpdateLorebookEntry = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lorebookId, entryId, data }: { lorebookId: string; entryId: string; data: LorebookEntryUpdate }) => {
      const res = await client.patch(`/lorebooks/${lorebookId}/entries/${entryId}`, data);
      return res.data;
    },
    onSuccess: (_, { lorebookId }) => {
      queryClient.invalidateQueries({ queryKey: ["lorebooks", lorebookId, "entries"] });
    },
  });
};

export const useDeleteLorebookEntry = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lorebookId, entryId }: { lorebookId: string; entryId: string }) => {
      const res = await client.delete(`/lorebooks/${lorebookId}/entries/${entryId}`);
      return res.data;
    },
    onSuccess: (_, { lorebookId }) => {
      queryClient.invalidateQueries({ queryKey: ["lorebooks", lorebookId, "entries"] });
    },
  });
};

export const useLorebookCharacters = (lorebookId: string | undefined) => {
  return useQuery({
    queryKey: ["lorebooks", lorebookId, "characters"],
    queryFn: async () => {
      const res = await client.get(`/lorebooks/${lorebookId}/characters`);
      return res.data as import("../types/character").CharacterRead[];
    },
    enabled: !!lorebookId,
  });
};
