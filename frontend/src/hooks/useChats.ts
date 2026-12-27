import { executeResourceAction, type ResourceAction } from "../lib/api/resourceAction";
import type { components } from "../types/api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { ChatListRead, ChatRead, ChatCreate, ChatUpdate } from "../types/chat";
import type { MessageRead, MessageUpdate } from "../types/message";
import { usePaginatedList } from "./usePaginatedList";

interface ChatFilters {
  characterId?: string;
  personaId?: string;
  archived?: boolean;
  enabled?: boolean;
  pageSize?: number;
}

/** Tus chats, más recientes primero, paginados y filtrables por personaje y persona. */
export const useChats = ({ characterId, personaId, archived, enabled, pageSize }: ChatFilters = {}) =>
  usePaginatedList<ChatListRead>(
    ["chats", "list"],
    "/chats/",
    { character_id: characterId, persona_id: personaId, archived: archived || undefined },
    { enabled, pageSize, staleTime: 30 * 1000, followLinks: true },
  );

export const useChat = (chatId: string) => {
  return useQuery<components["schemas"]["ChatDetailRead"]>({
    queryKey: ["chats", chatId],
    queryFn: async () => {
      const res = await client.get(`/chats/${chatId}`);
      return res.data;
    },
    enabled: !!chatId,
    staleTime: 30 * 1000,
  });
};

export const useCreateChat = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ action, ...data }: ChatCreate & { action?: ResourceAction }) => {
      const res = action ? await executeResourceAction<ChatRead>(action, data) : await client.post<ChatRead>("/chats/", data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chats"] });
    },
  });
};

export const useChatMessages = (chatId: string, limit: number = 50, beforePosition?: number) => {
  return useQuery<MessageRead[]>({
    queryKey: ["chats", chatId, "messages", { limit, beforePosition }],
    queryFn: async () => {
      let url = `/chats/${chatId}/messages?limit=${limit}`;
      if (beforePosition !== undefined) {
        url += `&before_position=${beforePosition}`;
      }
      const res = await client.get(url);
      return res.data;
    },
    enabled: !!chatId,
    refetchOnMount: 'always',
    refetchInterval: query => beforePosition === undefined && query.state.data?.some(
      message => message.variants?.some(variant => variant.status === 'pending'),
    ) ? 2000 : false,
  });
};

export const useUpdateChat = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, data }: { chatId: string; data: ChatUpdate }) => {
      const res = await client.patch(`/chats/${chatId}`, data);
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId] });
      queryClient.invalidateQueries({ queryKey: ["chats"] });
    },
  });
};

export const useChatAction = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, action }: { chatId: string; action: components["schemas"]["ChatAction"] }) => {
      const api = new URL(client.getUri({ url: '/chats/' }), window.location.href);
      const target = new URL(action.href, api);
      if (target.origin !== api.origin || target.username || target.password ||
          ![api.pathname + chatId, api.pathname + chatId + '/archive'].includes(target.pathname)) {
        throw new Error('Enlace de acción de chat inválido');
      }
      await client.request({ url: target.href, method: action.method });
    },
    onSuccess: async (_, { action, chatId }) => {
      if (action.method === 'DELETE') {
        await queryClient.invalidateQueries({ queryKey: ['chats', chatId], exact: true, refetchType: 'none' });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['chats', 'list'] }),
        queryClient.invalidateQueries({ queryKey: ['posts'] }),
      ]);
      if (action.method !== 'DELETE') {
        await queryClient.invalidateQueries({ queryKey: ['chats', chatId], exact: true });
      }
    },
  });
};

export const useDeleteMessage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, messageId }: { chatId: string; messageId: string }) => {
      const res = await client.delete(`/chats/${chatId}/messages/${messageId}`);
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId, "messages"] });
    },
  });
};

export const useUpdateMessage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, messageId, data }: { chatId: string; messageId: string; data: MessageUpdate }) => {
      const res = await client.patch<MessageRead>(`/chats/${chatId}/messages/${messageId}`, data);
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId, "messages"] });
    },
  });
};

export const useActivateVariant = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, messageId, variantId }: { chatId: string; messageId: string, variantId: string }) => {
      const res = await client.patch<MessageRead>(`/chats/${chatId}/messages/${messageId}/variant/${variantId}/activate`);
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId, "messages"] });
    },
  });
};

export const usePinMessage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, messageId, isPinned }: { chatId: string; messageId: string; isPinned: boolean }) => {
      const res = await client.patch<MessageRead>(`/chats/${chatId}/messages/${messageId}/pin`, { is_pinned: isPinned });
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId, "messages"] });
    },
  });
};
