import { isAxiosError } from "axios";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { usePaginatedList } from "./usePaginatedList";
import { executeResourceAction } from "../lib/api/resourceAction";
import { client } from "../lib/api/client";
import type { LorebookRead, LorebookEditorSave, LorebookPreviewRequest, LorebookTrace, LorebookEntryRead } from "../types/lorebook";

// includePublic: añade los lorebooks públicos de otros usuarios (para vincularlos).
// La clave empieza por "lorebooks", así que las invalidaciones existentes también la refrescan.
/** Tus lorebooks por nombre, paginados. Con `includePublic`, también los públicos de otros. */
/**
 * Pestañas de la página de Lorebooks: `mine` (los tuyos), `linked` (los tuyos que usa
 * algún personaje) y `public` (los públicos de todos).
 */
export type LorebookScope = "mine" | "linked" | "public";

export const useLorebooks = ({ includePublic = false, q, scope, enabled, pageSize, characterId }: {
  includePublic?: boolean;
  characterId?: string;
  q?: string;
  scope?: LorebookScope;
  enabled?: boolean;
  pageSize?: number;
} = {}) =>
  usePaginatedList<LorebookRead>(
    ["lorebooks", "list"],
    "/lorebooks/",
    { include_public: includePublic || undefined, q: q?.trim() || undefined, scope, character_id: characterId },
    { followLinks: true, enabled, pageSize, staleTime: 5 * 60 * 1000 },
  );

export function useSaveLorebookEditor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ book, data, photo }: { book?: LorebookRead; data: LorebookEditorSave; photo?: File }) => {
      const form = new FormData();
      form.append("draft", JSON.stringify(data));
      if (book) form.append("lorebook_id", book.id);
      if (photo) form.append("photo", photo);
      try {
        if (!book) return (await client.post<LorebookRead>("/lorebooks/editor", form)).data;
        const action = book.actions?.edit;
        if (!action) throw new Error("No puedes editar este lorebook.");
        return (await executeResourceAction<LorebookRead>(action, form)).data;
      } catch (error) {
        const message = isAxiosError<{ error?: { message?: string } }>(error) && error.response?.data?.error?.message;
        throw new Error(message || "No se pudo guardar el lorebook.");
      }
    },
    onSuccess: async (_, { data }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["lorebooks"] }),
        queryClient.invalidateQueries({ queryKey: ["characters", "list"] }),
        ...Object.keys(data.character_links ?? {}).map(id => queryClient.invalidateQueries({ queryKey: ["characters", id, "lorebooks"] })),
      ]);
    },
  });
}

export function usePreviewLorebook() {
  return useMutation({
    mutationFn: async (draft: LorebookPreviewRequest) => {
      try {
        return (await client.post<LorebookTrace[]>("/lorebooks/preview", draft)).data;
      } catch {
        throw new Error("No se pudo calcular la vista previa.");
      }
    },
  });
}

export const useDeleteLorebook = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (book: LorebookRead) => {
      const action = book.actions?.delete;
      if (!action) throw new Error("No puedes eliminar este lorebook.");
      const res = await executeResourceAction(action);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lorebooks"] });
      queryClient.invalidateQueries({ queryKey: ["characters"] });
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
