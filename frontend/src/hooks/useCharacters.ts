import { executeResourceAction, type ResourceAction } from "../lib/api/resourceAction";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { CharacterRead, CharacterCreate, CharacterUpdate } from "../types/character";
import { usePaginatedList } from "./usePaginatedList";

/**
 * Personajes visibles (públicos + los tuyos), más nuevos primero y paginados.
 * `q` busca en nombre y descripciones en el servidor; `mine` deja solo los tuyos.
 */
export const useCharacters = ({ q, mine, publicOnly, tagId, enabled, lorebookEditor }: {
  q?: string;
  mine?: boolean;
  publicOnly?: boolean;
  tagId?: string | null;
  lorebookEditor?: string;
  enabled?: boolean;
} = {}) =>
  usePaginatedList<CharacterRead>(
    ["characters", "list"],
    "/characters/",
    { q: q?.trim() || undefined, mine: mine || undefined, public_only: publicOnly || undefined, tag_id: tagId || undefined, lorebook_editor: lorebookEditor },
    { followLinks: true, enabled, staleTime: 5 * 60 * 1000 },
  );

/** Un personaje por id. Para mostrar uno concreto, en vez de buscarlo en el listado. */
export const useCharacter = (characterId: string | null | undefined) => {
  return useQuery<CharacterRead>({
    queryKey: ["characters", characterId],
    queryFn: async () => {
      const res = await client.get(`/characters/${characterId}`);
      return res.data;
    },
    enabled: !!characterId,
    staleTime: 5 * 60 * 1000,
  });
};

export const useCreateCharacter = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: CharacterCreate) => {
      const res = await client.post("/characters/", data);
      return res.data;
    },
    onSuccess: (_, data) => {
      queryClient.invalidateQueries({ queryKey: ["characters"] });
      if (data.lorebook_ids?.length) queryClient.invalidateQueries({ queryKey: ["lorebooks"] });
    },
  });
};

export const useUpdateCharacter = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ action, data }: { action: ResourceAction; data: CharacterUpdate }) => {
      const res = await executeResourceAction<CharacterRead>(action, data);
      return res.data;
    },
    onSuccess: (_, { data }) => {
      queryClient.invalidateQueries({ queryKey: ["characters"] });
      queryClient.invalidateQueries({ queryKey: ["chats", "list"] });
      if (data.lorebook_ids != null || data.lorebook_links != null) queryClient.invalidateQueries({ queryKey: ["lorebooks"] });
    },
  });
};

export const useDeleteCharacter = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (action: ResourceAction) => {
      const res = await executeResourceAction(action);
      return res.data;
    },
    onSuccess: () => {
      // El backend borra también sus chats y sus posts
      queryClient.invalidateQueries({ queryKey: ["characters"] });
      queryClient.invalidateQueries({ queryKey: ["chats"] });
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      queryClient.invalidateQueries({ queryKey: ["lorebooks"] });
    },
  });
};

export const useUploadCharacterAvatar = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, file }: { id: string; file: File }) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await client.post(`/characters/${id}/avatar`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["characters"] });
      queryClient.invalidateQueries({ queryKey: ["chats", "list"] });
    },
  });
};

// --- Lorebook association ---

export const useCharacterLorebooks = (characterId: string | undefined) => {
  return useQuery({
    queryKey: ["characters", characterId, "lorebooks"],
    queryFn: async () => {
      const res = await client.get(`/characters/${characterId}/lorebooks`);
      return res.data as import("../types/lorebook").LorebookRead[];
    },
    enabled: !!characterId,
  });
};

export const useLinkCharacterLorebook = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ characterId, lorebookId }: { characterId: string; lorebookId: string }) => {
      const res = await client.post(`/characters/${characterId}/lorebooks/${lorebookId}`);
      return res.data;
    },
    onSuccess: async (_, { characterId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["characters", characterId, "lorebooks"] }),
        queryClient.invalidateQueries({ queryKey: ["lorebooks"] }),
      ]);
    },
  });
};

export const useUnlinkCharacterLorebook = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ characterId, lorebookId }: { characterId: string; lorebookId: string }) => {
      const res = await client.delete(`/characters/${characterId}/lorebooks/${lorebookId}`);
      return res.data;
    },
    onSuccess: async (_, { characterId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["characters", characterId, "lorebooks"] }),
        queryClient.invalidateQueries({ queryKey: ["lorebooks"] }),
      ]);
    },
  });
};
